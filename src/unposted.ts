import { Problem } from "./discord.ts";
import { readDiscord, snowflake, type Access, type Member, type Options } from "./role-permissions.ts";

export type Config={channel:string;role:string;ignore:string[]};
type Phase="members"|"history"|"review"|"granting"|"done";
type Job={
  config:Config;selection:string; phase:Phase; after:string; before:string; latest:string;
  people:Record<string,string>; members:number; messages:number; excluded:number; already:number;
  total:number; granted:number; skipped:number; failed:number;
};
type Message={id:string;channel_id:string;author:{id:string;bot?:boolean};type:number;webhook_id?:string};
const stale=()=>new Problem(409,"対象一覧が古いか、処理済みです。設定画面から再確認してください。");
const incomplete=()=>new Problem(502,"投稿履歴かメンバー一覧を最後まで確認できませんでした。処理を中止しました。");
const readError="履歴を取得できません。Botの「チャンネルを見る」「メッセージ履歴を読む」を確認してください";
const memberError="メンバー一覧を取得できません。Discord Developer Portal の Bot で Server Members Intent を有効にしてください";

// サーバーごとの設定と、ブラウザで処理中の一時データを分ける。投稿本文は保存しない。
export async function initUnposted(db:D1Database){
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS unposted_settings (guild TEXT PRIMARY KEY, config TEXT NOT NULL)"),
    db.prepare(`CREATE TABLE IF NOT EXISTS unposted_runs (
      ticket TEXT PRIMARY KEY,guild TEXT NOT NULL,session TEXT NOT NULL,expires INTEGER NOT NULL,state TEXT NOT NULL,
      UNIQUE(guild,session))`),
    db.prepare("DELETE FROM unposted_runs WHERE expires<=?").bind(Date.now())
  ]);
}
export async function settings(db:D1Database,guild:string):Promise<Config|null>{
  const data=await db.prepare("SELECT config FROM unposted_settings WHERE guild=?").bind(guild).first<string>("config");
  return data?JSON.parse(data):null;
}
function selection(config:Config,options:Options){
  const channel=options.channels.find(c=>c.id===config.channel);
  const role=options.assignable.find(r=>r.id===config.role);
  const ignore=config.ignore.map(id=>options.roles.find(r=>r.id===id));
  if(!channel) throw new Problem(403,"このチャンネルを利用できません。チャンネルと履歴を閲覧できるか確認してください。");
  if(!role) throw new Problem(403,"付与できないロールです。ロールの順位と権限を確認してください。");
  if(ignore.some(r=>!r||r.id===role.id)) throw new Problem(400,"除外ロールには付与ロールと異なる、このサーバーのロールを指定してください。");
  return JSON.stringify([channel.name,role.name,role.permissions,ignore.map(r=>r?.name)]);
}
function start(form:URLSearchParams,options:Options):Job{
  const config={channel:form.get("channel")||"",role:form.get("role")||"",ignore:[...new Set(form.getAll("ignore"))]};
  return {config,selection:selection(config,options),phase:"members",after:"0",before:"",latest:"0",
    people:{},members:0,messages:0,excluded:0,already:0,total:0,granted:0,skipped:0,failed:0};
}
function filter(m:Member,c:Config){
  if(!snowflake(m?.user?.id)||!Array.isArray(m.roles)||!m.roles.every(snowflake)) throw incomplete();
  if(m.user.bot||m.pending||m.roles.some(r=>c.ignore.includes(r))) return "excluded";
  if(m.roles.includes(c.role)) return "already";
  return null;
}
async function members(ctx:Access,j:Job){
  const rows=await readDiscord<Member[]>(ctx,`/guilds/${ctx.guild.id}/members?limit=1000&after=${j.after}`,memberError);
  if(!Array.isArray(rows)||rows.length>1000||(!rows.length&&j.after==="0")) throw incomplete();
  const previous=BigInt(j.after);
  for(const m of rows){
    const skip=filter(m,j.config);
    const id=m.user.id;
    if(BigInt(id)<=previous) throw incomplete();
    if(BigInt(id)>BigInt(j.after)) j.after=id;
    j.members++;
    if(skip) j[skip]++;
    else j.people[id]=m.nick||m.user.global_name||m.user.username||id;
  }
  if(rows.length<1000) j.phase="history";
}
async function messages(ctx:Access,j:Job,before:string){
  const path=`/channels/${j.config.channel}/messages?limit=100`+(before?"&before="+before:"");
  const rows=await readDiscord<Message[]>(ctx,path,readError);
  if(!Array.isArray(rows)||rows.length>100) throw incomplete();
  let cursor=before;
  for(const m of rows){
    if(!snowflake(m?.id)||!snowflake(m.author?.id)||m.channel_id!==j.config.channel||
       !Number.isInteger(m.type)||(cursor&&BigInt(m.id)>=BigInt(cursor))) throw incomplete();
    cursor=m.id;
    // 通常投稿・返信。添付だけの投稿も含める。参加通知やWebhookは対象外。
    if(!m.webhook_id&&!m.author.bot&&(m.type===0||m.type===19)) delete j.people[m.author.id];
  }
  return rows;
}
async function scan(ctx:Access,j:Job){
  // Workersの1リクエストに全履歴を詰め込まず、画面からページ単位で継続する。
  for(let n=0;n<5;n++){
    if(j.phase==="members"){await members(ctx,j);continue}
    const rows=await messages(ctx,j,j.before);
    if(!j.before&&rows.length) j.latest=rows[0].id;
    j.messages+=rows.length;
    if(rows.length<100){
      j.phase="review";
      j.total=Object.keys(j.people).length;
      break;
    }
    j.before=rows[rows.length-1].id;
  }
}
// 確認後に投稿した人を外す。短時間に履歴が大量に増えた場合は再確認に戻す。
async function recheckPosts(ctx:Access,j:Job){
  const last=j.latest;
  let cursor="";
  for(let page=0;page<5;page++){
    const rows=await messages(ctx,j,cursor);
    if(page===0&&last!=="0"&&!rows.length) throw incomplete();
    if(page===0&&rows.length) j.latest=rows[0].id;
    if(rows.length<100||BigInt(rows[rows.length-1].id)<=BigInt(last)) return;
    cursor=rows[rows.length-1].id;
  }
  throw stale();
}
export const ROLE_INTERVAL_MS=1200;
const waitForMember=()=>new Promise<void>(resolve=>setTimeout(resolve,ROLE_INTERVAL_MS));

async function grant(ctx:Access,j:Job){
  j.phase="granting";
  const before=Object.keys(j.people).length;
  // 6人ごとの境界でも間隔を空け、待機中の投稿を再確認に含める。
  await waitForMember();
  await recheckPosts(ctx,j);
  const ids=Object.keys(j.people);
  j.skipped+=before-ids.length;
  const failures:string[]=[];
  let stop="";
  for(const id of ids.slice(0,6)){
    try{
      // 除外ロールや付与済みの判定には待機後の情報を使う。
      if(id!==ids[0]) await waitForMember();
      const path=`/guilds/${ctx.guild.id}/members/${id}`;
      const res=await ctx.discord(path,ctx.bot);
      if(res.status===404) j.skipped++;
      else if(!res.ok) throw new Problem(502,"メンバーを再確認できませんでした。");
      else{
        const m=await res.json<Member>();
        if(m?.user?.id!==id) throw incomplete();
        if(filter(m,j.config)) j.skipped++;
        else{
          const put=await ctx.discord(path+"/roles/"+j.config.role,ctx.bot,undefined,"PUT",ROLE_INTERVAL_MS);
          if(put.status===204) j.granted++;
          else if(put.status===404 && (await put.json<{code?:number}>().catch(()=>null))?.code===10007) j.skipped++;
          else throw new Problem(502,`ロールを付与できませんでした（Discord HTTP ${put.status}）。権限とロールの順位を確認してください。`);
        }
      }
      delete j.people[id];
    }catch(e){
      j.failed++;
      failures.push(j.people[id]+" ("+id+")");
      delete j.people[id];
      stop=e instanceof Problem?e.message:"通信に失敗しました。対象者の状態を確認してください。";
      break;
    }
  }
  if(stop||!Object.keys(j.people).length) j.phase="done";
  return {failures,stop};
}

export async function unpostedStep(db:D1Database,ctx:Access,options:Options,csrf:string,action:string,form:URLSearchParams){
  const guild=ctx.guild.id;
  const session=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(csrf)))).join("-");
  let job:Job;
  if(action==="preview"){
    job=start(form,options);
    await db.prepare("DELETE FROM unposted_runs WHERE guild=? AND session=?").bind(guild,session).run();
  }else{
    // 単回使用のチケット。ブラウザからメンバーIDや付与するロールを受け取らない。
    const row=await db.prepare(`DELETE FROM unposted_runs WHERE ticket=? AND guild=? AND session=? AND expires>?
      RETURNING state`).bind(form.get("ticket")||"",guild,session,Date.now()).first<{state:string}>();
    if(!row) throw stale();
    job=JSON.parse(row.state);
    if(selection(job.config,options)!==job.selection) throw stale();
  }
  let outcome;
  if(action==="preview"||action==="scan"){
    if(job.phase!=="history"&&job.phase!=="members") throw stale();
    await scan(ctx,job);
    if((job.phase as Phase)==="review"){
      await db.prepare("INSERT OR REPLACE INTO unposted_settings(guild,config) VALUES(?,?)")
        .bind(guild,JSON.stringify(job.config)).run();
    }
  }else{
    if(action!=="apply"||form.get("confirm")!=="yes"||!["review","granting"].includes(job.phase)||!job.total) throw stale();
    outcome=await grant(ctx,job);
  }
  let ticket="";
  if(job.phase!=="done"&&!(job.phase==="review"&&!job.total)){
    ticket=crypto.randomUUID();
    const state=JSON.stringify(job);
    if(new TextEncoder().encode(state).length>1800000) throw new Problem(413,"対象者が多すぎます。除外ロールを追加してください。");
    await db.prepare("INSERT OR REPLACE INTO unposted_runs(ticket,guild,session,expires,state) VALUES(?,?,?,?,?)")
      .bind(ticket,guild,session,Date.now()+600000,state).run();
  }
  const {phase,total,members,messages,excluded,already,granted,skipped,failed}=job;
  return {phase,ticket,total,members,messages,excluded,already,granted,skipped,failed,...outcome,
    people:phase==="review"?Object.entries(job.people):undefined};
}
