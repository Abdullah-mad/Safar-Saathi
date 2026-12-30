DROP TABLE IF EXISTS entry_details;
--> statement-breakpoint
DROP TABLE IF EXISTS entries;
--> statement-breakpoint
CREATE TABLE submit_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mobile_hash TEXT NOT NULL,
  kind TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX submit_attempts_mobile_idx ON submit_attempts (mobile_hash, created_at);
