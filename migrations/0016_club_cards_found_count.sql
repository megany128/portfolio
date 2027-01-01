-- How many stickers a Sticker Club card has, so the public list can lead with
-- the fullest cards.
--
--   found_count  length of the `found` array. Worked out from `found` by the
--                database, so nothing that writes a card has to keep it.
ALTER TABLE club_cards ADD COLUMN found_count INTEGER
  GENERATED ALWAYS AS (CASE WHEN json_valid(found) THEN json_array_length(found) ELSE 0 END) VIRTUAL;

-- The public list: cards with an approved version, most stickers first, then
-- drawn ones, then newest. Replaces the index from 0013, whose order nothing asks for now.
DROP INDEX IF EXISTS idx_club_cards_live;
CREATE INDEX IF NOT EXISTS idx_club_cards_live
  ON club_cards(found_count DESC, live_has_drawing DESC, live_at DESC) WHERE live_at IS NOT NULL;
