import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const edition = (required = false) => ({ type: 3, name: "edition", description: "JE（Java版）または BE（統合版）",
  required, choices: ["JE","BE"].map(value => ({ name: value, value })) });
const mcid = { type: 3, name: "mcid", description: "Minecraftのユーザー名またはゲーマータグ",
  required: true, min_length: 1, max_length: 64 };
const user = { type: 6, name: "user", description: "対象のDiscordユーザー", required: true };
export function definitions(global) {
  const entries = [
    ["register", "自分のMCIDを登録します。登録後はサーバー内で検索できます", [edition(true), mcid]],
    ["edit", "登録済みの自分のMCIDを変更します", [edition(true), mcid]],
    ["mcid", "指定したユーザーのMCIDを表示します（データ提供: mcprofiles.me）", [user]],
    ["whois", "保存済みのMCIDからDiscordユーザーを検索します（データ提供: mcprofiles.me）", [mcid, edition()]],
    ["unregister", "自分の登録を解除します。版を省略すると両方解除します", [edition()]],
    ["admin_unregister", "サーバー管理者が登録を解除します。版を省略すると両方解除します", [user, edition()]]
  ];
  return entries.map(([name, description, options]) => ({
    type: 1, name, description, options,
    ...(global ? { contexts: [0], integration_types: [0] } : {}),
    ...(name === "admin_unregister" ? { default_member_permissions: "32" } : {})
  }));
}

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
