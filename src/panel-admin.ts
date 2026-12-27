import { Problem, type discordClient } from "./discord.ts";
import { panelMessage } from "./panel.ts";

type Client=ReturnType<typeof discordClient>;
type Channel={id:string;name:string;type:number;guild_id?:string;position:number};
type Panel={channel_id:string;message_id:string|null;panel_key:string;busy_until:number};
export type PanelState={channels:Channel[];panel:Panel|null};

// 既存のD1にも追加できるよう、初めて管理画面を開いた時に作成する。
export const panelSchema=`CREATE TABLE IF NOT EXISTS registration_panels (
  guild_id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  message_id TEXT,
  panel_key TEXT NOT NULL,
  busy_until INTEGER NOT NULL DEFAULT 0
)`;

const conflict=()=>new Problem(409,"パネルを操作中か、設置状況が変わりました。パネル管理を開き直してください。");
const denied=()=>new Problem(403,"Botがチャンネルにアクセスできません。Botの参加状況と「チャンネルを見る」「メッセージを送信」の権限を確認してください。");

export async function loadPanel(db:D1Database,guild:string,discord:Client,bot:string):Promise<PanelState>{
  const res=await discord(`/guilds/${guild}/channels`,bot);
  if(res.status===403||res.status===404) throw denied();
  if(!res.ok) throw new Problem(502,"チャンネル一覧を取得できませんでした。");
  const channels=(await res.json<Channel[]>()).filter(c=>
    [0,5].includes(c.type) && /^\d{1,20}$/.test(c.id) && (!c.guild_id||c.guild_id===guild))
    .sort((a,b)=>a.position-b.position);
  await db.prepare(panelSchema).run();
  const panel=await db.prepare("SELECT * FROM registration_panels WHERE guild_id=?").bind(guild).first<Panel>();
  return {channels,panel};
}

export async function changePanel(db:D1Database,guild:string,discord:Client,bot:string,
  {channels,panel}:PanelState,action:string,form:URLSearchParams){
  const create=action==="panel/create", remove=action==="panel/delete";
  const now=Date.now(), until=now+60000;
  const channel=create?form.get("channel"):panel?.channel_id;
  if(!channel || (create&&!channels.some(c=>c.id===channel)))
    throw new Problem(400,"このサーバーのテキストチャンネルを選んでください。");
  if(panel && panel.busy_until>now) throw conflict();
  if(create){
    if(panel?.message_id || (panel && panel.channel_id!==channel)) throw conflict();
  }else{
    if(!panel?.message_id || form.get("key")!==panel.panel_key) throw conflict();
    if(remove&&form.get("confirm")!=="yes") throw new Problem(400,"パネルの削除を確認してください。");
  }
  // 1サーバー1行。並行リクエストはDiscordに送る前に排他し、障害時のロックは自動失効。
  const key=panel?.panel_key??crypto.randomUUID().replaceAll("-","").slice(0,24);
  const claim=panel
    ? await db.prepare(`UPDATE registration_panels SET busy_until=? WHERE guild_id=? AND panel_key=?
        AND message_id IS ? AND busy_until<=?`).bind(until,guild,key,panel.message_id,now).run()
    : await db.prepare(`INSERT OR IGNORE INTO registration_panels(guild_id,channel_id,panel_key,busy_until)
        VALUES(?,?,?,?)`).bind(guild,channel,key,until).run();
  if(!claim.meta.changes) throw conflict();
  const where=" WHERE guild_id=? AND panel_key=? AND busy_until=?";
  const clear=()=>db.prepare("DELETE FROM registration_panels"+where).bind(guild,key,until).run();
  try{
    const path=`/channels/${channel}/messages`+(create?"":"/"+panel!.message_id);
    const body=remove?undefined:JSON.stringify({...panelMessage(key),...(create?{nonce:key,enforce_nonce:true}:{})});
    const res=await discord(path,bot,body,create?"POST":remove?"DELETE":"PATCH");
    if(!res.ok){
      const error=await res.json<{code?:number}>().catch(()=>null);
      if(!create && res.status===404 && (error?.code===10008||error?.code===10003)){
        await clear();
        return "missing";
      }
      if(create && res.status>=400 && res.status<500) await clear();
      if(res.status===403) throw denied();
      throw new Problem(502,`Discordでパネルを操作できませんでした（HTTP ${res.status}）。管理画面を開き直してください。`);
    }
    if(remove){
      await clear();
      return "deleted";
    }
    const msg=await res.json<{id:string;channel_id:string}>();
    if(!/^\d{1,20}$/.test(msg.id)||msg.channel_id!==channel||(!create&&panel!.message_id!==msg.id))
      throw new Problem(502,"Discordの返信を確認できませんでした。");
    const saved=await db.prepare("UPDATE registration_panels SET message_id=?,busy_until=0"+where)
      .bind(msg.id,guild,key,until).run();
    if(!saved.meta.changes) throw conflict();
    return create?"created":"updated";
  }catch(e){
    // 応答が届かなかった設置は、次の試行にも同じDiscord nonceを使用。
    if(create&&e instanceof Problem&&e.status===429) await clear();
    else await db.prepare("UPDATE registration_panels SET busy_until=0"+where).bind(guild,key,until).run();
    if(e instanceof Problem) throw e;
    throw new Problem(503,"パネルの処理結果を確認できませんでした。Discordの設置先を確認して、パネル管理を開き直してください。");
  }
}
