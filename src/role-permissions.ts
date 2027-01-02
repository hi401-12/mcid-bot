import { Problem, type discordClient } from "./discord.ts";
import type { Guild } from "./views.ts";

export type Client=ReturnType<typeof discordClient>;
export type Role={id:string;name:string;position:number;permissions:string;managed:boolean};
type Overwrite={id:string;type:number;allow:string;deny:string};
type Channel={id:string;guild_id?:string;name:string;type:number;position:number;permission_overwrites:Overwrite[]};
export type Member={user:{id:string;username:string;global_name?:string|null;bot?:boolean};nick?:string|null;roles:string[];pending?:boolean};
export type Access={guild:Guild;bot:string;access:string;discord:Client};
export const snowflake=(v:unknown):v is string=>typeof v==="string"&&/^[1-9]\d{0,19}$/.test(v);
const ADMIN=8n, MANAGE=1n<<28n, HISTORY=(1n<<10n)|(1n<<16n);
const forbidden=()=>new Problem(403,"この操作には「サーバー管理」と「ロールの管理」の権限が必要です。");
const invalid=()=>new Problem(502,"Discordの権限情報を確認できませんでした。");
const bits=(v:string)=>{
  if(typeof v!=="string"||!/^\d+$/.test(v)) throw invalid();
  return BigInt(v);
};

export async function readDiscord<T>(ctx:Access,path:string,reason:string,auth=ctx.bot):Promise<T>{
  const r=await ctx.discord(path,auth);
  if(!r.ok) throw new Problem(r.status===403?403:502,`${reason}（Discord HTTP ${r.status}）`);
  return r.json<T>();
}

function principal(member:Member,roles:Map<string,Role>,guild:string){
  if(!snowflake(member?.user?.id)||!Array.isArray(member.roles)) throw invalid();
  const ids=[guild,...member.roles];
  let base=0n,top=0;
  for(const id of ids){
    const r=roles.get(id);
    if(!r) throw invalid();
    base|=bits(r.permissions);
    top=Math.max(top,r.position);
  }
  return {member,base,top,admin:!!(base&ADMIN)};
}

// Discordでは履歴の権限がない場合でも空配列が返る。空のチャンネルとの混同を防ぐ。
function canRead(c:Channel,p:ReturnType<typeof principal>,guild:string){
  if(p.admin) return true;
  if(!Array.isArray(c.permission_overwrites)) return false;
  let perms=p.base;
  const apply=(test:(o:Overwrite)=>boolean)=>{
    let allow=0n,deny=0n;
    for(const o of c.permission_overwrites){
      if(!snowflake(o.id)||![0,1].includes(o.type)) throw invalid();
      if(test(o)){allow|=bits(o.allow);deny|=bits(o.deny)}
    }
    perms=(perms&~deny)|allow;
  };
  apply(o=>o.type===0&&o.id===guild);
  apply(o=>o.type===0&&p.member.roles.includes(o.id));
  apply(o=>o.type===1&&o.id===p.member.user.id);
  return (perms&HISTORY)===HISTORY;
}

export function mayAssign(g:Guild){
  return g.owner===true || !!(bits(g.permissions)&(ADMIN|MANAGE));
}

export async function loadOptions(ctx:Access){
  const g=ctx.guild;
  if(!mayAssign(g)) throw forbidden();
  const prefix="/guilds/"+g.id;
  const botMembership=async()=>{
    const botUser=await readDiscord<{id:string;bot:boolean}>(ctx,"/users/@me","Botのアカウントを確認できません");
    if(!botUser.bot||!snowflake(botUser.id)) throw invalid();
    const m=await readDiscord<Member>(ctx,prefix+"/members/"+botUser.id,"Botの参加状況を確認してください");
    if(m?.user?.id!==botUser.id) throw invalid();
    return m;
  };
  const [roles,channels,me,actor]=await Promise.all([
    readDiscord<Role[]>(ctx,prefix+"/roles","ロール一覧を取得できません"),
    readDiscord<Channel[]>(ctx,prefix+"/channels","チャンネル一覧を取得できません"),
    botMembership(),
    g.owner?null:readDiscord<Member>(ctx,"/users/@me/guilds/"+g.id+"/member","管理者の情報を読み取れません。再ログインしてください","Bearer "+ctx.access)
  ]);
  if(!Array.isArray(roles)||!Array.isArray(channels)||!roles.every(r=>snowflake(r.id)&&
      Number.isInteger(r.position)&&typeof r.name==="string"&&typeof r.managed==="boolean")||
      !me.user.bot||(!g.owner&&!actor)) throw invalid();
  const byId=new Map(roles.map(r=>[r.id,r]));
  const bot=principal(me,byId,g.id),user=actor?principal(actor,byId,g.id):null;
  if(!bot.admin&&!(bot.base&MANAGE)) throw new Problem(403,"Botに「ロールの管理」権限を付けてください。");
  if(user&&!user.admin&&(!(user.base&MANAGE)||!(user.base&32n))) throw forbidden();
  const available=roles.filter(r=>r.id!==g.id).sort((a,b)=>b.position-a.position);
  const assignable=available.filter(r=>{
    const flags=bits(r.permissions);
    return !r.managed && r.position<bot.top && (!user||r.position<user.top)
      && !(flags&(ADMIN|MANAGE|32n)) && (bot.admin||(flags&~bot.base)===0n)
      && (!user||user.admin||(flags&~user.base)===0n);
  });
  const readable=channels.filter(c=>snowflake(c.id)&&typeof c.name==="string"&&
    (!c.guild_id||c.guild_id===g.id)&&[0,5].includes(c.type)&&canRead(c,bot,g.id)&&(!user||canRead(c,user,g.id)))
    .sort((a,b)=>a.position-b.position);
  return {channels:readable,roles:available,assignable};
}
export type Options=Awaited<ReturnType<typeof loadOptions>>;
