import {roleFixture,member,message} from "./role-fixture.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { Miniflare, Response as Reply } from "miniflare";
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { definitions as commands } from "../src/definitions.mjs";

const origin = "https://mcid-bot.mcidlink.workers.dev";
let runtime,db,installed=true,permissions="32",challenge;
const changes=[];
const attempts=[];
let intercept, panelError, rolesMock, roleScope=false;
const posted=[];
const mock=async request=>{
  const u=new URL(request.url);
  assert.equal(u.hostname,"discord.com");
  const path=u.pathname.replace("/api/v10","");
  if(path==="/oauth2/token"){
    const form=new URLSearchParams(await request.text());
    assert.equal(form.get("code"),"example");
    assert.equal(form.get("redirect_uri"),origin+"/auth/callback");
    assert.equal(createHash("sha256").update(form.get("code_verifier")).digest("base64url"),challenge);
    return Reply.json({access_token:"mock-user-token",scope:roleScope?"guilds guilds.members.read":"guilds",expires_in:3600});
  }
  if(path==="/users/@me/guilds"){
    assert.equal(request.headers.get("Authorization"),"Bearer mock-user-token");
    return Reply.json([{id:"111",name:"<Admin>",permissions},{id:"222",name:"Hidden",permissions:"4"},
      {id:"333",name:"Owner",permissions:"0",owner:true}]);
  }
  if(rolesMock && /^\/(guilds|channels|users)\//.test(path))return rolesMock.handle(request,path,u);
  assert.equal(request.headers.get("Authorization"),"Bot mock-bot-token");
  if(path==="/applications/@me")return Reply.json({id:"123",verify_key:"public"});
  if(path==="/applications/123/guilds/111/commands"){
    if(!installed)return Reply.json({}, {status:403});
    if(request.method==="POST"){
      const command=await request.json();
      attempts.push(command.name);
      const error=intercept?.(command.name);
      if(error) return error;
      const index=changes.findIndex(c=>c.type===command.type && c.name===command.name);
      if(index===-1) changes.push(command);
      else changes[index]=command;
      return Reply.json(command);
    }
    const error=intercept?.("GET");
    if(error) return error;
    return Reply.json(changes);
  }
  if(path==="/guilds/111/channels")return Reply.json([
    {id:"44",guild_id:"111",name:"登録 <test>",type:0,position:1},
    {id:"45",guild_id:"111",name:"お知らせ",type:5,position:2},
    {id:"46",guild_id:"111",name:"VC",type:2,position:3},
    {id:"47",guild_id:"222",name:"Elsewhere",type:0,position:0}
  ]);
  if(path==="/channels/44/messages"||path==="/channels/44/messages/55"){
    const body=request.method==="DELETE"?null:await request.json();
    posted.push({path,method:request.method,body});
    if(panelError)return panelError();
    if(!body)return new Reply(null,{status:204});
    return Reply.json({id:"55",channel_id:"44"});
  }
  throw new Error("Unexpected API route");
};
before(async()=>{
  const {outputFiles}=await build({entryPoints:["src/index.ts"],format:"esm",bundle:true,minify:true,write:false});
  runtime=new Miniflare({cf:false,workers:[{
    config:{name:"dashboard",compatibilityDate:"2026-12-01",manifest:{mainModule:"worker.mjs",modulesRoot:process.cwd(),
      modules:{"worker.mjs":{type:"esm",contents:outputFiles[0].text}}},
      env:{DISCORD_PUBLIC_KEY:{type:"text",value:"public"},DISCORD_BOT_TOKEN:{type:"text",value:"mock-bot-token"},DB:{type:"d1",id:"DB"}},
      exports:{}},dev:{rootPath:process.cwd(),outboundService:{type:"fetcher",handler:mock}}}]});
  db=await runtime.getD1Database("DB");
  const sql=readFileSync("migrations/0001_init.sql","utf8").replace(/^--.*$/gm,"");
  for(const stmt of sql.split(";")) if(stmt.trim())await db.prepare(stmt).run();
  for (const [guild,edition,name] of [["111","BE","Foo <b>"],["111","JE","Another"],["222","JE","Private"]]){
    await db.prepare("INSERT INTO registrations VALUES(?,?,?,?,?,?,?,?)").bind(guild,"999",edition,"id",name,name.toLowerCase(),1,"rev").run();
  }
});
after(async()=>{await runtime?.dispose()});
const get=(path,cookie="")=>runtime.dispatchFetch(origin+path,{redirect:"manual",headers:{cookie}});
async function begin(){
  const start=await get(roleScope?"/auth/login?unposted=111":"/auth/login");
  assert.equal(start.status,303);
  const url=new URL(start.headers.get("Location"));
  assert.equal(url.origin,"https://discord.com");
  assert.equal(url.searchParams.get("scope"),roleScope?"guilds guilds.members.read":"guilds");
  assert.equal(url.searchParams.get("code_challenge_method"),"S256");
  challenge=url.searchParams.get("code_challenge");
  const state=url.searchParams.get("state");
  return {callback:"/auth/callback?code=example&iss=https%3A%2F%2Fdiscord.com&state="+state,
    flow:start.headers.get("set-cookie").split(";")[0]};
}
async function login(){
  const {callback,flow}=await begin();
  const res=await get(callback,flow);
  assert.equal(res.status,303);
  const set=res.headers.getSetCookie().find(c=>c.startsWith("__Host-mcid="));
  assert.match(set,/Secure; HttpOnly; SameSite=Lax/);
  assert.doesNotMatch(set,/mock-user-token|mock-bot-token/);
  const cookie=set.split(";")[0];
  const home=await (await get("/",cookie)).text();
  const csrf=home.match(/name="csrf" value="([^"]+)"/)[1];
  const post=(path,data={},from=origin)=>runtime.dispatchFetch(origin+path,{redirect:"manual",method:"POST",
    headers:{cookie,origin:from,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(Object.entries({csrf,...data}).flatMap(([k,v])=>[v].flat().map(x=>[k,x]))).toString()});
  return {cookie,home,post};
}
test("OAuthのstate、発行元、セッションを検証し、非管理サーバーを隠す",async()=>{
  const {callback,flow}=await begin();
  assert.equal((await get(callback+"tamper",flow)).status,400);
  assert.equal((await get(callback.replace("discord.com","invalid.example"),flow)).status,400);
  assert.equal((await get(callback)).status,400);
  const {cookie,home,post}=await login();
  assert.match(home,/&lt;Admin&gt;/);assert.match(home,/Owner/);assert.doesNotMatch(home,/Hidden|mock-user-token|mock-bot-token/);
  assert.equal((await get("/servers/222",cookie)).status,403);
  assert.equal((await get("/servers/111",cookie+"oops")).status,303);
  assert.match((await post("/logout")).headers.get("set-cookie"),/Max-Age=0/);
});
test("絞り込みとエスケープ、未導入時は一覧を表示しない",async()=>{
  const {cookie}=await login();
  const res=await get("/servers/111?q=foo&edition=BE",cookie);
  assert.equal(res.status,200);
  assert.match(res.headers.get("Cache-Control"),/no-store/);
  const html=await res.text();
  assert.match(html,/Foo &lt;b&gt;/);assert.doesNotMatch(html,/Another|Private/);
  installed=false;
  try{const invite=await (await get("/servers/111",cookie)).text();assert.match(invite,/guild_id=111/);assert.doesNotMatch(invite,/Another|Foo/)}
  finally{installed=true}
});
test("フォームの送信元を同一オリジンだけに伝え、送信元不明の操作を拒否する",async()=>{
  const {post,cookie}=await login();
  for(const path of ["/","/servers/111","/servers/111?done=sync"]){
    const page=await get(path,cookie);
    assert.equal(page.status,200);
    assert.equal(page.headers.get("Referrer-Policy"),"same-origin");
    assert.match(await page.text(),/method="post"/);
  }
  for(const path of ["/","/auth/login"]){
    assert.equal((await get(path)).headers.get("Referrer-Policy"),"no-referrer");
  }
  for(const path of ["/servers/111/sync","/servers/111/remove","/logout"]){
    const rejected=await post(path,{},"null");
    assert.equal(rejected.status,403);
    assert.match(await rejected.text(),/送信元を確認できませんでした/);
  }
  assert.equal(changes.length,0);
});
test("CSRF、他サーバー、権限剥奪時の拒否とコマンド同期",async()=>{
  const {post,cookie}=await login();
  assert.equal((await post("/servers/111/sync",{},"https://outside.example")).status,403);
  assert.equal((await post("/servers/111/sync",{csrf:"wrong"})).status,403);
  assert.equal((await post("/servers/222/sync")).status,403);
  permissions="0";assert.equal((await post("/servers/111/sync")).status,403);
  permissions="8";assert.equal(changes.length,0);
  assert.equal((await post("/servers/111/sync")).status,303);
  assert.equal(changes.length,7);
  assert.equal(changes.find(c=>c.name==="admin_unregister").default_member_permissions,"32");
  assert.deepEqual(changes.find(c=>c.name==="help").options,[]);
  const synced=await (await get("/servers/111?done=sync",cookie)).text();
  assert.match(synced,/7件のコマンドを同期しました/);
  assert.match(synced,/7 \/ 7/);
});
function setupSync(t,existing,handler){
  const original=changes.splice(0,changes.length,...existing);
  attempts.length=0;
  intercept=handler;
  t.after(()=>{intercept=undefined;changes.splice(0,changes.length,...original);attempts.length=0});
}
test("6件のサーバーにhelpだけを追加し、再同期時は書き込まない",async t=>{
  const existing=commands(false).filter(c=>c.name!=="help");
  for(const c of existing){
    c.id="567";
    c.default_member_permissions??=null;
    for(const option of c.options)if(!option.required)delete option.required;
  }
  setupSync(t,[...existing,{type:2,name:"help"},{type:1,name:"other"}]);
  const {post}=await login();
  assert.equal((await post("/servers/111/sync")).status,303);
  assert.deepEqual(attempts,["help"]);
  delete changes.find(c=>c.name==="help"&&c.type===1).options;
  assert.equal((await post("/servers/111/sync")).status,303);
  assert.deepEqual(attempts,["help"]);
  assert.equal(changes.length,9);
});
test("一覧GETと個別POSTの短い429は待って再試行し、成功した分を再送しない",async t=>{
  const existing=commands(false).slice(0,6);
  existing[0].options[0].choices[0].name="旧JE";
  existing[5].default_member_permissions=null;
  let reads=0;
  setupSync(t,existing,name=>{
    if(name==="GET" && ++reads===1)return new Reply("limited",{status:429,headers:{"Retry-After":"0.02"}});
    if(name==="register" && attempts.length===2)return Reply.json({retry_after:0.02},{status:429});
  });
  const {post}=await login();
  const start=Date.now();
  assert.equal((await post("/servers/111/sync")).status,303);
  assert.ok(Date.now()-start>=300);
  assert.equal(reads,2);
  assert.deepEqual(attempts,["help","register","register","admin_unregister"]);
  assert.equal(changes[5].default_member_permissions,"32");
});
test("長い429は待ち時間を示し、再開時は残りだけ送信する",async t=>{
  setupSync(t,commands(false).slice(0,5),name=>name==="help"?
    Reply.json({retry_after:41.3},{status:429,headers:{"Retry-After":"42"}}):undefined);
  const {post}=await login();
  const res=await post("/servers/111/sync");
  assert.equal(res.status,429);
  assert.match(await res.text(),/42秒以上/);
  assert.deepEqual(attempts,["admin_unregister","help"]);
  intercept=undefined;
  assert.equal((await post("/servers/111/sync")).status,303);
  assert.deepEqual(attempts,["admin_unregister","help","help"]);
});
test("連続する制限は再試行2回で終了し、その他のエラーは繰り返さない",async t=>{
  setupSync(t,commands(false).slice(0,6),name=>name==="help"?Reply.json({retry_after:0.01},{status:429}):undefined);
  const {post}=await login();
  assert.equal((await post("/servers/111/sync")).status,429);
  assert.deepEqual(attempts,["help","help","help"]);
  intercept=name=>name==="help"?Reply.json({message:"private"},{status:400}):undefined;
  const res=await post("/servers/111/sync");
  const html=await res.text();
  assert.match(html,/\/help .*HTTP 400/);
  assert.doesNotMatch(html,/private/);
  assert.equal(attempts.length,4);
});
test("登録が変更された場合と別サーバーの解除は拒否し、指定した版だけを解除する",async()=>{
  const {post,cookie}=await login();
  const data={user:"999",edition:"JE",revision:"rev"};
  assert.equal((await post("/servers/222/remove",data)).status,403);
  assert.equal((await post("/servers/111/remove",{...data,revision:"older"})).status,409);
  assert.equal((await post("/servers/111/remove",data)).status,303);
  const remaining=await db.prepare("SELECT mc_name FROM registrations ORDER BY guild_id").all();
  assert.deepEqual(remaining.results.map(x=>x.mc_name),["Foo <b>","Private"]);
});

const panels="/servers/111/panel";
test("サーバーと権限を再検証。パネル二重設置防止、同じ投稿を更新・削除してもMCIDは維持",async()=>{
  const {cookie,post}=await login();
  const pre=await (await get(panels,cookie)).text();
  assert.match(pre,/登録 &lt;test&gt;/);
  assert.doesNotMatch(pre,/Elsewhere|value="46"/);
  const create=(channel="44")=>post(panels+"/create",{channel});
  assert.equal((await post("/servers/222/panel/create",{channel:"44"})).status,403);
  assert.equal((await post(panels+"/create",{channel:"44",csrf:"wrong"})).status,403);
  permissions="0";
  assert.equal((await create()).status,403);
  permissions="32";
  for(const id of ["46","47","99"])assert.equal((await create(id)).status,400);
  assert.equal(posted.length,0);
  const start=await db.prepare("SELECT * FROM registrations").all();
  const results=await Promise.all([create(),create()]);
  assert.deepEqual(results.map(r=>r.status).sort(),[303,409]);
  assert.equal(posted.length,1);
  const body=posted[0].body;
  assert.equal(body.enforce_nonce,true);
  assert.deepEqual(body.allowed_mentions.parse,[]);
  assert.equal(body.components.flatMap(x=>x.components).length,5);
  const key=body.nonce;
  assert.match(await (await get(panels,cookie)).text(),/discord.com\/channels\/111\/44\/55/);
  assert.equal((await post(panels+"/update",{key:"old"})).status,409);
  assert.equal((await post(panels+"/update",{key,channel:"47"})).status,303);
  assert.equal(posted[1].method,"PATCH");
  assert.equal(posted[1].path,"/channels/44/messages/55");
  assert.equal((await post(panels+"/delete",{key})).status,400);
  assert.equal((await post(panels+"/delete",{key,confirm:"yes"})).status,303);
  assert.equal(posted[2].method,"DELETE");
  assert.deepEqual((await db.prepare("SELECT * FROM registrations").all()).results,start.results);
});
test("送信権限不足や一時障害から再試行でき、Discordで消えたパネルは再設置できる",async t=>{
  t.after(()=>{panelError=undefined});
  const {post}=await login();
  const create=()=>post(panels+"/create",{channel:"44"});
  panelError=()=>Reply.json({code:50013},{status:403});
  assert.equal((await create()).status,403);
  panelError=()=>Reply.json({},{status:502});
  assert.equal((await create()).status,502);
  const key=posted.at(-1).body.nonce;
  panelError=undefined;
  assert.equal((await create()).status,303);
  assert.equal(posted.at(-1).body.nonce,key);
  panelError=()=>Reply.json({code:10008},{status:404});
  assert.match((await post(panels+"/update",{key})).headers.get("Location"),/done=missing/);
  panelError=undefined;
  assert.equal((await create()).status,303);
  assert.notEqual(posted.at(-1).body.nonce,key);
});

const target="/servers/333/unposted";
const filterInput={channel:"44",role:"50",ignore:["51","52"]};
const confirm=ticket=>({ticket,confirm:"yes"});
async function setupRoles(t){
  rolesMock=roleFixture();
  t.after(()=>{rolesMock=undefined;roleScope=false;permissions="32"});
  const {post,cookie}=await login();
  const preview=(fields={})=>post(target+"/preview",{...filterInput,...fields});
  const apply=(ticket,fields={})=>post(target+"/apply",{...confirm(ticket),...fields});
  return {state:rolesMock,post,cookie,preview,apply};
}
test("未投稿者のプレビューと手動付与。投稿・返信・Bot・審査中・付与済み・複数除外を区別",async t=>{
  const {state,cookie,preview,apply}=await setupRoles(t);
  const html=await (await get(target,cookie)).text();
  assert.match(html,/&lt;未投稿&gt;/);
  assert.doesNotMatch(html,/<未投稿>/);
  const job=await (await preview()).json();
  assert.equal(job.phase,"review");
  assert.deepEqual(job.people,[["2","user2"],["9","user9"]]);
  assert.equal(job.excluded,4);
  assert.equal(job.already,1);
  assert.deepEqual(state.writes,[]);
  assert.match(await (await get(target,cookie)).text(),/value="52" checked/);
  assert.doesNotMatch((await db.prepare("SELECT state FROM unposted_runs WHERE ticket=?").bind(job.ticket).first()).state,/not stored/);
  const out=await (await apply(job.ticket,{role:"55",user:"1"})).json();
  assert.equal(out.granted,2);
  assert.deepEqual(state.writes,[["2","50"],["9","50"]]);
  assert.equal((await apply(job.ticket)).status,409);
  const next=await (await preview()).json();
  assert.equal(next.total,0);
  assert.equal(next.ticket,"");
});
test("未投稿者の確定後に投稿・除外・脱退した人を再確認し、新規参加者は付与しない",async t=>{
  const {state,preview,apply}=await setupRoles(t);
  state.members.push(member(10),member(11));
  const job=await (await preview()).json();
  state.messages.unshift(message(92,2));
  state.members.find(m=>m.user.id==="9").roles.push("51");
  state.members=state.members.filter(m=>m.user.id!=="10");
  state.members.push(member(12));
  const result=await (await apply(job.ticket)).json();
  assert.equal(result.skipped,3);
  assert.deepEqual(state.writes,[["11","50"]]);
});
test("1000人超・500件超の古い投稿・複数バッチ・途中の実行と二重送信",async t=>{
  const {state,preview,apply,post}=await setupRoles(t);
  state.members=Array.from({length:1008},(_,i)=>member(i+1000,i<1000?["51"]:[]));
  state.messages=Array.from({length:513},(_,i)=>message(8000-i,i===512?2000:1000));
  let step=await (await preview()).json();
  assert.equal(step.phase,"history");
  assert.equal((await apply(step.ticket)).status,409);
  step=await (await preview()).json();
  step=await (await post(target+"/scan",{ticket:step.ticket})).json();
  assert.equal(step.phase,"review");
  assert.equal(step.total,7);
  assert.equal(step.messages,513);
  assert.equal(step.members,1008);
  assert.deepEqual(state.writes,[]);
  const putTimes=[];
  state.fail=req=>{if(req.method==="PUT")putTimes.push(performance.now())};
  const replies=await Promise.all([apply(step.ticket),apply(step.ticket)]);
  assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
  step=await replies.find(r=>r.ok).json();
  assert.equal(step.phase,"granting");
  assert.equal((await (await apply(step.ticket)).json()).granted,7);
  assert.equal(state.writes.length,7);
  assert.equal(putTimes.length,7);
  // 6人目から次のリクエストの7人目までを含める。計測の誤差は20msまで許容。
  for(let i=1;i<putTimes.length;i++) assert.ok(putTimes[i]-putTimes[i-1]>=1180);
  assert.ok(!state.writes.some(([id])=>id==="2000"));
});
test("履歴権限の上書き・取得失敗・不正な指定・管理ロールは付与前に拒否",async t=>{
  const {state,preview,apply,post}=await setupRoles(t);
  for(const role of ["333","53","54","55","56","57","999"])
    assert.equal((await preview({role})).status,403);
  assert.equal((await preview({ignore:["99"]})).status,400);
  assert.equal((await preview({ignore:"50"})).status,400);
  assert.equal((await preview({channel:"45"})).status,403);
  assert.equal((await preview({csrf:"fake"})).status,403);
  assert.equal((await post("/servers/222/unposted/preview",filterInput)).status,403);
  const job=await (await preview()).json();
  state.channels[0].permission_overwrites=[{type:0,id:"333",deny:"65536",allow:"0"}];
  assert.equal((await apply(job.ticket)).status,403);
  assert.equal((await preview()).status,403);
  state.channels[0].permission_overwrites.push({type:0,id:"56",allow:"65536",deny:"0"});
  assert.equal((await preview()).status,200);
  state.channels[0].permission_overwrites.push({type:1,id:"123",deny:"1024",allow:"0"});
  assert.equal((await preview()).status,403);
  state.channels[0].permission_overwrites=[];
  state.fail=(_,p)=>p.endsWith("/members")?Reply.json({},{status:403}):undefined;
  assert.match((await (await preview()).json()).error,/Server Members Intent/);
  state.fail=(_,p)=>p.endsWith("/messages")?Reply.json({},{status:503}):undefined;
  assert.equal((await preview()).status,502);
  state.fail=undefined;
  state.bot.roles=[];
  assert.equal((await preview()).status,403);
  assert.deepEqual(state.writes,[]);
});
test("確認ボタン、同じログイン、未失効のチケットが必要。付与失敗時に中断",async t=>{
  const {state,preview,apply,post}=await setupRoles(t);
  state.messages=[];
  const first=await (await preview()).json();
  assert.equal(first.total,4);
  const other=await login();
  assert.equal((await other.post(target+"/apply",confirm(first.ticket))).status,409);
  assert.equal((await post(target+"/apply",{ticket:first.ticket})).status,409);
  const second=await (await preview()).json();
  await db.prepare("UPDATE unposted_runs SET expires=0 WHERE ticket=?").bind(second.ticket).run();
  assert.equal((await apply(second.ticket)).status,409);
  const third=await (await preview()).json();
  state.fail=(req,path)=>req.method==="PUT"&&path.includes("/members/2/")?Reply.json({},{status:403}):undefined;
  const out=await (await apply(third.ticket)).json();
  assert.equal(out.phase,"done");
  assert.equal(out.granted,1);
  assert.equal(out.failed,1);
  assert.match(out.stop,/403/);
  assert.deepEqual(state.writes,[["1","50"]]);
});
test("オーナー以外は追加のOAuth認可とロール順位を検証し、権限剥奪後は拒否",async t=>{
  const {state,cookie}=await setupRoles(t);
  const base="/servers/111/unposted";
  assert.equal((await get(base,cookie)).status,403);
  permissions="268435488";
  assert.match(await (await get(base,cookie)).text(),/Discordで権限を確認/);
  roleScope=true;
  const admin=await login();
  assert.equal((await admin.post(base+"/preview",{...filterInput,role:"58"})).status,403);
  const check=await (await admin.post(base+"/preview",filterInput)).json();
  assert.equal(check.phase,"review");
  state.actor.roles=[];
  assert.equal((await admin.post(base+"/apply",confirm(check.ticket))).status,403);
  assert.deepEqual(state.writes,[]);
});
test("付与の直前に権限が変わった場合、または履歴が突然空になった場合は処理を止める",async t=>{
  const {state,preview,apply}=await setupRoles(t);
  const first=await (await preview()).json();
  state.roles.find(r=>r.id==="50").permissions="8";
  assert.equal((await apply(first.ticket)).status,403);
  state.roles.find(r=>r.id==="50").permissions="0";
  const second=await (await preview()).json();
  state.messages=[];
  assert.equal((await apply(second.ticket)).status,502);
  assert.deepEqual(state.writes,[]);
});
test("付与の429は最低1.2秒とDiscordの指定の長い方を待ち、成功済みの人には再送しない",async t=>{
  const {state,preview,apply}=await setupRoles(t);
  const job=await (await preview()).json();
  const times=[];
  state.fail=(req,path)=>{
    if(req.method!=="PUT"||!path.includes("/members/9/"))return;
    times.push(performance.now());
    if(times.length===1)return Reply.json({retry_after:0.01},{status:429});
    if(times.length===2)return Reply.json({retry_after:0.01},{status:429,headers:{"Retry-After":"1.6"}});
  };
  const out=await (await apply(job.ticket)).json();
  assert.equal(out.granted,2);
  assert.deepEqual(state.writes,[["2","50"],["9","50"]]);
  assert.equal(times.length,3);
  assert.ok(times[1]-times[0]>=1180);
  assert.ok(times[2]-times[1]>=1600);
});
test("長い429では付与を停止し、再確認で未付与の人だけを表示する",async t=>{
  const {state,preview,apply}=await setupRoles(t);
  const job=await (await preview()).json();
  state.fail=(req,path)=>req.method==="PUT"&&path.includes("/members/9/")?
    Reply.json({retry_after:45},{status:429}):undefined;
  const out=await (await apply(job.ticket)).json();
  assert.equal(out.phase,"done");
  assert.match(out.stop,/429.*45秒/);
  assert.equal(out.granted,1);
  assert.deepEqual(state.writes,[["2","50"]]);
  assert.deepEqual((await (await preview()).json()).people,[["9","user9"]]);
});
