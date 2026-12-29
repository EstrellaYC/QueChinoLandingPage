CREATE TABLE IF NOT EXISTS auth_users (
  id TEXT PRIMARY KEY,
  login TEXT UNIQUE NOT NULL,
  email TEXT NOT NULL,
  password TEXT NOT NULL,
  recovery TEXT NOT NULL,
  revision INTEGER NOT NULL,
  created BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_sessions (
  id TEXT PRIMARY KEY,
  actor TEXT NOT NULL,
  revision INTEGER NOT NULL,
  expires BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_by_actor ON auth_sessions(actor);
CREATE INDEX IF NOT EXISTS sessions_by_expiry ON auth_sessions(expires);

CREATE TABLE IF NOT EXISTS auth_limits (
  id TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  expires BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS limits_by_expiry ON auth_limits(expires);

CREATE TABLE IF NOT EXISTS auth_states (
  id TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  expires BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS states_by_expiry ON auth_states(expires);

