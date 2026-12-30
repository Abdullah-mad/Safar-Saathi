// Drizzle schema for the Safar Saathi Client Portal.
//
// Cross-Space calls to the Admin Portal are not supported live (browser
// same-origin fetch fails; server forward returns HTTP 503 "no daemon
// route configured" — confirmed in Abdullah's real browser 2026-12-30).
// So submissions are stored HERE with token/code generated locally, and
// owner/agent-only sync actions expose unsynced rows for copying into the
// Admin Portal with the same token/code.

import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const submitAttempts = sqliteTable("submit_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  mobileHash: text("mobile_hash").notNull(),
  // request/donation = submissions; status/cancel = failed secret lookups
  // counted for brute-force lockout. Plain TEXT in SQLite, no migration.
  kind: text("kind", { enum: ["request", "donation", "status", "cancel"] }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const requests = sqliteTable("requests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  token: text("token").notNull().unique(),
  secret: text("secret").notNull(),
  name: text("name").notNull(),
  mobile: text("mobile").notNull(),
  cnic: text("cnic").notNull(),
  area: text("area").notNull(),
  address: text("address").notNull(),
  familySize: integer("family_size").notNull(),
  urgency: text("urgency", { enum: ["normal", "urgent", "very_urgent"] })
    .notNull()
    .default("normal"),
  note: text("note").notNull().default(""),
  packages: integer("packages").notNull(),
  status: text("status", {
    enum: ["new", "call_done", "visit_done", "verified", "delivered", "rejected", "cancelled"],
  })
    .notNull()
    .default("new"),
  cancelReason: text("cancel_reason").notNull().default(""),
  synced: integer("synced").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const donations = sqliteTable("donations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  name: text("name").notNull().default(""),
  anonymous: integer("anonymous").notNull().default(0),
  mobile: text("mobile").notNull(),
  area: text("area").notNull(),
  packages: integer("packages").notNull().default(0),
  amount: integer("amount").notNull().default(0),
  synced: integer("synced").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
