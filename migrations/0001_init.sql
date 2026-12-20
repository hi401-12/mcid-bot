CREATE TABLE IF NOT EXISTS registrations (
  guild_id TEXT NOT NULL,
  discord_id TEXT NOT NULL,
  edition TEXT NOT NULL CHECK (edition IN ('JE','BE')),
  mc_id TEXT NOT NULL,
  mc_name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  verified INTEGER NOT NULL CHECK (verified IN (0,1)),
  revision TEXT NOT NULL,
  PRIMARY KEY (guild_id, discord_id, edition),
  UNIQUE (guild_id, edition, mc_id),
  CHECK ((verified=1 AND mc_id NOT LIKE 'unverified:%')
    OR (verified=0 AND edition='BE' AND mc_id='unverified:' || name_key))
);
CREATE INDEX IF NOT EXISTS by_name ON registrations(guild_id, name_key, edition);

-- 短期間の再送防止。Discord のトークンや署名は保存しない。
CREATE TABLE IF NOT EXISTS interactions (id TEXT PRIMARY KEY, seen INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS by_seen ON interactions(seen);

CREATE TABLE IF NOT EXISTS lookup_cache (
  cache_key TEXT PRIMARY KEY, answer TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS by_expiry ON lookup_cache(expires);

-- 直近10秒の枠を全Workerで共有。日次分はUTC日別のカウンター。
CREATE TABLE IF NOT EXISTS recent_requests (at_ms INTEGER NOT NULL, ticket TEXT PRIMARY KEY);
CREATE INDEX IF NOT EXISTS by_time ON recent_requests(at_ms);
CREATE TABLE IF NOT EXISTS daily_requests (
  day INTEGER NOT NULL, edition TEXT NOT NULL, used INTEGER NOT NULL,
  PRIMARY KEY (day, edition)
);
