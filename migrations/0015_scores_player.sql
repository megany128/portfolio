-- One leaderboard entry per person per game.
--
-- A browser that saves a score is given a random id in an HttpOnly cookie
-- (see playerId in src/lib/site-server.ts). Saving again from that browser
-- updates its one row (latest name, best score) instead of adding another.
-- Rows saved before this have no player and stay as they are.
--   player  random id from the cookie; NULL on rows from before this migration
ALTER TABLE scores ADD COLUMN player TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_scores_player ON scores (game, player) WHERE player IS NOT NULL;
