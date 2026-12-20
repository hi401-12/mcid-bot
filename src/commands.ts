import { failure, nameKey, validName, type Edition, type Interaction, type Profile, type Registration } from "./model.ts";
import { lookupProfile } from "./profiles.ts";

const changed = "処理中に登録内容が変わりました。/mcid で確認してからもう一度お試しください。";
const exists = (e: Edition) => `${e} は登録済みです。変更には /edit、解除には /unregister を使ってください。`;
function display(p: Profile) {
  return "\x60" + p.mc_name.replaceAll("\x60", "｀") + "\x60" + (p.verified ? "" : " (未確認)");
}

async function save(db: D1Database, guild: string, user: string, edition: Edition, input: string, edit: boolean) {
  const own = db.prepare("SELECT * FROM registrations WHERE guild_id=? AND discord_id=? AND edition=?")
    .bind(guild, user, edition);
  const current = await own.first<Registration>();
  if (!edit && current) return exists(edition);
  if (edit && !current) return `${edition} は未登録です。先に /register を使ってください。`;
  const same = "すでにそのMCIDで登録されています。";
  if (current?.verified === 0 && nameKey(current.mc_name) === nameKey(input)) {
    return same + " 同じゲーマータグのため未確認のままです。";
  }
  const result = await lookupProfile(db, edition, input);
  let next: Profile;
  if (result.status === "unknown" && edition === "BE") {
    next = { mc_id: "unverified:" + nameKey(input), mc_name: input, verified: 0 };
  } else if (result.status === "found") {
    next = result.profile;
  } else if (result.status === "missing") {
    return "そのMCIDは現在存在しません。" + (edit ? "元の登録は変更していません。" : "");
  } else if (result.status === "invalid") {
    return "MCIDの入力形式を確認してください。";
  } else return failure;

  // XUID指定などで同じ未確認名を確認済みにする抜け道も塞ぐ。
  if (current?.verified === 0 && nameKey(current.mc_name) === nameKey(next.mc_name)) return same;
  const key = nameKey(next.mc_name);
  const revision = crypto.randomUUID();
  // BE は一方が未確認のときにも同名の二重登録を防ぐ。条件判定と書き込みは1文。
  const conflict = `SELECT discord_id FROM registrations WHERE guild_id=? AND edition=?
    AND discord_id<>? AND (mc_id=? OR (edition='BE' AND name_key=? AND (verified=0 OR ?=0)))`;
  const check = [guild, edition, user, next.mc_id, key, next.verified];
  const values = [next.mc_id, next.mc_name, key, next.verified, revision];
  const write = current
    ? db.prepare(`UPDATE OR IGNORE registrations SET mc_id=?,mc_name=?,name_key=?,verified=?,revision=?
        WHERE guild_id=? AND discord_id=? AND edition=? AND revision=? AND NOT EXISTS (${conflict})`)
        .bind(...values, guild, user, edition, current.revision, ...check)
    : db.prepare(`INSERT OR IGNORE INTO registrations
        (guild_id,discord_id,edition,mc_id,mc_name,name_key,verified,revision)
        SELECT ?,?,?,?,?,?,?,? WHERE NOT EXISTS (${conflict})`)
        .bind(guild, user, edition, ...values, ...check);
  if ((await write.run()).meta.changes !== 1) {
    const other = await db.prepare(conflict).bind(...check).first<{discord_id: string}>();
    if (other) return `この ${edition} のMCIDは <@${other.discord_id}> がすでに登録しています。`;
    if (!edit && await own.first()) return exists(edition);
    return changed;
  }
  if (current?.mc_id === next.mc_id) {
    return same + (current.mc_name === next.mc_name ? "" : ` 表示名を ${display(next)} に更新しました。`);
  }
  return `${edition}: ${display(next)} を${edit ? "新しいMCIDとして" : ""}登録しました。`
    + (next.verified ? "" : "\nGeyserに記録がないため、入力名をそのまま保存しました。")
    + "\nこのサーバーのメンバーは /mcid と /whois で検索できます。";
}

async function refresh(db: D1Database, row: Registration) {
  if (!row.verified) return;
  const result = await lookupProfile(db, row.edition, row.mc_id);
  if (result.status !== "found" || result.profile.mc_id !== row.mc_id) return;
  const name = result.profile.mc_name;
  if (name === row.mc_name) return;
  await db.prepare(`UPDATE registrations SET mc_name=?,name_key=?,revision=?
    WHERE guild_id=? AND discord_id=? AND edition=? AND mc_id=? AND revision=?`)
    .bind(name, nameKey(name), crypto.randomUUID(), row.guild_id, row.discord_id,
      row.edition, row.mc_id, row.revision).run();
}

export async function execute(db: D1Database, interaction: Interaction): Promise<string> {
  const { guild_id: guild, member, data } = interaction;
  const caller = member?.user?.id;
  if (!guild || !caller || !data) return "サーバー内で実行してください。";
  const option = (name: string) => data.options?.find(o => o.name === name)?.value;
  const edition = option("edition");
  if (edition !== undefined && edition !== "JE" && edition !== "BE") return "版は JE または BE を選んでください。";
  const name = option("mcid");
  const user = option("user");
  switch (data.name) {
    case "register":
    case "edit":
      if (!edition || !validName(name)) return "版とMCIDを入力してください。";
      return save(db, guild, caller, edition, name, data.name === "edit");
    case "mcid": {
      if (!user || !/^\d+$/.test(user)) return "ユーザーを指定してください。";
      const query = db.prepare("SELECT * FROM registrations WHERE guild_id=? AND discord_id=? ORDER BY edition DESC")
        .bind(guild, user);
      const old = (await query.all<Registration>()).results;
      if (old.length) await Promise.all(old.map(row => refresh(db, row)));
      // API待ちの間に編集・解除された場合は古い登録を表示しない。
      const rows = old.length ? (await query.all<Registration>()).results : old;
      return rows.length ? `<@${user}>　` + rows.map(r => r.edition + ": " + display(r)).join(" / ")
        : `<@${user}> のMCIDは未登録です。`;
    }
    case "whois": {
      if (!validName(name)) return "MCIDを入力してください。";
      const rows = (await db.prepare(`SELECT * FROM registrations WHERE guild_id=? AND name_key=?
        AND (? IS NULL OR edition=?) ORDER BY edition DESC,discord_id LIMIT 10`)
        .bind(guild, nameKey(name), edition ?? null, edition ?? null).all<Registration>()).results;
      return rows.map(r => `${r.edition}: ${display(r)} → <@${r.discord_id}>`).join("\n")
        || "該当する登録はありません。";
    }
    case "unregister":
    case "admin_unregister": {
      let target = caller;
      if (data.name === "admin_unregister") {
        const permissions = BigInt(member?.permissions ?? "0");
        if ((permissions & (32n | 8n)) === 0n) return "「サーバー管理」権限が必要です。";
        if (!user || !/^\d+$/.test(user)) return "解除するユーザーを指定してください。";
        target = user;
      }
      const result = await db.prepare(`DELETE FROM registrations WHERE guild_id=? AND discord_id=?
        AND (? IS NULL OR edition=?) RETURNING edition`)
        .bind(guild, target, edition ?? null, edition ?? null).all<{edition: Edition}>();
      if (!result.results.length) return "対象のMCIDは未登録です。";
      const removed = result.results.map(r => r.edition).sort().reverse().join(" / ");
      return `<@${target}> の ${removed} の登録を解除しました。`;
    }
    default: return "このコマンドには対応していません。";
  }
}
