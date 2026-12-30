ALTER TABLE admin_auth ADD COLUMN email TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE admin_auth ADD COLUMN password_hash TEXT NOT NULL DEFAULT '';
