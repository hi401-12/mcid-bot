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
let intercept, panelError;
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
    return Reply.json({access_token:"mock-user-token",scope:"guilds",expires_in:3600});
  }
  if(path==="/users/@me/guilds"){
    assert.equal(request.headers.get("Authorization"),"Bearer mock-user-token");
    return Reply.json([{id:"111",name:"<Admin>",permissions},{id:"222",name:"Hidden",permissions:"4"},
      {id:"333",name:"Owner",permissions:"0",owner:true}]);
  }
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
  const start=await get("/auth/login");
  assert.equal(start.status,303);
  const url=new URL(start.headers.get("Location"));
  assert.equal(url.origin,"https://discord.com");
  assert.equal(url.searchParams.get("scope"),"guilds");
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
    headers:{cookie,origin:from,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({csrf,...data}).toString()});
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
