import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

import { definitions } from "../src/definitions.mjs";
export { definitions };

export async function register(env = process.env) {
  const id = env.DISCORD_APPLICATION_ID?.trim();
  const token = env.DISCORD_BOT_TOKEN?.trim();
  const guild = env.DISCORD_GUILD_ID?.trim();
  if (!id || !/^\d+$/.test(id) || !token || (guild && !/^\d+$/.test(guild)))
    throw new Error(".env のApplication ID、Botトークン、サーバーIDを確認してください。");
  const url = `https://discord.com/api/v10/applications/${id}${guild ? "/guilds/" + guild : ""}/commands`;
  // 同名のみ更新する。無関係なコマンドは削除しない。
  for (const command of definitions(!guild)) {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(12000),
        headers: { Authorization: "Bot " + token, "Content-Type": "application/json" },
        body: JSON.stringify(command) });
      if (res.ok) { console.log("/" + command.name + " 登録完了"); break; }
      if (res.status === 429 && attempt < 3) {
        const wait = Number((await res.json()).retry_after);
        if (wait > 0 && wait <= 60) { await sleep(Math.ceil(wait * 1000) + 100); continue; }
      }
      throw new Error(`/${command.name} の登録に失敗しました（HTTP ${res.status}）。READMEの対処法を確認してください。`);
    }
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  register().catch(e => {
    console.error(e.message.startsWith("/") || e.message.startsWith(".env") ? e.message : "Discord APIへの接続に失敗しました。");
    process.exitCode = 1;
  });
}
