import { validName, type Interaction } from "./model.ts";

export const panelButtons = [
  [["JE","Java版を登録",3],["BE","統合版を登録",1]],
  [["show","自分の登録を確認",2],["edit","変更",2],["remove","解除",4]]
] as const;

export function panelMessage(key:string) {
  return {
    content:[
      "## Minecraft ID 登録",
      "遊んでいる版のボタンを押して、自分のMCIDを入力してください。",
      "Java版（JE）と統合版（BE）を1つずつ登録できます。",
      "",
      "ボタンの返信は自分だけに見えます。登録した名前はこのサーバーのメンバーが検索できます。",
      "-# 使い方は /help ｜ データ提供: mcprofiles.me"
    ].join("\n"),
    allowed_mentions:{parse:[]},
    components:panelButtons.map(row=>({type:1,components:row.map(([action,label,style])=>({
      type:2,style,label,custom_id:`mcid:${key}:${action}`
    }))}))
  };
}

function modal(id:string, action:string) {
  const remove=action==="remove", edit=action==="edit";
  const fields=[];
  if(edit||remove) {
    const options=[{label:"Java版（JE）",value:"JE"},{label:"統合版（BE）",value:"BE"}];
    if(remove) options.push({label:"両方の登録を解除",value:"both"});
    fields.push({type:18,label:remove?"解除する版":"変更する版",
      ...(remove?{description:"送信すると選択した登録が解除されます。取り消す場合は画面を閉じてください。"}:{}),
      component:{type:3,custom_id:"edition",placeholder:"版を選んでください",required:true,min_values:1,max_values:1,options}});
  }
  if(!remove) fields.push({type:18,label:edit?"新しいMCID":action==="JE"?"Java版のユーザー名":"統合版のゲーマータグ",
    component:{type:4,custom_id:"mcid",style:1,min_length:1,max_length:64,required:true,
      placeholder:action==="BE"?"例：Mikan Sky":edit?"選んだ版の新しい名前":"例：Mikan_01"}});
  const title=remove?"自分の登録を解除":edit?"自分のMCIDを変更":action==="JE"?"Java版の登録":"統合版の登録";
  return Response.json({type:9,data:{title,custom_id:id,components:fields}});
}

const reject=()=>Response.json({type:4,data:{flags:64,content:"入力内容を確認して、登録パネルからやり直してください。"}});

// 署名検証済みのボタン・フォームだけを、本人を対象にした既存コマンドに変換する。
export function panelAction(i:Interaction): Response | {key:string; command:Interaction} {
  const id=i.data?.custom_id??"";
  const match=/^mcid:([a-f0-9]{24}):(JE|BE|edit|show|remove)$/.exec(id);
  if(!match || !i.channel_id) return reject();
  const [,key,action]=match;
  const command=(name:string,values:Record<string,string>)=>({key,command:{...i,data:{
    name,options:Object.entries(values).map(([name,value])=>({name,value}))
  }}});
  if(i.type===3){
    if(i.data?.component_type!==2) return reject();
    if(action==="show") return command("mcid",{user:i.member!.user!.id});
    return modal(id,action);
  }
  const fields=i.data?.components;
  if(i.type!==5 || action==="show" || !Array.isArray(fields) || fields.length!==(action==="edit"?2:1)) return reject();
  const input=fields.find(f=>f?.type===18&&f.component?.type===4&&f.component.custom_id==="mcid")?.component;
  const choices=fields.find(f=>f?.type===18&&f.component?.type===3&&f.component.custom_id==="edition")?.component?.values;
  const selected=Array.isArray(choices)&&choices.length===1?choices[0]:undefined;
  if(action==="remove" && selected==="both") return command("unregister",{});
  const edition=action==="edit"||action==="remove"?selected:action;
  if(edition!=="JE"&&edition!=="BE") return reject();
  if(action==="remove") return command("unregister",{edition});
  if(!validName(input?.value)) return reject();
  return command(action==="edit"?"edit":"register",{edition,mcid:input.value});
}

export async function panelActive(db:D1Database,i:Interaction,key:string) {
  const row=await db.prepare(`SELECT message_id FROM registration_panels
    WHERE guild_id=? AND channel_id=? AND panel_key=? AND message_id IS NOT NULL`)
    .bind(i.guild_id,i.channel_id,key).first<{message_id:string}>();
  return !!row && (i.message?.id ? i.message.id===row.message_id : i.type===5);
}
