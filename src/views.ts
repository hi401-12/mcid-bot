import type { PanelState } from "./panel-admin.ts";
import { panelButtons } from "./panel.ts";
import { unpostedScript } from "./unposted-script.ts";
import { styles } from "./styles.ts";

export type Guild={id:string;name:string;icon:string|null;owner:boolean;permissions:string};
export type Item={mc_name:string;discord_id:string;edition:string;revision:string;verified:number};
export const esc=(s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
export const csrfField=(s:string)=>`<input type="hidden" name="csrf" value="${esc(s)}">`;
const logo=`<svg viewBox="0 0 40 42" width="36" height="38" aria-hidden="true"><path fill="#0b6659" d="M1 11L20 1l19 10v20L20 41 1 31z"/><path fill="#64dc99" d="M1 11L20 1l19 10-19 10z"/><path fill="#18967d" d="M1 11l19 10v20L1 31z"/><path fill="#eefefa" d="M6 19l4 2v5l-4-2zm7 4l4 2v5l-4-2zM23 25l11-6v5l-11 6z"/></svg>`;
const arrow=`<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>`;
const discord=`<svg width="23" height="20" aria-hidden="true" viewBox="0 0 24 20"><path fill="white" d="M5 2 9 1l1 2h4l1-2 4 1q4 6 4 13l-5 3-2-2 2-1q-6 2-12 0l2 1-2 2-5-3Q1 8 5 2"/><g fill="#5561de"><ellipse cx="8" cy="10" rx="1.8" ry="2.2"/><ellipse cx="16" cy="10" rx="1.8" ry="2.2"/></g></svg>`;

// 小さなブロックを積んで描く浮島。外部画像やトラッキングは使わない。
function landscape(){
  const cube=(x:number,y:number,w:number,h:number,top:string,left:string,right:string)=>
    `<g transform="translate(${x} ${y})"><path fill="${left}" d="M-${w} 0L0 ${w/2}v${h}l-${w} -${w/2}Z"/>
    <path fill="${right}" d="M${w} 0L0 ${w/2}v${h}l${w} -${w/2}Z"/>
    <path fill="${top}" d="M0 -${w/2}L${w} 0 0 ${w/2} -${w} 0Z"/></g>`;
  const trunk=(x:number,y:number)=>cube(x,y,11,47,"#c58554","#975733","#5c3b30");
  const leaves=(x:number,y:number,w:number,h:number)=>cube(x,y,w,h,"#8be779","#30ad70","#147864");
  const tree=(x:number,y:number,scale:number)=>`<g transform="translate(${x} ${y}) scale(${scale})">${trunk(0,-48)}${leaves(0,-76,43,43)}${leaves(0,-100,30,25)}${leaves(0,-117,17,18)}</g>`;
  let island="";
  for(let i=0;i<5;i++)for(let j=0;j<5;j++){
    const x=240+(i-j)*32, y=142+(i+j)*16;
    const water=i===3 && j>=2;
    island+=cube(x,y+14,32,36+(i*13+j*11)%33,"#ba8251","#ac6b42","#774831");
    island+=water?cube(x,y+3,32,j===4?117:14,"#7ce6ff","#31b7db","#1d94c7"):
      cube(x,y,32,16,(i+j)%2?"#a0e570":"#8ed65a","#60b13d","#358647");
  }
  const cloud=(x:number,y:number,s:number)=>`<path transform="translate(${x} ${y}) scale(${s})" fill="#fff" opacity=".88" d="M0 0h26v-15h30v-15h35v15h19V0h30v18H0z"/>`;
  return `<svg class="art" viewBox="0 0 480 435" aria-hidden="true">
    <circle cx="335" cy="102" r="51" fill="#fff1af"/>${cloud(35,120,.75)}${cloud(334,151,.89)}${cloud(130,60,.45)}
    <ellipse cx="249" cy="389" rx="109" ry="14" fill="#055b60" opacity=".09"/>
    ${island}${tree(245,150,.82)}${tree(176,179,1)}${tree(308,185,.65)}
    ${cube(204,212,14,20,"#fff2ca","#d9b581","#ad8452")}${cube(218,180,13,13,"#fffbef","#fff3cd","#dbcbbe")}
    ${cube(268,195,9,8,"#fff7d5","#ffda65","#df9c38")}${cube(165,231,8,9,"#ffb096","#fb7565","#e5524a")}
    ${cube(184,242,6,6,"#fff7d5","#ffda65","#df9c38")}${leaves(115,304,16,14)}${leaves(392,252,22,18)}
    <path fill="#fff" d="M108 178h5v7h7v5h-7v7h-5v-7h-7v-5h7zM375 298h4v6h6v4h-6v6h-4v-6h-6v-4h6z"/></svg>`;
}
export function page(content:string,nonce:string,csrf?:string){
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>MCID Bot ｜ サーバー管理</title><style nonce="${nonce}">${styles}</style></head>
  <body><header><nav><a href="/" class="brand">${logo}MCID Bot</a>${csrf?`<form action="/logout" method="post">${csrfField(csrf)}<button class="muted">ログアウト</button></form>`:'<span class="tag">Java &nbsp; / &nbsp; Bedrock</span>'}</nav></header>
  <main>${content}</main><footer><span>MCID Bot</span><span>データ提供: <a href="https://mcprofiles.me" rel="noreferrer">mcprofiles.me</a></span></footer>
  <script nonce="${nonce}">
  ${content.includes('id="unposted"')?unpostedScript:""}
  const search=document.querySelector('#filter');
  if(search)search.addEventListener('input',()=>{
    let n=0;for(const a of document.querySelectorAll('.guild')){a.hidden=!a.textContent.toLowerCase().includes(search.value.toLowerCase().trim());if(!a.hidden)n++}
    document.querySelector('#empty').hidden=n>0;
  });
  const dialog=document.querySelector('dialog');
  for(const btn of document.querySelectorAll('[data-ask]'))btn.onclick=()=>{
    dialog.querySelector('strong').textContent=btn.dataset.ask;
    dialog.querySelector('p').textContent='Discord ID '+btn.dataset.user+' のこの版の登録だけを削除します。元に戻すには再登録が必要です。';
    dialog.querySelector('[data-confirm]').onclick=()=>btn.form.requestSubmit();
    dialog.showModal();
  };
  for(const f of document.forms)if(f.method==='post'&&f.id!=='unposted')f.addEventListener('submit',()=>{
    for(const b of f.querySelectorAll('button'))b.disabled=true;
    if(f.id==='sync')f.querySelector('button').textContent='同期中…';
    if(dialog?.open)dialog.querySelector('[data-confirm]').disabled=true;
  });
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
  </script></body></html>`;
}

export function login(problem=""){
  return `<section class="hero"><div class="intro"><div class="eyebrow">SERVER DASHBOARD</div>
    <h1>サーバーごとに、<br>MCIDを管理。</h1>
    <p>Discordでログインして、サーバーを選択。<br>登録の検索・解除や、コマンドの更新ができます。</p>
    ${problem?`<p class="notice">${esc(problem)}</p>`:`<a href="/auth/login" class="btn login">${discord}Discordでログイン ${arrow}</a>`}
    <small>サーバーの管理権限がある方が利用できます。</small></div>
    <div class="scene">${landscape()}</div></section>`;
}
export function errorBox(message:string){
  return `<section class="panel"><h1>操作を完了できませんでした</h1><p>${esc(message)}</p><a href="/" class="btn">トップに戻る</a></section>`;
}
function icon(g:Guild){
  return g.icon && /^[a-zA-Z0-9_]+$/.test(g.icon)
    ? `<img alt="" class="icon" src="https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=96">`
    : `<span class="icon">${esc(Array.from(g.name)[0]||"#")}</span>`;
}
export function guildList(list:Guild[]){
  return `<section><div class="eyebrow">SERVERS</div><h1>サーバーを選択</h1><p>管理権限のあるサーバーが表示されます。</p>
    ${list.length?'<input id="filter" type="search" aria-label="サーバー名で検索" placeholder="サーバー名で検索">':""}
    <div class="grid">${list.map(g=>`<a class="guild" href="/servers/${g.id}">${icon(g)}<div><strong>${esc(g.name)}</strong><small>${g.owner?"オーナー":"サーバー管理"}</small></div>${arrow}</a>`).join("")}</div>
    <p id="empty" ${list.length?"hidden":""}>${list.length?"一致するサーバーがありません。":"管理できるサーバーがありません。Discordのアカウントと権限を確認してください。"}</p></section>`;
}
const heading=(g:Guild)=>`<a class="back" href="/">← サーバーを切り替える</a><div class="title">${icon(g)}<h1>${esc(g.name)}</h1></div>`;
export function invite(g:Guild,app:string){
  const link="https://discord.com/oauth2/authorize?"+new URLSearchParams({client_id:app,scope:"bot applications.commands",guild_id:g.id,disable_guild_select:"true",permissions:"3072",integration_type:"0"});
  return `${heading(g)}<section class="panel"><h2>Botをサーバーに追加</h2><p>このサーバーのコマンドを取得できません。Botを招待するか、インストール設定を確認してください。</p><a class="btn" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Discordで招待する ↗</a> <a class="back" href="/servers/${g.id}">再確認</a></section>`;
}
export function manager(g:Guild,csrf:string,count:number,total:number,stats:Record<string,number>,rows:Item[],q:string,edition:string,offset:number,done:string|null){
  const base="/servers/"+g.id;
  const pager=(step:number)=>base+"?"+new URLSearchParams({q,edition,page:String(offset/20+1+step)});
  const metric=(label:string,n:number,unit:string)=>`<div><small>${label}</small><b>${n}</b> ${unit}</div>`;
  return `${heading(g)}
    ${done==="sync"&&count===total?`<p class="notice" role="status">${total}件のコマンドを同期しました。</p>`:done==="remove"?'<p class="notice" role="status">登録を1件解除しました。</p>':""}
    <section class="metrics">${metric("登録メンバー",stats.members,"人")}${metric("Java版",stats.java,"件")}${metric("統合版",stats.total-stats.java,"件")}${metric("未確認の統合版",stats.unknown,"件")}</section>
    <section class="sync"><div><strong>スラッシュコマンド　${count} / ${total}</strong><small>このサーバーの${total}コマンドを登録・更新します。</small></div>
    <form method="post" id="sync" action="${base}/sync">${csrfField(csrf)}<button class="btn">${count>0?"コマンドを更新":"コマンドを登録"}</button></form></section>
    <section class="sync"><div><strong>MCID登録パネル</strong><small>チャンネルに登録・確認用のボタンを設置できます。</small></div>
    <a class="btn" href="${base}/panel">パネルを管理 ${arrow}</a></section>
    <section class="sync"><div><strong>未投稿者へのロール付与</strong><small>投稿履歴と除外ロールを確認し、対象者に手動で付与します。</small></div>
    <a class="btn" href="${base}/unposted">対象者を確認 ${arrow}</a></section>
    <section class="panel records"><h2>MCID一覧</h2>
    <form class="filters" method="get" action="${base}"><input type="search" name="q" maxlength="64" placeholder="MCID または Discord ID" aria-label="登録を検索" value="${esc(q)}">
    <select name="edition" aria-label="版を絞り込む"><option value="">すべての版</option>${["JE","BE"].map(e=>`<option ${e===edition?"selected":""}>${e}</option>`).join("")}</select>
    <button class="btn">検索</button>${q||edition?`<a href="${base}">クリア</a>`:""}</form>
    <div class="row labels"><span>MCID</span><span>版</span><span>Discord ID</span><span>確認状況</span><span>操作</span></div>
    ${rows.slice(0,20).map(r=>`<div class="row"><strong>${esc(r.mc_name)}</strong><span class="pill ${r.edition}">${r.edition}</span><span class="id">${esc(r.discord_id)}</span><span class="${r.verified?"good":"warn"}">${r.verified?"確認済み":"未確認"}</span>
      <form method="post" action="${base}/remove">${csrfField(csrf)}<input type="hidden" name="edition" value="${r.edition}"><input type="hidden" name="revision" value="${esc(r.revision)}"><input type="hidden" name="user" value="${esc(r.discord_id)}">
      <button type="button" class="remove" data-ask="${esc(r.mc_name)}（${r.edition}）" data-user="${esc(r.discord_id)}">解除</button></form></div>`).join("")||
    `<p class="empty">${q||edition||offset?"該当する登録はありません。":"まだ登録がありません。Discordで /register を使うと、ここに表示されます。"}</p>`}
    <div class="pager">${offset>0?`<a href="${esc(pager(-1))}">前へ</a>`:""}<span>${offset/20+1} ページ</span>${rows.length>20?`<a href="${esc(pager(1))}">次へ</a>`:""}</div>
    <small>確認済みはAPIでの存在確認を示します。アカウントの所有者までは確認していません。</small></section>
    <dialog><h2>登録を解除しますか？</h2><strong></strong><p></p><form method="dialog"><button>キャンセル</button> <button type="button" class="danger" data-confirm>解除する</button></form></dialog>`;
}

export function panelView(g:Guild,csrf:string,{panel,channels}:PanelState,done:string|null){
  const base="/servers/"+g.id, path=base+"/panel";
  const channel=channels.find(c=>c.id===panel?.channel_id);
  const message=done==="created"?"登録パネルを設置しました。":done==="updated"?"同じメッセージを更新しました。":
    done==="deleted"?"パネルを削除しました。メンバーの登録は残っています。":
    done==="missing"?"Discordでパネルが削除されていたため、設置情報を解除しました。":"";
  const hidden=csrfField(csrf)+(panel?`<input type="hidden" name="key" value="${esc(panel.panel_key)}">`:"");
  const choices=channels.filter(c=>!panel||c.id===panel.channel_id);
  const preview=panelButtons.map(row=>`<div>${row.map(([,label,style])=>`<span class="s${style}">${label}</span>`).join("")}</div>`).join("");
  return `<a class="back" href="${base}">← ${esc(g.name)} に戻る</a>
    <div class="title"><h1>MCID登録パネル</h1><span class="pill ${panel?.message_id?"JE":"BE"}">${panel?.message_id?"設置済み":"未設置"}</span></div>
    ${message?`<p class="notice" role="status">${message}</p>`:""}
    <section class="panel setup"><div><h2>${panel?.message_id?"設置先":"チャンネルを選択"}</h2>
    ${panel?.message_id?`
      <a class="channel" href="https://discord.com/channels/${g.id}/${panel.channel_id}/${panel.message_id}" target="_blank" rel="noreferrer"># ${esc(channel?.name??"設置先を確認")} ↗</a>
      <p>更新すると、設置済みのメッセージに最新の内容を反映します。</p>
      <form method="post" action="${path}/update">${hidden}<button class="btn">パネルを更新</button></form>
      <details><summary>パネルの削除・移動</summary>
      <p>別の場所に移すには、削除してから設置し直してください。登録済みのMCIDは残ります。</p>
      <form method="post" action="${path}/delete">${hidden}
      <label><input type="checkbox" required name="confirm" value="yes"> パネルのメッセージを削除する</label>
      <button class="danger">パネルを削除</button></form></details>`:`
      <p>登録パネルはサーバーに1枚設置できます。Botにチャンネルの閲覧とメッセージ送信を許可してください。</p>
      ${panel?"<p>前回の設置結果を確認できませんでした。同じチャンネルで再試行してください。</p>":""}
      ${choices.length?`<form method="post" action="${path}/create">${hidden}
        <label>設置先<select required name="channel"><option value="">チャンネルを選択</option>
        ${choices.map(c=>`<option value="${c.id}"># ${esc(c.name)}${channels.some(x=>x.id!==c.id&&x.name===c.name)?" ("+c.id+")":""}</option>`).join("")}</select></label>
        <button class="btn">パネルを設置</button></form>`:"<p>設置できるテキストチャンネルがありません。</p>"}`}
    </div><div class="mock"><small>Discordでの表示イメージ</small>
      <h2>Minecraft ID 登録</h2><p>遊んでいる版のボタンを押して、自分のMCIDを入力してください。</p>
      ${preview}<small>ボタンの返信は本人だけに表示されます。登録したMCIDはサーバー内で検索できます。</small>
    </div></section>`;
}
