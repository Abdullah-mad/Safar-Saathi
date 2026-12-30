import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const requests = sqliteTable("requests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  token: text("token").notNull().unique(),
  name: text("name").notNull(),
  mobile: text("mobile").notNull(),
  cnicMasked: text("cnic_masked").notNull().default(""),
  cnic: text("cnic").notNull().default(""),
  area: text("area").notNull(),
  address: text("address").notNull().default(""),
  familySize: integer("family_size").notNull().default(1),
  packages: integer("packages").notNull().default(1),
  urgency: text("urgency", { enum: ["normal", "urgent", "very_urgent"] }).notNull().default("normal"),
  note: text("note").notNull().default(""),
  status: text("status", {
    enum: ["new", "called", "visit_pending", "verified", "delivered", "rejected", "cancelled"],
  }).notNull().default("new"),
  rejectReason: text("reject_reason").notNull().default(""),
  clientSecretHash: text("client_secret_hash").notNull().default(""),
  isDemo: integer("is_demo").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const donors = sqliteTable("donors", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().default(""),
  name: text("name").notNull(),
  mobile: text("mobile").notNull(),
  cnicMasked: text("cnic_masked").notNull().default(""),
  area: text("area").notNull().default(""),
  address: text("address").notNull().default(""),
  donationType: text("donation_type", { enum: ["ration", "cash", "both"] }).notNull().default("ration"),
  amount: integer("amount").notNull().default(0),
  packages: integer("packages").notNull().default(0),
  note: text("note").notNull().default(""),
  status: text("status", { enum: ["new", "contacted", "collected", "thanked"] }).notNull().default("new"),
  isDemo: integer("is_demo").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const activity = sqliteTable("activity", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  requestId: integer("request_id"),
  donorId: integer("donor_id"),
  kind: text("kind").notNull(),
  text: text("text").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const adminAuth = sqliteTable("admin_auth", {
  id: integer("id").primaryKey(),
  pinHash: text("pin_hash").notNull().default(""),
  email: text("email").notNull().default(""),
  passwordHash: text("password_hash").notNull().default(""),
});

export const adminSessions = sqliteTable("admin_sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const authAttempts = sqliteTable("auth_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  success: integer("success").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const submissionLog = sqliteTable("submission_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  mobile: text("mobile").notNull(),
  kind: text("kind").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
