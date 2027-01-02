import { esc,csrfField,type Guild } from "./views.ts";
import type { Options } from "./role-permissions.ts";
import type { Config } from "./unposted.ts";

type Choice={id:string;name:string};
function name(item:Choice,list:Choice[]){
  return esc(item.name)+(list.some(c=>c.id!==item.id&&c.name===item.name)?" ("+item.id+")":"");
}
export function unpostedView(g:Guild,csrf:string,{channels,roles,assignable}:Options,saved:Config|null){
  const base="/servers/"+g.id;
  const choices=(list:Choice[],selected?:string,prefix="")=>list.map(c=>
    `<option value="${c.id}" ${c.id===selected?"selected":""}>${prefix}${name(c,list)}</option>`).join("");
  const missing=saved?.ignore.some(id=>!roles.some(r=>r.id===id));
  return `<a class="back" href="${base}">← ${esc(g.name)} に戻る</a>
    <div class="title"><h1>未投稿者へのロール付与</h1><span class="pill JE">手動</span></div>
    <p>チャンネルの全履歴から投稿が見つからない人を調べ、対象者を確認してからロールを付けます。</p>
    <div class="setup roles">
    <form class="panel" method="post" id="unposted" action="${base}/unposted/preview">
    ${csrfField(csrf)}
    <fieldset><legend>1　条件を選択</legend>
    <label>投稿を確認するチャンネル<select required name="channel">
      <option value="">チャンネルを選択</option>${choices(channels,saved?.channel,"# ")}</select></label>
    ${channels.length?"":'<p class="warn">本人とBotの両方が履歴を読めるテキストチャンネルがありません。</p>'}
    <label>付与するロール<select required name="role">
      <option value="">ロールを選択</option>${choices(assignable,saved?.role,"@")}</select></label>
    ${assignable.length?"":'<p class="warn">付与可能なロールがありません。Botと自分のロール順位を確認してください。</p>'}
    <strong>除外するロール</strong><small>任意・複数選択可。どれか1つでも持つ人は対象外です。</small>
    ${missing?'<p class="warn">前回選んだ除外ロールが見つかりません。条件を確認してください。</p>':""}
    <div class="ignore-list">${roles.map(r=>`<label><input type="checkbox" name="ignore" value="${r.id}" ${saved?.ignore.includes(r.id)?"checked":""}>@${name(r,roles)}</label>`).join("")}</div>
    <button class="btn" ${!channels.length||!assignable.length?"disabled":""}>対象者を確認</button>
    <small>確認が完了すると条件をこのサーバー用に保存します。この段階では付与されません。</small>
    </fieldset></form>
    <section class="panel" id="review"><h2>2　対象者を確認して付与</h2>
    <p id="progress" role="status">条件を選び「対象者を確認」を押すと、ここに人数と名前が表示されます。</p>
    <div id="result" hidden><strong id="summary"></strong><small id="counts"></small>
    <ul id="people"></ul><p class="warn" id="empty-history" hidden>投稿履歴が0件です。チャンネルの選択を確認してください。</p>
    <button type="button" id="grant" class="btn" hidden>ロールを付与</button></div>
    <small>確認結果の有効期限は10分です。Bot・参加審査中の人・付与済みの人は除きます。確認後に投稿した人や、除外ロールが追加された人も実行時に再確認します。</small>
    </section></div>
    <p class="role-help">対象は、チャンネル本体に残っている通常の投稿と返信です。画像のみの投稿も含みます。削除済みの投稿、スレッド内の発言、リアクションは数えません。後から投稿してもロールは自動で外れません。</p>`;
}
