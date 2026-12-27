import { panelAction, panelActive } from "./panel.ts";
import { helpResponse } from "./help.ts";
import { execute } from "./commands.ts";
import type { Interaction } from "./model.ts";

import { dashboard, type Bindings } from "./dashboard.ts";
const hexBytes = (s: string) => Uint8Array.from(s.match(/../g)!, v => parseInt(v, 16));

async function verify(request: Request, key: string, body: ArrayBuffer) {
  const ts = request.headers.get("X-Signature-Timestamp") ?? "";
  const sig = request.headers.get("X-Signature-Ed25519") ?? "";
  if (!/^\d{10}$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 300 ||
      !/^[a-f0-9]{128}$/i.test(sig) || !/^[a-f0-9]{64}$/i.test(key)) return false;
  try {
    const publicKey = await crypto.subtle.importKey("raw", hexBytes(key), "Ed25519", false, ["verify"]);
    const bytes = new Uint8Array(ts.length + body.byteLength);
    bytes.set(new TextEncoder().encode(ts));
    bytes.set(new Uint8Array(body), ts.length);
    return await crypto.subtle.verify("Ed25519", publicKey, hexBytes(sig), bytes);
  } catch { return false; }
}

async function reply(i: Interaction, content: string) {
  const url = `https://discord.com/api/v10/webhooks/${i.application_id}/${encodeURIComponent(i.token)}/messages/@original`;
  const body = JSON.stringify({ content: content + "\n-# データ提供: mcprofiles.me", allowed_mentions: { parse: [] } });
  // 初回ACKの反映待ちや一時的なDiscord障害にも同じメッセージだけを再編集する。
  for (let attempt = 0; attempt < 3; attempt++) {
    let delay = 350 * (attempt + 1);
    try {
      const response = await fetch(url, { method: "PATCH", body, redirect: "manual",
        headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(3500) });
      await response.body?.cancel();
      if (response.ok) return;
      if (response.status === 429) {
        delay = Math.ceil(Number(response.headers.get("Retry-After") ?? "1") * 1000);
        if (!Number.isFinite(delay) || delay > 2500) break;
      } else if (response.status !== 404 && response.status < 500) break;
    } catch { /* トークンを含むURLや例外はログに残さない */ }
    if (attempt < 2) await new Promise(resolve => setTimeout(resolve, delay));
  }
  console.error("Discordへの応答を送信できませんでした。");
}

async function finish(db: D1Database, i: Interaction, panelKey?:string) {
  let message: string;
  try {
    const now = Date.now();
    const [, claim] = await db.batch([
      db.prepare("DELETE FROM interactions WHERE seen < ?").bind(now - 610000),
      db.prepare("INSERT OR IGNORE INTO interactions(id,seen) VALUES (?,?)").bind(i.id, now)
    ]);
    if (!claim.meta.changes) return;
    message = panelKey && !await panelActive(db,i,panelKey)
      ? "このパネルは利用できません。最新の登録パネルを開いてください。"
      : await execute(db, i);
  } catch {
    console.error("コマンドの処理に失敗しました。D1の設定と移行状況を確認してください。");
    message = "処理に失敗しました。しばらくしてからもう一度試してください。";
  }
  await reply(i, message);
}

export default {
  async fetch(request: Request, env: Bindings, ctx: ExecutionContext) {
    if (new URL(request.url).pathname !== "/interactions") return dashboard(request, env);
    if (request.method !== "POST") return new Response("POST only", { status: 405 });
    const body = await request.arrayBuffer();
    if (!await verify(request, env.DISCORD_PUBLIC_KEY, body)) return new Response("Unauthorized", { status: 401 });
    let i: Interaction;
    try { i = JSON.parse(new TextDecoder().decode(body)); }
    catch { return new Response("Bad Request", { status: 400 }); }
    if (i?.type === 1) return Response.json({ type: 1 });
    if (![2,3,5].includes(i?.type) || !i.token || !i.id || !/^\d+$/.test(i.application_id))
      return new Response("Bad Request", { status: 400 });
    if (!i.guild_id || !i.member?.user?.id)
      return Response.json({ type: 4, data: { flags: 64, content: "サーバー内で実行してください。" } });
    if(i.type!==2){
      const result=panelAction(i);
      if(result instanceof Response) return result;
      ctx.waitUntil(finish(env.DB,result.command,result.key));
      return Response.json({type:5,data:{flags:64}});
    }
    if(!i.data?.name) return new Response("Bad Request",{status:400});
    if (i.data.name === "help") return helpResponse(i.member.permissions);
    const isPublic = ["mcid", "whois"].includes(i.data.name);
    ctx.waitUntil(finish(env.DB, i));
    return Response.json({ type: 5, data: isPublic ? {} : { flags: 64 } });
  }
} satisfies ExportedHandler<Bindings>;
