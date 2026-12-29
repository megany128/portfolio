-- Sticker Club cards: a visitor's card as it is on the Sticker Club page
-- (name, colour, date, drawing, stickers), kept so that approved cards can be
-- shown to other visitors. Separate from `visitors` (the earlier site's
-- cards), which keeps working as it is.
--
--   id          the visitor's identity (the mp_vid cookie). Never sent to anyone else.
--   pid         public id, used in URLs and by the admin page.
--   issued      the date printed on the card, MM/DD/YY.
--   drawing     PNG data URL of the drawing, or NULL.
--   found       JSON array of sticker ids.
--   placements  JSON object: sticker id -> { x, y, r } for stickers moved from their slot.
--   status      pending | approved | rejected. This is about the card as it is now.
--   hash        fingerprint of the reviewable content (name + drawing) as it is now.
--   live_*      the last approved version: what other visitors see. Kept while an
--               edit waits for review; cleared when the card is rejected.
--   rejections  how many times a version of this card has been rejected.
--   *_at        Unix epoch milliseconds.
CREATE TABLE IF NOT EXISTS club_cards (
  id TEXT PRIMARY KEY,
  pid TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  color TEXT NOT NULL CHECK (color IN ('pink','teal','green','orange','ink')),
  issued TEXT NOT NULL,
  drawing TEXT,
  has_drawing INTEGER NOT NULL DEFAULT 0,
  found TEXT NOT NULL DEFAULT '[]',
  placements TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  hash TEXT NOT NULL,
  live_name TEXT,
  live_drawing TEXT,
  live_has_drawing INTEGER NOT NULL DEFAULT 0,
  live_hash TEXT,
  live_at INTEGER,
  rejections INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  reviewed_at INTEGER
);

-- The admin queue: one status, newest first.
CREATE INDEX IF NOT EXISTS idx_club_cards_status ON club_cards(status, updated_at DESC);
-- The public list: cards with an approved version, drawn ones first, newest first.
CREATE INDEX IF NOT EXISTS idx_club_cards_live
  ON club_cards(live_has_drawing DESC, live_at DESC) WHERE live_at IS NOT NULL;
