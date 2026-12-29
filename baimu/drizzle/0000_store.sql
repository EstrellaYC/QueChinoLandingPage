CREATE TABLE owner_binding (id INTEGER PRIMARY KEY, actor TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE version_lock (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, ticket TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE docs (id TEXT PRIMARY KEY, kind TEXT NOT NULL, owner TEXT NOT NULL, body TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX by_owner ON docs(owner,kind);
--> statement-breakpoint
CREATE INDEX by_kind ON docs(kind);