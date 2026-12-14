-- SidDesk schema v1

CREATE TABLE IF NOT EXISTS desks (
  id               TEXT PRIMARY KEY,
  slug             TEXT NOT NULL UNIQUE,
  status           TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'live')),
  profile_json     TEXT NOT NULL,
  admin_token_hash TEXT NOT NULL,
  owner_email      TEXT,
  source_url       TEXT,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  published_at     INTEGER
);

CREATE TABLE IF NOT EXISTS requests (
  id             TEXT PRIMARY KEY,
  desk_id        TEXT NOT NULL REFERENCES desks(id) ON DELETE CASCADE,
  ref            TEXT NOT NULL UNIQUE,
  kind           TEXT NOT NULL CHECK (kind IN ('booking', 'quote', 'message')),
  channel        TEXT NOT NULL CHECK (channel IN ('page', 'webmcp', 'mcp', 'api')),
  name           TEXT NOT NULL,
  contact        TEXT NOT NULL,
  service        TEXT,
  preferred_time TEXT,
  location       TEXT,
  message        TEXT,
  status         TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'replied', 'closed', 'spam')),
  priority       TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('urgent', 'normal', 'low')),
  triage_note    TEXT,
  owner_note     TEXT,
  ip_hash        TEXT,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_requests_desk_created ON requests (desk_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_requests_desk_ip ON requests (desk_id, ip_hash, created_at);

-- Rate-limit hits. Old rows are pruned by the daily cron.
CREATE TABLE IF NOT EXISTS hits (
  bucket     TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_hits_bucket ON hits (bucket, created_at);
