CREATE TABLE admin_auth (
  id INTEGER PRIMARY KEY,
  pin_hash TEXT NOT NULL
);
--> statement-breakpoint
INSERT INTO admin_auth (id, pin_hash) VALUES (1, '50cd18f815fb30c3f92f2edb72c37c71be815dcb71d893fa6b47c27f6dd4527d');
--> statement-breakpoint
CREATE TABLE admin_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE auth_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  success INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE submission_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mobile TEXT NOT NULL,
  kind TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
