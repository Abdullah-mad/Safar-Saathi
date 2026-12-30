CREATE TABLE requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL UNIQUE,
  secret TEXT NOT NULL,
  name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  cnic TEXT NOT NULL,
  area TEXT NOT NULL,
  address TEXT NOT NULL,
  family_size INTEGER NOT NULL,
  urgency TEXT NOT NULL DEFAULT 'normal',
  note TEXT NOT NULL DEFAULT '',
  packages INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  cancel_reason TEXT NOT NULL DEFAULT '',
  synced INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX requests_mobile_idx ON requests (mobile, status);
--> statement-breakpoint
CREATE TABLE donations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  anonymous INTEGER NOT NULL DEFAULT 0,
  mobile TEXT NOT NULL,
  area TEXT NOT NULL,
  packages INTEGER NOT NULL DEFAULT 0,
  amount INTEGER NOT NULL DEFAULT 0,
  synced INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
