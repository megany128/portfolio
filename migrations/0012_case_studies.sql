-- Case studies as blocks, edited on the admin page.

-- One row per case study once it has been edited; until then the JSON in
-- src/content/case-studies/ is used.
--   draft_json      the case study being edited
--   published_json  the last published version (NULL until first published)
--   updated_at / published_at  Unix epoch milliseconds
CREATE TABLE IF NOT EXISTS case_studies (
  slug TEXT PRIMARY KEY,
  draft_json TEXT NOT NULL,
  published_json TEXT,
  updated_at INTEGER NOT NULL,
  published_at INTEGER
);

-- A copy of the case study at each publish, and of a draft before it is
-- replaced by a restore.
--   created_at  Unix epoch milliseconds
CREATE TABLE IF NOT EXISTS case_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL,
  json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_case_revisions_slug ON case_revisions (slug, created_at DESC);
