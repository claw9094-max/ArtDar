-- Records API: one row per record, kind-tagged, so every list the app keeps travels the
-- same path. Soft delete only (deleted_at), and rev is the merge key.
CREATE TABLE IF NOT EXISTS records (
  user_id    TEXT NOT NULL,
  kind       TEXT NOT NULL,
  id         TEXT NOT NULL,
  rev        INTEGER NOT NULL DEFAULT 1,
  data       TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  PRIMARY KEY (user_id, kind, id)
);
CREATE INDEX IF NOT EXISTS idx_records_user ON records(user_id, updated_at DESC);
