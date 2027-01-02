import { loadOptions, mayAssign } from "./role-permissions.ts";
import { initUnposted, settings, unpostedStep } from "./unposted.ts";
import { unpostedView } from "./unposted-view.ts";
import { canManageGuild } from "./model.ts";
import { definitions } from "./definitions.mjs";
import { discordClient, Problem } from "./discord.ts";
import { loadPanel, changePanel } from "./panel-admin.ts";
import { panelView, page, login, errorBox, guildList, invite, manager, type Guild, type Item } from "./views.ts";

export type Bindings = {
  DB: D1Database;
  DISCORD_PUBLIC_KEY: string;
  DISCORD_BOT_TOKEN?: string;
  DISCORD_CLIENT_SECRET?: string;
  DASHBOARD_ORIGIN?: string;
};
type Session = { memberRead?: boolean; access: string; app: string; csrf: string; until: number };
type Pending = { roleGuild?: string; state: string; verifier: string; app: string; until: number };
const SESSION = "__Host-mcid";
const FLOW = "__Host-mcid-flow";
const enc = new TextEncoder();

const base64url = (a: Uint8Array) => btoa(String.fromCharCode(...a)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
const cookie = (name:string, data:string, age:number) =>
  `${name}=${data}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;

// セッションとPKCEの一時情報は別の鍵で保護。Botトークンを再発行すると全セッションが失効。
async function key(token:string, label:string) {
  const material = await crypto.subtle.importKey("raw", enc.encode(token), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({name:"HKDF", hash:"SHA-256", salt:enc.encode("mcid-bot/dashboard/v1"),
    info:enc.encode(label)}, material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
async function seal(token:string, name:string, value:Session|Pending, seconds:number) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({name:"AES-GCM",iv},await key(token,name),enc.encode(JSON.stringify(value)));
  return cookie(name,base64url(new Uint8Array([...iv,...new Uint8Array(encrypted)])),seconds);
}
async function open<T extends Session|Pending>(req:Request,token:string,name:string):Promise<T|null> {
  const raw = req.headers.get("Cookie")?.split(/;\s*/).find(p=>p.startsWith(name+"="))?.slice(name.length+1);
  if (!raw || raw.length>4000) return null;
  try {
    const bytes = Uint8Array.from(atob(raw.replaceAll("-","+").replaceAll("_","/")), c=>c.charCodeAt(0));
    const clear = await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(0,12)},await key(token,name),bytes.slice(12));
    const data = JSON.parse(new TextDecoder().decode(clear));
    return data.until > Date.now() ? data : null;
  } catch { return null; }
}
type GuildCommand = {
  type:number; name:string; description:string; default_member_permissions?:string|null;
  options?:Array<{type:number;name:string;description:string;required?:boolean;min_length?:number;max_length?:number;
    choices?:Array<{name:string;value:string|number}>}>;
};
// Discordが付与するID・バージョンや、省略される既定値の違いは無視する。
function commandShape(c:GuildCommand) {
  return JSON.stringify([c.type,c.name,c.description,c.default_member_permissions??null,
    (c.options??[]).map(o=>[o.type,o.name,o.description,o.required??false,o.min_length,o.max_length,
      (o.choices??[]).map(choice=>[choice.name,choice.value])])]);
}
async function checked(response:Response) {
  if (!response.ok) throw new Problem(502,"Discordに接続できませんでした。設定を確認してからもう一度お試しください。");
  return response;
}
async function guilds(session:Session,discord:ReturnType<typeof discordClient>) {
  const res = await discord("/users/@me/guilds?limit=200","Bearer "+session.access);
  if (res.status===401 || res.status===403) throw new Problem(401,"ログインの有効期限が切れました。再度ログインしてください。");
  const list = await (await checked(res)).json<Guild[]>();
  return list.filter(g=>/^\d+$/.test(g.id) && (g.owner===true || canManageGuild(g.permissions)));
}

export async function dashboard(req:Request,env:Bindings):Promise<Response>{
  const discord=discordClient();
  const url=new URL(req.url), path=url.pathname;
  const token=env.DISCORD_BOT_TOKEN?.trim();
  const origin=env.DASHBOARD_ORIGIN || "https://mcid-bot.mcidlink.workers.dev";
  const callback=origin+"/auth/callback";
  const nonce=random();
  const headers=new Headers({
    "Cache-Control":"private, no-store", "Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff",
    "X-Frame-Options":"DENY","Content-Security-Policy":`default-src 'none'; ${/^\/servers\/\d+\/unposted$/.test(path)?"connect-src 'self'; ":""}img-src 'self' data: https://cdn.discordapp.com; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`
  });
  const html=(content:string,session?:Session,status=200)=>{
    // no-referrer では通常のフォーム送信でも Origin が null になる。
    // ログイン後の画面に限り、同一オリジンへの送信時だけ送信元を伝える。
    if(session) headers.set("Referrer-Policy","same-origin");
    headers.set("Content-Type","text/html; charset=utf-8");
    return new Response(page(content,nonce,session?.csrf),{status,headers});
  };
  const redirect=(dest:string)=>{ headers.set("Location",dest);return new Response(null,{status:303,headers}); };
  const set=(value:string)=>headers.append("Set-Cookie",value);
  const json=(data:unknown,status=200)=>Response.json(data,{status,headers});
  let roleRequest=false;
  try{
    if(url.origin!==origin) return new Response("Not Found",{status:404});
    const route=path.match(/^\/servers\/(\d{1,20})(?:\/(sync|remove|unposted(?:\/(?:preview|scan|apply))?|panel|panel\/(?:create|update|delete)))?$/);
    if(!route && !["/","/auth/login","/auth/callback","/logout"].includes(path))
      return new Response("Not Found",{status:404});
    const action=(route?.[2]==="panel"||route?.[2]==="unposted")?"":route?.[2] || (path==="/logout" ? "logout" : "");
    roleRequest=action.startsWith("unposted/");
    if(req.method!==(action?"POST":"GET")) return new Response("Method Not Allowed",{status:405,headers});
    if(!token) return html(login("管理者による初期設定が必要です。"),undefined,path==="/"?200:503);
    const bot="Bot "+token;
    if(path==="/auth/login"){
      const app=await (await checked(await discord("/applications/@me",bot))).json<{id:string;verify_key?:string}>();
      if(!/^\d+$/.test(app.id) || (app.verify_key && app.verify_key.toLowerCase()!==env.DISCORD_PUBLIC_KEY.toLowerCase()))
        throw new Problem(503,"DiscordアプリとBotの設定が一致しません。");
      const verifier=random(), state=random();
      const challenge=base64url(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(verifier))));
      const dest=url.searchParams.get("unposted")||"";
      const roleGuild=/^\d{1,20}$/.test(dest)?dest:undefined;
      set(await seal(token,FLOW,{roleGuild,verifier,state,app:app.id,until:Date.now()+300000},300));
      const params=new URLSearchParams({client_id:app.id,response_type:"code",scope:roleGuild?"guilds guilds.members.read":"guilds",redirect_uri:callback,
        state,code_challenge:challenge,code_challenge_method:"S256"});
      return redirect("https://discord.com/oauth2/authorize?"+params);
    }
    if(path==="/auth/callback"){
      const flow=await open<Pending>(req,token,FLOW);
      const query=url.searchParams,code=query.get("code");
      set(cookie(FLOW,"",0));
      if(!flow || flow.state!==query.get("state") || !code || (query.has("iss") && query.get("iss")!=="https://discord.com"))
        throw new Problem(400,"認証がキャンセルされたか、期限が切れました。ログインをやり直してください。");
      const params=new URLSearchParams({client_id:flow.app,grant_type:"authorization_code",code,redirect_uri:callback,code_verifier:flow.verifier});
      if(env.DISCORD_CLIENT_SECRET) params.set("client_secret",env.DISCORD_CLIENT_SECRET);
      const res=await checked(await discord("/oauth2/token","",params));
      const answer=await res.json<{access_token:string;expires_in:number;scope:string}>();
      const ttl=Math.min(1800,Math.floor(answer.expires_in));
      if(!answer.access_token||!(ttl>0)||!answer.scope?.split(" ").includes("guilds")) throw new Problem(401,"サーバー一覧へのアクセスを許可してください。");
      const memberRead=answer.scope.split(" ").includes("guilds.members.read");
      if(flow.roleGuild&&!memberRead) throw new Problem(403,"ロール情報の読み取りを許可してください。");
      set(await seal(token,SESSION,{memberRead,app:flow.app,csrf:random(),access:answer.access_token,until:Date.now()+ttl*1000},ttl));
      return redirect(flow.roleGuild?"/servers/"+flow.roleGuild+"/unposted":"/");
    }
    const session=await open<Session>(req,token,SESSION);
    if(!session&&roleRequest) return json({error:"ログインし直してから、対象者を再確認してください。"},401);
    if(!session) return path==="/" ? html(login()) : redirect("/");
    let form=new URLSearchParams();
    if(action){
      if(req.headers.get("Origin")!==origin || req.headers.get("Content-Type")?.split(";")[0]!=="application/x-www-form-urlencoded" ||
          Number(req.headers.get("Content-Length"))>(roleRequest?12000:4096)) throw new Problem(403,"送信元を確認できませんでした。トップからサーバーを選び直して、もう一度操作してください。");
      form=new URLSearchParams(await req.text());
      if(form.get("csrf")!==session.csrf) throw new Problem(403,"ログイン情報と画面が一致しません。トップからサーバーを選び直してください。");
      if(action==="logout"){ set(cookie(SESSION,"",0));set(cookie(FLOW,"",0));return redirect("/"); }
    }
    // ブラウザの選択値を信用せず、各リクエストでユーザーとアプリ双方の権限を照合。
    const list=await guilds(session,discord);
    if(!route) return html(guildList(list),session);
    const id=route[1],guild=list.find(g=>g.id===id);
    if(!guild) throw new Problem(403,"このサーバーを管理する権限がありません。");
    const base="/servers/"+id;
    if(route[2]?.startsWith("unposted")){
      if(!mayAssign(guild)) throw new Problem(403,"この機能にはロールの管理権限が必要です。");
      if(!guild.owner&&!session.memberRead){
        if(roleRequest) throw new Problem(403,"ロール情報へのアクセスを許可してください。");
        return html(`<section class="panel"><h1>未投稿者へのロール付与</h1>
          <p>付与できるロールの順位とチャンネルの閲覧権限を確認するため、あなた自身のサーバー内のメンバー情報を読み取ります。</p>
          <a class="btn" href="/auth/login?unposted=${id}">Discordで権限を確認</a></section>`,session);
      }
      const context={guild,bot,discord,access:session.access};
      const options=await loadOptions(context);
      if(!action||action==="unposted/preview") await initUnposted(env.DB);
      if(!action) return html(unpostedView(guild,session.csrf,options,await settings(env.DB,id)),session);
      return json(await unpostedStep(env.DB,context,options,session.csrf,action.split("/")[1],form));
    }
    if(route[2]?.startsWith("panel")){
      const state=await loadPanel(env.DB,id,discord,bot);
      if(!action) return html(panelView(guild,session.csrf,state,url.searchParams.get("done")),session);
      const result=await changePanel(env.DB,id,discord,bot,state,action,form);
      return redirect(base+"/panel?done="+result);
    }
    const commands=`/applications/${session.app}/guilds/${id}/commands`;
    const installed=await discord(commands,bot);
    if(installed.status===403 || installed.status===404)
      return html(invite(guild,session.app),session,action?403:200);
    const existing=await (await checked(installed)).json<GuildCommand[]>();
    const defs=definitions(false);
    const current=new Map(existing.filter(c=>c.type===1).map(c=>[c.name,commandShape(c)]));
    const count=defs.filter(d=>current.has(d.name)).length;
    if(action==="sync"){
      // 未登録を優先。途中で停止しても、次回は未反映の分だけを送る。
      const pending=defs.filter(d=>current.get(d.name)!==commandShape(d))
        .sort((a,b)=>Number(current.has(a.name))-Number(current.has(b.name)));
      for(const command of pending){
        const response=await discord(commands,bot,JSON.stringify(command));
        if(!response.ok) throw new Problem(502,`/${command.name} の登録に失敗しました（Discord HTTP ${response.status}）。`);
        await response.body?.cancel();
      }
      return redirect(base+"?done=sync");
    }
    if(action==="remove"){
      const user=form.get("user"),edition=form.get("edition"),revision=form.get("revision");
      if(!user || !/^\d+$/.test(user) || !revision || !["JE","BE"].includes(edition||""))
        throw new Problem(400,"対象の登録を指定してください。");
      const result=await env.DB.prepare("DELETE FROM registrations WHERE guild_id=? AND discord_id=? AND edition=? AND revision=?")
        .bind(id,user,edition,revision).run();
      if(!result.meta.changes) throw new Problem(409,"登録内容が変わったため解除を中止しました。一覧から確認してください。");
      return redirect(base+"?done=remove");
    }
    const q=(url.searchParams.get("q")||"").trim().slice(0,64);
    const filter=url.searchParams.get("edition");
    const edition=filter==="JE"||filter==="BE" ? filter : "";
    const where=`FROM registrations WHERE guild_id=? AND (?='' OR edition=?)
      AND (?='' OR instr(name_key,?)>0 OR instr(discord_id,?)>0)`;
    const args=[id,edition,edition,q,q.toLowerCase(),q];
    const offset=Math.min(1000000,Math.max(0,parseInt(url.searchParams.get("page")||"1",10)||1)-1)*20;
    const [stats,results]=await env.DB.batch([
      env.DB.prepare(`SELECT COUNT(DISTINCT discord_id) AS members, COUNT(*) AS total,
        COUNT(CASE WHEN edition='JE' THEN 1 END) AS java, COUNT(CASE WHEN verified=0 THEN 1 END) AS unknown
        FROM registrations WHERE guild_id=?`).bind(id),
      env.DB.prepare(`SELECT mc_name,discord_id,edition,revision,verified ${where}
        ORDER BY name_key,discord_id,edition LIMIT 21 OFFSET ?`).bind(...args,offset)
    ]);
    return html(manager(guild,session.csrf,count,defs.length,stats.results[0] as Record<string,number>,
      results.results as unknown as Item[],q,edition,offset,url.searchParams.get("done")),session);
  }catch(e){
    const err=e instanceof Problem?e:new Problem(503,"データを取得できませんでした。時間をおいてやり直してください。");
    if(err.status===401) set(cookie(SESSION,"",0));
    if(roleRequest) return json({error:err.message},err.status);
    return html(errorBox(err.message),undefined,err.status);
  }
}
