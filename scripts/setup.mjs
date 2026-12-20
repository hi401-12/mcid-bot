import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));
const terminal = createInterface({ input: process.stdin, output: process.stdout });
const placeholder = "00000000-0000-0000-0000-000000000000";
const dbName = "mcid-bot-db";
function run(args, capture = false) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    encoding: "utf8", stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
    env: { ...process.env, WRANGLER_HIDE_BANNER: "true" }
  });
  if (result.status !== 0) throw new Error("Wranglerに失敗しました。上のメッセージを確認してください。");
  return result.stdout;
}
function database() {
  return JSON.parse(run(["d1", "list", "--json"], true)).find(d => d.name === dbName);
}
async function setup() {
  console.log("Cloudflareのログイン後、D1を作成してWorkerを公開します。DiscordのBotトークンは入力しないでください。");
  const key = (await terminal.question("DiscordのPublic Key（64桁）を貼り付けてEnter > ")).trim();
  if (!/^[0-9a-f]{64}$/i.test(key)) throw new Error("Public Keyの形式を確認してください。");
  if (!process.env.CLOUDFLARE_API_TOKEN) run(["login"]);
  let config = readFileSync("wrangler.toml", "utf8");
  let db = database();
  if (db && !config.includes(db.uuid)) {
    const ok = await terminal.question("既存の mcid-bot-db をこのBotに使いますか？（使う場合のみ yes）> ");
    if (ok.trim() !== "yes") return;
  }
  if (!db) {
    if (!config.includes(placeholder)) throw new Error("設定済みのD1が見つかりません。Cloudflareアカウントを確認してください。");
    run(["d1", "create", dbName, "--no-update-config"]);
    db = database();
  }
  if (!db || !/^[a-f0-9-]{36}$/i.test(db.uuid)) throw new Error("D1のIDを取得できませんでした。");
  if (config.includes(placeholder)) {
    config = config.replace(placeholder, db.uuid);
    writeFileSync("wrangler.toml", config);
  } else if (!config.includes(db.uuid)) throw new Error("設定済みのD1とIDが異なります。");
  terminal.close();
  run(["d1", "migrations", "apply", "DB", "--remote"]);
  const dir = mkdtempSync(join(tmpdir(), "mcid-"));
  try {
    const path = join(dir, "public-key.json");
    writeFileSync(path, JSON.stringify({ DISCORD_PUBLIC_KEY: key }), { mode: 0o600 });
    run(["deploy", "--secrets-file", path]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  console.log("表示されたworkers.devのURLの末尾に /interactions を付けてDiscordに設定してください。");
}
try { await setup(); }
catch (e) { console.error(e.message); process.exitCode = 1; }
finally { terminal.close(); }
