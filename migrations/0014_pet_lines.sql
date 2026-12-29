-- What the pet says, where it differs from the lines in the code.
--
-- The lines themselves live in src/lib/pet-lines.ts, one group per moment
-- (a poke, an idle remark, the drop at the party …). The admin page at
-- /admin/pet can change a group; only changed groups have a row here, so an
-- empty table means he says exactly what the code holds.
--   id          the group's id in src/lib/pet-lines.ts
--   lines       JSON array of strings: the whole group, in order
--   updated_at  Unix epoch milliseconds
CREATE TABLE IF NOT EXISTS pet_lines (
  id TEXT PRIMARY KEY,
  lines TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
