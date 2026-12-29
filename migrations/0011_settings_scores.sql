-- Site settings (key/value) and Sticker Club game leaderboards.

-- Small key/value store for things the admin page can change without a deploy.
-- First use: where Megan currently is (city + IANA time zone), shown site-wide.
--   updated_at  Unix epoch milliseconds
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES
  ('location_city', 'Kuala Lumpur', CAST(strftime('%s', 'now') AS INTEGER) * 1000),
  ('location_tz', 'Asia/Kuala_Lumpur', CAST(strftime('%s', 'now') AS INTEGER) * 1000);

-- High scores for the Sticker Club games (POST /api/scores).
--   created_at  Unix epoch milliseconds
CREATE TABLE IF NOT EXISTS scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game TEXT NOT NULL CHECK (game IN ('invaders', 'trivia')),
  name TEXT NOT NULL,
  score INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

-- Leaderboard order: best score first, earliest wins a tie.
CREATE INDEX IF NOT EXISTS idx_scores_board ON scores (game, score DESC, created_at);

-- Per-IP hourly cap on score submissions, same shape as visit_rate (0010).
--   hour     UTC hour (YYYY-MM-DDTHH)
--   ip_hash  SHA-256 of "<hour>:<ip>" — no raw IPs, and not linkable across hours
-- Hour leads the key so pruning old hours is an index range delete.
CREATE TABLE IF NOT EXISTS score_rate (
  hour TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (hour, ip_hash)
);
