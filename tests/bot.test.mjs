import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generateKeyPairSync, sign } from "node:crypto";
import { Miniflare, Response as MFResponse } from "miniflare";
import { build } from "esbuild";
import { panelMessage } from "../src/panel.ts";
import { panelSchema } from "../src/panel-admin.ts";
import { execute } from "../src/commands.ts";
import { lookupProfile, reserve } from "../src/profiles.ts";
import { definitions, register } from "../scripts/register-commands.mjs";

const uuid = "11111111-1111-1111-1111-111111111111", xuid = "25354212345678901";
const je = (username = "Alpha", id = uuid) => ({ kind: "profile", data: { uuid: id, username } });
const be = (gamertag = "Alpha", id = xuid) => ({ profile: { known: true, xuid: id, gamertag } });
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const pub = publicKey.export({type:"spki", format:"der"}).subarray(-32).toString("hex");
const json = (payload, status = 200) => Response.json(payload, { status });
const realFetch = globalThis.fetch;
let mf, db, api, calls, patch, resolvePatch;
before(async () => {
  const bundle = await build({ entryPoints: ["src/index.ts"], format:"esm", bundle:true, write:false });
  mf = new Miniflare({ cf:false, workers:[{
    config: { name:"bot", compatibilityDate:"2026-12-01",
      manifest: { mainModule:"worker.mjs", modulesRoot:process.cwd(),
        modules: { "worker.mjs": { type:"esm", contents:bundle.outputFiles[0].text } } },
      env: { DISCORD_PUBLIC_KEY:{ type:"text", value:pub }, DB:{type:"d1",id:"DB"} },
      exports:{}
    },
    dev:{ rootPath:process.cwd(), outboundService: {type:"fetcher", handler: async req => {
      if (new URL(req.url).hostname === "discord.com") {
        patch = [req.method, req.url, await req.json()];
        resolvePatch?.(patch);
        return MFResponse.json({});
      }
      if(new URL(req.url).pathname==="/api/bedrock") return MFResponse.json({profile:{known:false}});
      return MFResponse.json(je());
    } } }
  }]});
  db = await mf.getD1Database("DB");
  const sql = readFileSync("migrations/0001_init.sql","utf8").replace(/^--.*$/gm,"");
  for (const statement of sql.split(";")) if (statement.trim()) await db.prepare(statement).run();
});
beforeEach(async () => {
  for (const table of ["registrations","interactions","lookup_cache","recent_requests","daily_requests"])
    await db.prepare("DELETE FROM " + table).run();
  calls = [];
  api = url => json(url.pathname === "/api/bedrock" ? be() : je());
  globalThis.fetch = async (input, options) => {
    const url = new URL(input);
    calls.push(url);
    return api(url,options);
  };
});
after(async () => { globalThis.fetch = realFetch; await mf?.dispose(); });
function payload(name, opts={}, id="1", guild="11", permissions="0") {
  return { id:"555", type:2, application_id:"123", token:"test", guild_id:guild,
    member:{ user:{id},permissions }, data:{ name, options:Object.entries(opts).map(([name,value])=>({name,value})) } };
}
const run = (...args) => execute(db, payload(...args));
const add = (edition="JE", mcid="alpha", id="1", guild="11") => run("register",{edition,mcid},id,guild);
const edit = (edition, mcid) => run("edit",{edition,mcid});
const get = (id="1", edition="JE") => db.prepare("SELECT * FROM registrations WHERE discord_id=? AND edition=? AND guild_id='11'").bind(id,edition).first();
const clearCache = () => db.prepare("DELETE FROM lookup_cache").run();
function signed(data, tamper=false, age=0) {
  const ts = String(Math.floor(Date.now()/1000) - age);
  const body = JSON.stringify(data);
  const signature = sign(null, Buffer.from(ts+body), privateKey).toString("hex");
  return mf.dispatchFetch("https://bot.test/interactions", { method:"POST", body:body+(tamper?" ":""),
    headers:{"X-Signature-Timestamp":ts,"X-Signature-Ed25519":signature,"Content-Type":"application/json"} });
}
test("Workers上の署名検証、PING、改ざん・古い署名・署名なしの拒否", async () => {
  assert.equal((await signed({type:1},true)).status,401);
  assert.equal((await signed({type:1},false,600)).status,401);
  assert.equal((await mf.dispatchFetch("https://bot.test/interactions",{method:"POST"})).status,401);
  assert.deepEqual(await (await signed({type:1})).json(),{type:1});
});
test("実行環境で非公開の遅延応答 → D1 → PATCH、再送の無視と公開検索", { timeout: 9000 }, async () => {
  globalThis.fetch = realFetch;
  const i = payload("register",{edition:"JE",mcid:"alpha"});
  const response = new Promise(r=>{resolvePatch=r});
  assert.deepEqual(await (await signed(i)).json(),{type:5,data:{flags:64}});
  const [method,url,body] = await response;
  assert.equal(method,"PATCH");
  assert.equal(url,"https://discord.com/api/v10/webhooks/123/test/messages/@original");
  assert.deepEqual(body.allowed_mentions.parse,[]);
  assert.match(body.content,/Alpha.*登録しました。[^]*データ提供: mcprofiles.me/);
  assert.equal((await get()).mc_id,uuid);
  const duplicate = await signed({...payload("unregister"),id:i.id});
  await duplicate.text();
  const read = new Promise(r=>{resolvePatch=r});
  const ack = await signed({...payload("whois",{mcid:"Alpha"}),id:"556"});
  assert.deepEqual(await ack.json(),{type:5,data:{}});
  assert.match((await read)[2].content,/<@1>/);
  assert.equal((await get()).mc_id,uuid);
});
test("各版1つ、別サーバーは独立、未登録編集と再登録ではAPIを呼ばない",async()=>{
  assert.match(await edit("JE","alpha"),/register/);
  await add(); assert.match(await add(),/edit.*unregister/); assert.equal(calls.length,1);
  await add("BE"); assert.equal((await get("1","BE")).mc_id,xuid);
  assert.match(await add("JE","alpha","2","22"),/登録しました/);
  assert.match(await add("BE","another","2"),/<@1>/);
  assert.match(await add("JE","another","2"),/<@1>/);
  assert.equal(await get("2"),null);
});
test("/whois は保存名だけを照合し版を絞れる",async()=>{
  await add(); await add("BE","Alpha","2");
  const n=calls.length;
  assert.match(await run("whois",{mcid:"ALpHa"}),/JE: .*<@1>\nBE: .*<@2>/);
  assert.doesNotMatch(await run("whois",{mcid:"ALpHa",edition:"BE"}),/JE:/);
  assert.match(await run("whois",{mcid:"Alpha"},"3","22"),/ありません/);
  assert.equal(calls.length,n);
});
test("同じUUIDなら正しい大文字小文字に更新する",async()=>{
  await add(); await clearCache(); api=()=>json(je("ALPHA",uuid.replaceAll("-","")));
  assert.match(await edit("JE","ALPHA"),/すでにそのMCID/);
  assert.equal((await get()).mc_name,"ALPHA");
});
test("JEの過去名、404、代替データ、通信失敗、他人との重複では元の登録を保持",async()=>{
  await add();
  const id2 = uuid.replaceAll("1","2");
  api=()=>json(je("Beta",id2)); await add("JE","beta","2");
  assert.match(await edit("JE","beta"),/<@2>/);
  for (const [kind,status,pattern] of [["historicalMatches",200,/存在しません/],["notFound",404,/存在しません/],
    ["archiveFallback",200,/失敗/],["other",502,/失敗/]]) {
    api=()=>json({kind},status);
    assert.match(await edit("JE",kind),pattern);
    assert.equal((await get()).mc_id,uuid);
  }
  api=()=>{throw new Error("offline")};
  assert.match(await edit("JE","other2"),/失敗/); assert.equal((await get()).mc_id,uuid);
  api=()=>json(je("Gamma",uuid.replaceAll("1","3")));
  assert.match(await edit("JE","Gamma"),/登録しました/);
  assert.equal((await get()).mc_name,"Gamma");
});
test("BEの未確認名を保存、同名再照会なし、別名は新たに検証",async()=>{
  api=()=>json({code:"NOT_FOUND"},404);
  await add("BE","My Tag");
  assert.equal(calls[0].searchParams.get("q"),"My Tag");
  assert.equal((await get("1","BE")).mc_id,"unverified:my tag");
  assert.match(await run("mcid",{user:"1"}),/My Tag.*未確認/);
  assert.match(await run("whois",{mcid:"MY TAG"}),/未確認/);
  assert.match(await edit("BE","MY TAG"),/未確認/);
  assert.equal(calls.length,1);
  assert.match(await add("BE","my tag","2"),/<@1>/);
  await clearCache(); api=()=>json(be("My Tag"));
  assert.match(await add("BE","My Tag","2"),/<@1>/);
  api=()=>json(be("New Tag")); await edit("BE","New Tag");
  assert.equal((await get("1","BE")).mc_id,xuid);
});
test("known=false のみ未確認登録、502・429・不正なXUID・タイムアウトは登録拒否",async()=>{
  for (const [status,response] of [[502,{code:"PROVIDER_ERROR"}],[429,{code:"RATE_LIMITED"}],[200,be("Tag",123)],[200,be(null)],[404,{}]]) {
    api=()=>json(response,status); assert.match(await add("BE"),/失敗/);
  }
  api=(_url,opts)=>{assert.ok(opts.signal);throw new DOMException("Timed out","TimeoutError")};
  assert.match(await add("BE"),/失敗/); assert.equal(await get("1","BE"),null);
  api=()=>json({profile:{known:false}}); assert.match(await add("BE"),/未確認/);
});
test("/mcid でUUID/XUIDから改名反映。取得失敗・null・別人の応答は無視",async()=>{
  await add(); await add("BE");
  api=url=>json(url.pathname.endsWith(uuid)?je("NewJE"):be("NewBE"));
  assert.match(await run("mcid",{user:"1"}),/JE: .*NewJE.* \/ BE: .*NewBE/);
  assert.ok(calls.some(u=>u.searchParams.get("q")===xuid));
  assert.match(await run("whois",{mcid:"newbe"}),/<@1>/);
  await clearCache(); api=url=>url.pathname.endsWith(uuid)?json({},502):json(be(null));
  assert.match(await run("mcid",{user:"1"}),/NewJE.*NewBE/);
  api=()=>json(je("Wrong",uuid.replaceAll("1","3")));
  assert.match(await run("mcid",{user:"1"}),/NewJE.*NewBE/);
});
test("解除は本人または管理権限者だけ。版省略で全解除",async()=>{
  await add(); await add("BE");
  assert.match(await run("admin_unregister",{user:"1"},"2"),/権限/);
  assert.ok(await get()); await run("unregister",{edition:"JE"});
  assert.equal(await get(),null);assert.ok(await get("1","BE"));
  await add(); await run("admin_unregister",{user:"1",edition:"BE"},"2","11","32");
  assert.ok(await get()); assert.equal(await get("1","BE"),null);
  await add("BE"); await run("admin_unregister",{user:"1"},"2","11","8");
  assert.match(await run("mcid",{user:"1"}),/未登録/);
  await add();await add("BE");await run("unregister",{});
  assert.equal(await get(),null);assert.equal(await get("1","BE"),null);
});
test("同じMCIDを同時に登録しても成功は1人",async()=>{
  const replies=await Promise.all([add(),add("JE","Alpha","2")]);
  assert.equal(replies.filter(v=>v.includes("登録しました")).length,1);
  assert.equal(replies.filter(v=>v.includes("<@")).length,1);
});
test("キャッシュと10秒の共通上限、版ごとの日次上限",async()=>{
  await lookupProfile(db,"JE","Alpha");await lookupProfile(db,"JE","alpha");
  assert.equal(calls.length,1);
  const now=Date.now();
  const results=await Promise.all(Array.from({length:10},()=>reserve(db,"BE",now)));
  assert.equal(results.filter(Boolean).length,9);
  assert.equal(await reserve(db,"JE",now+10001),true);
  const day=Math.floor((now+10001)/86400000);
  for(const [e,n] of [["JE",5000],["BE",1000]]) {
    await db.prepare("INSERT OR REPLACE INTO daily_requests VALUES(?,?,?)").bind(day,e,n).run();
    assert.equal(await reserve(db,e,now+10001),false);
    assert.equal(await reserve(db,e,now+86410001),true);
  }
});
test("Discordに7コマンドを登録。サーバー限定・権限・必須項目を確認",async()=>{
  const defs=definitions(true);
  assert.equal(defs.length,7); assert.ok(defs.every(d=>d.contexts[0]===0));
  assert.equal(defs.find(d=>d.name==="admin_unregister").default_member_permissions,"32");
  const help=defs.find(d=>d.name==="help");
  assert.deepEqual(help.options,[]);
  assert.equal(help.default_member_permissions,undefined);
  assert.equal(defs[3].options[1].required,false);
  assert.deepEqual(defs[0].options[0].choices.map(c=>c.value),["JE","BE"]);
  api=(url,options)=>{assert.equal(options.method,"POST");assert.equal(url.pathname,"/api/v10/applications/123/guilds/456/commands");
    assert.ok(!("contexts" in JSON.parse(options.body)));return json({})};
  await register({DISCORD_APPLICATION_ID:"123",DISCORD_BOT_TOKEN:"mock",DISCORD_GUILD_ID:"456"});
  assert.equal(calls.length,7);
});

test("/help は署名検証後に本人だけに即時返信し、一般メンバーには管理コマンドを表示しない",async()=>{
  const i=payload("help");
  assert.equal((await signed(i,true)).status,401);
  const ack=await (await signed(i)).json();
  assert.equal(ack.type,4);
  assert.equal(ack.data.flags,64);
  assert.deepEqual(ack.data.allowed_mentions.parse,[]);
  const embed=ack.data.embeds[0];
  assert.match(embed.footer.text,/mcprofiles\.me/);
  const body=embed.fields.map(f=>f.value).join("\n");
  for (const d of definitions(false).filter(d=>!d.default_member_permissions)) {
    assert.ok(body.includes("/"+d.name),d.name);
  }
  assert.doesNotMatch(body,/admin_unregister/);
  assert.match(body,/両版とも解除/);
  assert.match(body,/edition:JE mcid:/);
  assert.match(body,/user:@メンバー/);
  assert.equal(calls.length,0);
  assert.equal((await db.prepare("SELECT count(*) AS n FROM interactions").first()).n,0);
});

test("/help はサーバー管理と管理者の両方に全コマンドと使い方を表示",async()=>{
  for(const perms of ["32","8","1099511627808"]){
    const reply=await (await signed(payload("help",{},"1","11",perms))).json();
    const embed=reply.data.embeds[0];
    const content=embed.fields.map(f=>f.value).join("\n");
    assert.match(content,/\/admin_unregister user:@メンバー edition:JE/);
    for(const d of definitions(true)) assert.ok(content.includes("/"+d.name),d.name);
    assert.ok(embed.fields.length<=25 && embed.fields.every(f=>f.name.length<=256 && f.value.length<=1024));
    assert.ok(JSON.stringify(embed).length<6000);
    assert.equal(reply.data.flags,64);
  }
});

const panelKey="abc123".repeat(4);
function button(action,extra={}){
  const custom_id=panelMessage(panelKey).components.flatMap(row=>row.components)
    .find(c=>c.custom_id.endsWith(":"+action)).custom_id;
  return {...payload(""),type:3,channel_id:"44",message:{id:"55"},data:{custom_id,component_type:2},...extra};
}
async function submit(action,values){
  const i=button(action);
  const {type,data}=await (await signed(i)).json();
  assert.equal(type,9);
  assert.ok(data.title.length<46);
  const components=data.components.map(({type,component:c})=>{
    assert.equal(type,18);
    const v=values[c.custom_id];
    return {type,component:{type:c.type,custom_id:c.custom_id,...(c.type===3?{values:[v]}:{value:v})}};
  });
  return {...i,type:5,data:{custom_id:data.custom_id,components}};
}
let interaction=2000;
async function fromPanel(i){
  const done=new Promise(resolve=>{resolvePatch=resolve});
  const ack=await (await signed({...i,id:String(interaction++)})).json();
  assert.deepEqual(ack,{type:5,data:{flags:64}});
  const [method,url,response]=await done;
  assert.equal(method,"PATCH");
  assert.match(url,/webhooks\/123\/test\/messages\/@original$/);
  assert.deepEqual(response.allowed_mentions.parse,[]);
  return response.content;
}
async function panelFixture(){
  globalThis.fetch=realFetch;
  await db.prepare(panelSchema).run();
  await db.prepare("INSERT OR REPLACE INTO registration_panels VALUES ('11','44','55',?,0)").bind(panelKey).run();
}
test("パネルの5ボタン、署名検証、JE/BE登録・非公開の自分確認・編集と重複防止", {timeout:12000}, async()=>{
  await panelFixture();
  assert.equal((await signed(button("JE"),true)).status,401);
  const jeSubmit=await submit("JE",{mcid:"Alpha"});
  assert.match(await fromPanel(jeSubmit),/Alpha.*登録しました/);
  assert.equal((await get()).mc_id,uuid);
  assert.match(await fromPanel(jeSubmit),/登録済み/);
  assert.match(await fromPanel({...jeSubmit,member:{user:{id:"2"}}}),/<@1>/);
  assert.match(await fromPanel(await submit("BE",{mcid:"Mikan Sky"})),/Mikan Sky.*未確認/);
  assert.match(await fromPanel(button("show")),/JE: .*Alpha.*BE: .*Mikan Sky/);
  assert.match(await fromPanel(await submit("edit",{mcid:"Other Name",edition:"BE"})),/Other Name.*登録/);
  assert.equal((await get("1","BE")).mc_name,"Other Name");
  assert.match(await fromPanel(await submit("remove",{edition:"BE"})),/BE.*解除/);
  assert.equal(await get("1","BE"),null);
  assert.ok(await get());
  await fromPanel(await submit("BE",{mcid:"Sky"}));
  assert.match(await fromPanel(await submit("remove",{edition:"both"})),/JE \/ BE.*解除/);
  assert.equal(await get(),null);
  assert.equal(await get("1","BE"),null);
});
test("パネルは版の省略・空入力・別サーバー・古いフォーム・別の投稿を拒否", {timeout:10000},async()=>{
  await panelFixture();
  await fromPanel(await submit("JE",{mcid:"Alpha"}));
  for(const i of [await submit("remove",{}),await submit("remove",{edition:"invalid"}),
    await submit("JE",{mcid:"  "}),{...button("JE"),data:{custom_id:"admin_unregister",component_type:2}}]){
    const res=await (await signed(i)).json();
    assert.equal(res.type,4);
    assert.equal(res.data.flags,64);
  }
  const removal=await submit("remove",{edition:"both"});
  for(const extra of [{guild_id:"99"},{channel_id:"09"},{message:{id:"88"}}])
    assert.match(await fromPanel({...removal,...extra}),/利用できません/);
  await db.prepare("DELETE FROM registration_panels").run();
  assert.match(await fromPanel(removal),/利用できません/);
  assert.ok(await get());
});
