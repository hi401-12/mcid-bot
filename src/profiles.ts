import { nameKey, validName, type Profile, type Edition } from "./model.ts";

type Answer = { status: "found"; profile: Profile } | { status: "missing" | "unknown" | "error" | "invalid" };
const error: Answer = { status: "error" };
type Json = { kind?: string; code?: string; data?: { uuid?: unknown; username?: unknown };
  profile?: { known?: boolean; xuid?: unknown; gamertag?: unknown } };

// D1.batch は一つのトランザクション。並列実行でも最後の1枠を共有しない。
export async function reserve(db: D1Database, edition: Edition, now: number) {
  const day = Math.floor(now / 86400000);
  const ticket = crypto.randomUUID();
  const [, , , slot] = await db.batch([
    db.prepare("DELETE FROM recent_requests WHERE at_ms <= ?").bind(now - 10000),
    db.prepare("DELETE FROM daily_requests WHERE day < ?").bind(day - 1),
    db.prepare("DELETE FROM lookup_cache WHERE expires <= ?").bind(now),
    db.prepare(`INSERT INTO recent_requests(at_ms,ticket)
      SELECT ?,? WHERE (SELECT COUNT(*) FROM recent_requests)<10
      AND COALESCE((SELECT used FROM daily_requests WHERE day=? AND edition=?),0) < ?`)
      .bind(now, ticket, day, edition, edition === "JE" ? 5000 : 1000),
    db.prepare(`INSERT INTO daily_requests(day,edition,used)
      SELECT ?,?,1 WHERE EXISTS (SELECT 1 FROM recent_requests WHERE ticket=?)
      ON CONFLICT(day,edition) DO UPDATE SET used=used+1`).bind(day, edition, ticket)
  ]);
  return slot.meta.changes === 1;
}

function parse(edition: Edition, status: number, json: Json): Answer {
  if (status === 400 && json.code === "VALIDATION_ERROR") return { status: "invalid" };
  if (edition === "JE") {
    if ((status === 404 && json.kind === "notFound") ||
        (status === 200 && json.kind === "historicalMatches")) return { status: "missing" };
    if (status !== 200 || json.kind !== "profile") return error; // archiveFallback も拒否
    const { uuid, username } = json.data ?? {};
    if (typeof uuid !== "string" || !validName(username)) return error;
    const hex = uuid.replaceAll("-", "").toLowerCase();
    if (!/^[a-f0-9]{32}$/.test(hex)) return error;
    const id = hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
    return { status: "found", profile: { mc_id: id, mc_name: username, verified: 1 } };
  }
  if (status === 404 && json.code === "NOT_FOUND") return { status: "unknown" };
  if (status !== 200) return error;
  const { known, xuid, gamertag } = json.profile ?? {};
  if (known === false) return { status: "unknown" };
  if (known !== true || typeof xuid !== "string" || !/^\d+$/.test(xuid) || !validName(gamertag)) return error;
  return { status: "found", profile: { mc_id: xuid, mc_name: gamertag, verified: 1 } };
}

// Minecraft に関する外部通信はここだけ。キャッシュに元レスポンス全体を残さない。
export async function lookupProfile(db: D1Database, edition: Edition, query: string): Promise<Answer> {
  try {
    if (!validName(query) || query === "." || query === "..") return { status: "invalid" };
    const key = edition + ":" + nameKey(query);
    const cached = await db.prepare("SELECT answer FROM lookup_cache WHERE cache_key=? AND expires>?")
      .bind(key, Date.now()).first<{answer: string}>();
    if (cached) return JSON.parse(cached.answer);
    if (!await reserve(db, edition, Date.now())) return error;
    const url = edition === "JE" ? new URL("https://mcprofiles.me/api/player/" + encodeURIComponent(query))
      : new URL("https://mcprofiles.me/api/bedrock");
    if (edition === "BE") url.searchParams.set("q", query);
    const response = await fetch(url, { signal: AbortSignal.timeout(6000), redirect: "manual",
      headers: { Accept: "application/json" } });
    const answer = parse(edition, response.status, await response.json<Json>());
    if (answer.status !== "error" && answer.status !== "invalid") {
      const ttl = answer.status === "found" ? 60000 : 15000;
      await db.prepare("INSERT OR REPLACE INTO lookup_cache(cache_key,answer,expires) VALUES (?,?,?)")
        .bind(key, JSON.stringify(answer), Date.now() + ttl).run();
    }
    return answer;
  } catch {
    return error;
  }
}
