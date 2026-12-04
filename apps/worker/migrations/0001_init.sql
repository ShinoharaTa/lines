-- M1 の D1 スキーマ（docs/architecture.md の「D1」の表）。時刻はすべて epoch 秒の INTEGER

CREATE TABLE users (
	did TEXT PRIMARY KEY,
	handle TEXT NOT NULL,
	display_name TEXT,
	avatar_url TEXT,
	updated_at INTEGER NOT NULL
) STRICT;

-- id はセッショントークンのハッシュ（トークンそのものは保存しない）
CREATE TABLE sessions (
	id TEXT PRIMARY KEY,
	did TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_sessions_did ON sessions (did);
CREATE INDEX idx_sessions_expires_at ON sessions (expires_at);

CREATE TABLE auth_jti (
	jti TEXT PRIMARY KEY,
	exp INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_auth_jti_exp ON auth_jti (exp);

-- speaker_dids は DID の JSON 配列
CREATE TABLE rooms (
	id TEXT PRIMARY KEY,
	host_did TEXT NOT NULL,
	title TEXT NOT NULL,
	visibility TEXT NOT NULL CHECK (visibility IN ('public', 'followers', 'mutuals', 'link')),
	status TEXT NOT NULL CHECK (status IN ('live', 'ended')),
	started_at INTEGER NOT NULL,
	ended_at INTEGER,
	listener_count INTEGER NOT NULL DEFAULT 0,
	speaker_dids TEXT NOT NULL,
	updated_at INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_rooms_status_visibility_started_at ON rooms (status, visibility, started_at DESC);
CREATE INDEX idx_rooms_host_did_status ON rooms (host_did, status);

-- viewer_follows / host_follows は 0 か 1
CREATE TABLE rel_cache (
	viewer_did TEXT NOT NULL,
	host_did TEXT NOT NULL,
	viewer_follows INTEGER NOT NULL CHECK (viewer_follows IN (0, 1)),
	host_follows INTEGER NOT NULL CHECK (host_follows IN (0, 1)),
	checked_at INTEGER NOT NULL,
	PRIMARY KEY (viewer_did, host_did)
) STRICT;
