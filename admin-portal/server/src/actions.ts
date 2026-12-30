import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, asc, desc, eq, gt, lt } from "drizzle-orm";
import * as schema from "./schema";

const requestStatus = z.enum(["new", "called", "visit_pending", "verified", "delivered", "rejected", "cancelled"]);
const donorStatus = z.enum(["new", "contacted", "collected", "thanked"]);

const requestOut = z.object({
  id: z.number(), token: z.string(), name: z.string(), mobile: z.string(),
  cnicMasked: z.string(), cnic: z.string(), area: z.string(), address: z.string(),
  familySize: z.number(), packages: z.number(),
  urgency: z.enum(["normal", "urgent", "very_urgent"]),
  note: z.string(), status: requestStatus, rejectReason: z.string(),
  isDemo: z.boolean(), createdAt: z.string(), updatedAt: z.string(),
});
const donorOut = z.object({
  id: z.number(), code: z.string(), name: z.string(), mobile: z.string(), cnicMasked: z.string(),
  area: z.string(), address: z.string(),
  donationType: z.enum(["ration", "cash", "both"]),
  amount: z.number(), packages: z.number(), note: z.string(),
  status: donorStatus, isDemo: z.boolean(), createdAt: z.string(), updatedAt: z.string(),
});
const activityOut = z.object({
  id: z.number(), requestId: z.number().nullable(), donorId: z.number().nullable(),
  kind: z.string(), text: z.string(), createdAt: z.string(),
});

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Strict shared input shapes: every field that reaches an action is
// length-capped and format-checked server-side, so malformed or oversized
// input is rejected by the schema instead of reaching the database.
const adminTokenField = z.string().max(200).default("");
const idField = z.number().int().positive().max(2147483647);
const MOBILE_RE = /^03\d{2}-?\d{7}$/;
const CNIC_RE = /^\d{5}-?\d{7}-?\d$/;
const mobileField = z.string().trim().regex(MOBILE_RE, "Sahi mobile number likhen, masalan 03XX-XXXXXXX.");
const optionalCnicField = z.string().trim().max(20).default("").refine(
  (v) => v === "" || CNIC_RE.test(v),
  "Sahi CNIC likhen, masalan 42101-1234567-1.",
);

const digits = (v: string) => v.replace(/\D/g, "");
// One canonical stored form (03XX-XXXXXXX) so formatting variants of the
// same number can never bypass the one-active-request / rate-limit checks.
function canonicalMobile(raw: string): string {
  const d = digits(raw);
  return d.length === 11 ? `${d.slice(0, 4)}-${d.slice(4)}` : raw.trim();
}
// Constant-time compare for stored hashes (session/client secrets).
function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// The admin dashboard opens directly (no PIN screen), as it did at the start,
// but only for the Space owner: admin reads/writes check the verified viewer
// server-side, so anyone else who opens the link cannot see or change the
// requests/donors register. Public client submissions stay unauthenticated
// (they only create a record and return its token/code).
function requireOwner(ctx: Ctx) {
  if (ctx.viewer?.isOwner !== true) {
    throw new Error("Ye admin portal sirf owner ke liye hai. / This admin portal is for the owner only.");
  }
}

// ---- Email + password admin login ----
// The password is stored only as a PBKDF2 hash (never plain). A successful
// login returns a random session token; only its SHA-256 hash is stored,
// with a 3-day absolute expiry (enforced from creation, even for sessions
// issued under an older longer expiry). At most 3 sessions stay alive.
// Admin actions accept either a valid session token (Abdullah logged in
// on the portal) or the verified owner viewer (Takken's sync/import job
// invoking actions as the owner), so sync keeps working. Nothing else —
// no guest, no missing/blank token — passes.
const SESSION_DAYS = 3;
const MAX_SESSIONS = 3;
const PBKDF2_ITERATIONS = 600000; // OWASP-recommended for PBKDF2-HMAC-SHA256
// A syntactically valid hash of nothing, verified against when the email
// does not match, so login timing never reveals whether the email exists.
const DUMMY_PASSWORD_HASH = `pbkdf2$${PBKDF2_ITERATIONS}$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=`;

function b64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}
function unb64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}
async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS }, key, 256);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${b64(salt)}$${b64(new Uint8Array(bits))}`;
}
async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 10000 || iterations > 2000000) return false;
  let salt: Uint8Array;
  let expected: Uint8Array;
  try {
    salt = unb64(parts[2] ?? "");
    expected = unb64(parts[3] ?? "");
  } catch {
    return false; // malformed stored hash: reject, never crash
  }
  if (salt.length < 8 || salt.length > 64 || expected.length < 16 || expected.length > 64) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt.buffer as ArrayBuffer, iterations }, key, expected.length * 8));
  if (bits.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < bits.length; i++) diff |= (bits[i] ?? 0) ^ (expected[i] ?? 0);
  return diff === 0;
}
async function getAdminAccount(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const [row] = await db.select().from(schema.adminAuth).where(eq(schema.adminAuth.id, 1));
  return row && row.email && row.passwordHash ? row : null;
}
async function createSession(ctx: Ctx): Promise<string> {
  const db = ctx.db<typeof schema>();
  // Prune expired sessions and cap how many stay alive at once, so a
  // forgotten logged-in device does not keep access forever.
  await db.delete(schema.adminSessions).where(lt(schema.adminSessions.expiresAt, new Date()));
  const alive = await db.select().from(schema.adminSessions).orderBy(desc(schema.adminSessions.createdAt));
  for (const old of alive.slice(MAX_SESSIONS - 1)) {
    await db.delete(schema.adminSessions).where(eq(schema.adminSessions.id, old.id));
  }
  const token = `${crypto.randomUUID()}.${crypto.randomUUID()}`;
  await db.insert(schema.adminSessions).values({
    tokenHash: await sha256(`session:${token}`),
    expiresAt: new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000),
  });
  return token;
}
async function sessionValid(ctx: Ctx, token: string): Promise<boolean> {
  if (!token || token.length > 200 || !token.includes(".")) return false;
  const db = ctx.db<typeof schema>();
  const [row] = await db.select().from(schema.adminSessions)
    .where(eq(schema.adminSessions.tokenHash, await sha256(`session:${token}`)));
  if (!row) return false;
  const absoluteExpiry = row.createdAt.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000;
  if (row.expiresAt.getTime() <= Date.now() || absoluteExpiry <= Date.now()) {
    await db.delete(schema.adminSessions).where(eq(schema.adminSessions.id, row.id));
    return false;
  }
  return true;
}
async function requireAdmin(ctx: Ctx, adminToken: string) {
  if (ctx.viewer?.isOwner === true) return;
  if (await sessionValid(ctx, adminToken)) return;
  throw new Error("Pehle login karein. / Please log in first.");
}

function formatCnic(raw: string): string {
  const d = raw.replace(/\D/g, "");
  return d.length === 13 ? `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}` : raw.trim();
}

function maskCnic(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 6) return digits ? "*****" : "";
  return `${digits.slice(0, 5)}-*******-${digits.slice(-1)}`;
}

type ReqRow = typeof schema.requests.$inferSelect;
type DonRow = typeof schema.donors.$inferSelect;
const mapReq = (r: ReqRow, owner = false): z.infer<typeof requestOut> => ({
  id: r.id, token: r.token, name: r.name, mobile: r.mobile, cnicMasked: r.cnicMasked,
  cnic: owner ? (r.cnic || r.cnicMasked) : "",
  area: r.area, address: r.address, familySize: r.familySize, packages: r.packages,
  urgency: r.urgency, note: r.note, status: r.status, rejectReason: r.rejectReason,
  isDemo: r.isDemo === 1, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString(),
});
const mapDon = (d: DonRow): z.infer<typeof donorOut> => ({
  id: d.id, code: d.code, name: d.name, mobile: d.mobile, cnicMasked: d.cnicMasked, area: d.area,
  address: d.address, donationType: d.donationType, amount: d.amount, packages: d.packages,
  note: d.note, status: d.status, isDemo: d.isDemo === 1,
  createdAt: d.createdAt.toISOString(), updatedAt: d.updatedAt.toISOString(),
});

const TRANSITIONS: Record<string, string[]> = {
  new: ["called", "rejected", "cancelled"],
  called: ["visit_pending", "rejected", "cancelled"],
  visit_pending: ["verified", "rejected", "cancelled"],
  verified: ["delivered", "rejected"],
  delivered: ["new"],
  rejected: ["new"],
  cancelled: ["new"],
};

const STATUS_LABEL: Record<string, string> = {
  new: "New request — call pending",
  called: "Phone call done",
  visit_pending: "Home verification visit pending",
  verified: "Verified — delivery pending",
  delivered: "Ration delivered",
  rejected: "Rejected after verification",
  cancelled: "Cancelled",
};

async function logActivity(ctx: Ctx, requestId: number | null, donorId: number | null, kind: string, text: string) {
  await ctx.db<typeof schema>().insert(schema.activity).values({ requestId, donorId, kind, text });
}

export const Actions = {
  getAll: defineAction({
    description: "Loads all ration requests, donors, and recent activity for the admin portal.",
    request: z.object({ adminToken: adminTokenField }),
    response: z.object({
      requests: z.array(requestOut),
      donors: z.array(donorOut),
      activity: z.array(activityOut),
      isOwner: z.boolean(),
    }),
    async handler(ctx, args) {
      // The register (names, mobiles, addresses, full CNIC) is for the
      // logged-in admin or the verified owner only. Unauthenticated
      // callers are rejected outright — not even demo rows are served.
      await requireAdmin(ctx, args.adminToken);
      const db = ctx.db<typeof schema>();
      const allReqs = await db.select().from(schema.requests).orderBy(desc(schema.requests.createdAt));
      const allDons = await db.select().from(schema.donors).orderBy(desc(schema.donors.createdAt));
      // Real (non-demo) records always come first so a synced client
      // request/donation is never hidden behind demo data in the
      // dashboard latest lists or the Requests/Donations tabs.
      const realFirst = <T extends { isDemo: number; createdAt: Date }>(rows: T[]) =>
        [...rows].sort((a, b) => a.isDemo - b.isDemo || b.createdAt.getTime() - a.createdAt.getTime());
      const reqs = realFirst(allReqs);
      const dons = realFirst(allDons);
      const acts = await db.select().from(schema.activity).orderBy(desc(schema.activity.id)).limit(200);
      return {
        requests: reqs.map((r) => mapReq(r, true)),
        donors: dons.map(mapDon),
        activity: acts.map((a) => ({
          id: a.id, requestId: a.requestId, donorId: a.donorId, kind: a.kind,
          text: a.text, createdAt: a.createdAt.toISOString(),
        })),
        isOwner: true,
      };
    },
  }),

  addRequest: defineAction({
    description: "Adds a ration request manually from the admin portal and assigns it a token number.",
    request: z.object({
      adminToken: adminTokenField,
      name: z.string().trim().min(2).max(80),
      mobile: mobileField,
      cnic: optionalCnicField,
      area: z.string().trim().min(2).max(60),
      address: z.string().trim().max(200).default(""),
      familySize: z.number().int().min(1).max(30),
      urgency: z.enum(["normal", "urgent", "very_urgent"]).default("normal"),
      note: z.string().trim().max(500).default(""),
    }),
    response: z.object({ request: requestOut }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.adminToken);
      const db = ctx.db<typeof schema>();
      const takenTokens = new Set((await db.select({ token: schema.requests.token }).from(schema.requests)).map((r) => r.token));
      let token = `SS-${5001 + takenTokens.size}`;
      while (takenTokens.has(token)) token = `SS-${Number(token.slice(3)) + 1}`;
      const packages = Math.max(1, Math.ceil(args.familySize / 4));
      const secret = crypto.randomUUID();
      const [row] = await db.insert(schema.requests).values({
        token, clientSecretHash: await sha256(`client:${secret}`),
        name: args.name, mobile: canonicalMobile(args.mobile), cnicMasked: maskCnic(args.cnic), cnic: formatCnic(args.cnic),
        area: args.area, address: args.address, familySize: args.familySize, packages,
        urgency: args.urgency, note: args.note, status: "new", isDemo: 0,
      }).returning();
      if (!row) throw new Error("Request save nahi hui, dobara koshish karein.");
      await logActivity(ctx, row.id, null, "created", `Request ${token} created (${args.area}, ${packages} package${packages > 1 ? "s" : ""}).`);
      ctx.invalidateQueries();
      return { request: mapReq(row, true) };
    },
  }),

  updateRequestStatus: defineAction({
    description: "Moves a ration request through call, home verification, delivery, or rejection, with an optional note or reject reason.",
    request: z.object({
      adminToken: adminTokenField,
      id: idField,
      status: requestStatus,
      note: z.string().trim().max(500).default(""),
    }),
    response: z.object({ request: requestOut }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.adminToken);
      const db = ctx.db<typeof schema>();
      const [current] = await db.select().from(schema.requests).where(eq(schema.requests.id, args.id));
      if (!current) throw new Error("Request nahi mili.");
      const allowed = TRANSITIONS[current.status] ?? [];
      if (!allowed.includes(args.status)) {
        throw new Error(`"${STATUS_LABEL[current.status]}" se seedha "${STATUS_LABEL[args.status]}" nahi ho sakta. Pehle darmiyan wala step karein.`);
      }
      if (args.status === "rejected" && !args.note) {
        throw new Error("Reject karne ki wajah likhna zaroori hai.");
      }
      const [row] = await db.update(schema.requests).set({
        status: args.status,
        rejectReason: args.status === "rejected" ? args.note : current.rejectReason,
        updatedAt: new Date(),
      }).where(eq(schema.requests.id, args.id)).returning();
      if (!row) throw new Error("Update save nahi hua.");
      await logActivity(ctx, row.id, null, args.status,
        `${row.token}: ${STATUS_LABEL[args.status]}${args.note ? ` — ${args.note}` : ""}`);
      ctx.invalidateQueries();
      return { request: mapReq(row, true) };
    },
  }),

  addRequestNote: defineAction({
    description: "Adds a team note to a ration request's history.",
    request: z.object({
      adminToken: adminTokenField, id: idField, note: z.string().trim().min(1).max(500) }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.adminToken);
      const db = ctx.db<typeof schema>();
      const [current] = await db.select().from(schema.requests).where(eq(schema.requests.id, args.id));
      if (!current) throw new Error("Request nahi mili.");
      await logActivity(ctx, args.id, null, "note", `${current.token}: ${args.note}`);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteRequest: defineAction({
    description: "Permanently deletes a ration request and its history from the admin portal.",
    request: z.object({
      adminToken: adminTokenField, id: idField }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.adminToken);
      const db = ctx.db<typeof schema>();
      const [current] = await db.select({ id: schema.requests.id }).from(schema.requests).where(eq(schema.requests.id, args.id));
      if (!current) throw new Error("Request nahi mili.");
      await db.delete(schema.activity).where(eq(schema.activity.requestId, args.id));
      await db.delete(schema.requests).where(eq(schema.requests.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addDonor: defineAction({
    description: "Adds a donor manually from the admin portal: name or anonymous, mobile, donation, and the area the ration is for.",
    request: z.object({
      adminToken: adminTokenField,
      name: z.string().trim().max(80).default(""),
      mobile: mobileField,
      area: z.string().trim().max(60).default(""),
      donationType: z.enum(["ration", "cash", "both"]).default("ration"),
      amount: z.number().int().min(0).max(100000000).default(0),
      packages: z.number().int().min(0).max(10000).default(0),
      note: z.string().trim().max(500).default(""),
    }).refine((v) => v.packages > 0 || v.amount > 0, "Kam az kam 1 ration package ya kuch raqam likhen."),
    response: z.object({ donor: donorOut }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.adminToken);
      const db = ctx.db<typeof schema>();
      const donorName = args.name || "Anonymous donor";
      const takenCodes = new Set((await db.select({ code: schema.donors.code }).from(schema.donors)).map((d) => d.code));
      let code = `DON-${5001 + takenCodes.size}`;
      while (takenCodes.has(code)) code = `DON-${Number(code.slice(4)) + 1}`;
      const [row] = await db.insert(schema.donors).values({
        code, name: donorName, mobile: canonicalMobile(args.mobile), cnicMasked: "",
        area: args.area, address: "", donationType: args.donationType,
        amount: args.amount, packages: args.packages, note: args.note, status: "new", isDemo: 0,
      }).returning();
      if (!row) throw new Error("Donor save nahi hua, dobara koshish karein.");
      await logActivity(ctx, null, row.id, "donor_created", `Donor ${donorName} (${code}) added (ration area: ${args.area || "where it is needed most"}). Team will contact them.`);
      ctx.invalidateQueries();
      return { donor: mapDon(row) };
    },
  }),

  updateDonorStatus: defineAction({
    description: "Updates a donor's follow-up status: contacted, collected, or thanked.",
    request: z.object({
      adminToken: adminTokenField, id: idField, status: donorStatus }),
    response: z.object({ donor: donorOut }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.adminToken);
      const db = ctx.db<typeof schema>();
      const [current] = await db.select().from(schema.donors).where(eq(schema.donors.id, args.id));
      if (!current) throw new Error("Donor nahi mila.");
      const order = ["new", "contacted", "collected", "thanked"];
      if (order.indexOf(args.status) <= order.indexOf(current.status)) {
        throw new Error("Donor ki halat sirf aagay barh sakti hai, peechay nahi.");
      }
      const [row] = await db.update(schema.donors)
        .set({ status: args.status, updatedAt: new Date() })
        .where(eq(schema.donors.id, args.id)).returning();
      if (!row) throw new Error("Donor nahi mila.");
      const label = { new: "New donor", contacted: "Team contacted donor", collected: "Donation collected", thanked: "Thank-you sent" }[args.status];
      await logActivity(ctx, null, row.id, `donor_${args.status}`, `${row.name}: ${label}.`);
      ctx.invalidateQueries();
      return { donor: mapDon(row) };
    },
  }),

  deleteDonor: defineAction({
    description: "Permanently deletes a donor record from the admin portal.",
    request: z.object({
      adminToken: adminTokenField, id: idField }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.adminToken);
      const db = ctx.db<typeof schema>();
      const [current] = await db.select({ id: schema.donors.id }).from(schema.donors).where(eq(schema.donors.id, args.id));
      if (!current) throw new Error("Donor nahi mila.");
      await db.delete(schema.activity).where(eq(schema.activity.donorId, args.id));
      await db.delete(schema.donors).where(eq(schema.donors.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  seedDemo: defineAction({
    description: "Loads clearly-labelled demo requests and donors once, only when the portal is empty, so the workflow can be tried.",
    request: z.object({
      adminToken: adminTokenField,}),
    response: z.object({ seeded: z.boolean(), requests: z.number(), donors: z.number() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.adminToken);
      const db = ctx.db<typeof schema>();
      const existing = await db.select({ id: schema.requests.id }).from(schema.requests);
      const existingDonors = await db.select({ id: schema.donors.id }).from(schema.donors);
      if (existing.length > 0 || existingDonors.length > 0) return { seeded: false, requests: 0, donors: 0 };
      const now = Date.now();
      const day = 24 * 60 * 60 * 1000;
      const demoReqs = [
        { token: "SS-9001", name: "Demo: Fatima Bibi", mobile: "0300-0000001", cnicMasked: "42101-*******-2", area: "Korangi", address: "Demo address, Korangi No. 2, Karachi", familySize: 6, urgency: "very_urgent" as const, status: "new" as const, note: "Demo request — ghar mein khana khatam hai (sample note).", daysAgo: 0 },
        { token: "SS-9002", name: "Demo: Muhammad Ramzan", mobile: "0300-0000002", cnicMasked: "42201-*******-5", area: "Orangi Town", address: "Demo address, Orangi Town Sector 11, Karachi", familySize: 4, urgency: "urgent" as const, status: "new" as const, note: "Demo request — rozgar band hai (sample note).", daysAgo: 0 },
        { token: "SS-9003", name: "Demo: Shazia Parveen", mobile: "0300-0000003", cnicMasked: "42101-*******-8", area: "Mehmoodabad", address: "Demo address, Mehmoodabad, Karachi", familySize: 5, urgency: "normal" as const, status: "called" as const, note: "Demo: call par baat ho gayi, visit tay hai.", daysAgo: 1 },
        { token: "SS-9004", name: "Demo: Abdul Sattar", mobile: "0300-0000004", cnicMasked: "42301-*******-1", area: "Lyari", address: "Demo address, Lyari, Karachi", familySize: 8, urgency: "urgent" as const, status: "visit_pending" as const, note: "Demo: call done, team visit baaki hai.", daysAgo: 2 },
        { token: "SS-9005", name: "Demo: Naseem Akhtar", mobile: "0300-0000005", cnicMasked: "42101-*******-4", area: "North Karachi", address: "Demo address, North Karachi, Karachi", familySize: 3, urgency: "normal" as const, status: "verified" as const, note: "Demo: visit mein need verify ho gayi.", daysAgo: 3 },
        { token: "SS-9006", name: "Demo: Haji Gul Muhammad", mobile: "0300-0000006", cnicMasked: "42401-*******-7", area: "Malir", address: "Demo address, Malir, Karachi", familySize: 7, urgency: "normal" as const, status: "delivered" as const, note: "Demo: ration deliver ho gaya.", daysAgo: 5 },
        { token: "SS-9007", name: "Demo: Sample Rejected", mobile: "0300-0000007", cnicMasked: "42101-*******-9", area: "Gulshan-e-Iqbal", address: "Demo address, Gulshan-e-Iqbal, Karachi", familySize: 2, urgency: "normal" as const, status: "rejected" as const, note: "Demo rejected example.", daysAgo: 4 },
        { token: "SS-9008", name: "Demo: Rukhsana Bano", mobile: "0300-0000008", cnicMasked: "42201-*******-3", area: "Landhi", address: "Demo address, Landhi, Karachi", familySize: 9, urgency: "very_urgent" as const, status: "visit_pending" as const, note: "Demo: 9 afraad, 3 packages darkaar.", daysAgo: 1 },
      ];
      for (const r of demoReqs) {
        const created = new Date(now - r.daysAgo * day);
        const [row] = await db.insert(schema.requests).values({
          token: r.token, name: r.name, mobile: r.mobile, cnicMasked: r.cnicMasked,
          area: r.area, address: r.address, familySize: r.familySize,
          packages: Math.max(1, Math.ceil(r.familySize / 4)), urgency: r.urgency,
          note: r.note, status: r.status,
          rejectReason: r.status === "rejected" ? "Demo: verification mein need sabit nahi hui." : "",
          isDemo: 1, createdAt: created, updatedAt: created,
        }).returning();
        if (row) {
          await db.insert(schema.activity).values([
            { requestId: row.id, kind: "created", text: `Request ${r.token} created (${r.area}).`, createdAt: created },
            ...(r.status !== "new"
              ? [{ requestId: row.id, kind: r.status, text: `${r.token}: ${STATUS_LABEL[r.status]}.`, createdAt: created }]
              : []),
          ]);
        }
      }
      const demoDonors = [
        { code: "DON-9001", name: "Demo: Ahmed Raza", mobile: "0300-1000001", area: "Korangi", donationType: "ration" as const, amount: 0, packages: 20, status: "new" as const, note: "Demo donor — team rabta karegi.", daysAgo: 0 },
        { code: "DON-9002", name: "Anonymous donor (Demo)", mobile: "0300-1000002", area: "Where it is needed most", donationType: "cash" as const, amount: 50000, packages: 0, status: "contacted" as const, note: "Demo donor — call ho gayi.", daysAgo: 1 },
        { code: "DON-9003", name: "Demo: Bilal Traders", mobile: "0300-1000003", area: "Orangi Town", donationType: "both" as const, amount: 100000, packages: 50, status: "collected" as const, note: "Demo donor — donation collect ho gaya.", daysAgo: 3 },
        { code: "DON-9004", name: "Demo: Maryam Foundation", mobile: "0300-1000004", area: "Lyari", donationType: "ration" as const, amount: 0, packages: 100, status: "thanked" as const, note: "Demo donor — shukriya bhej diya.", daysAgo: 6 },
      ];
      for (const d of demoDonors) {
        const created = new Date(now - d.daysAgo * day);
        const [row] = await db.insert(schema.donors).values({
          code: d.code, name: d.name, mobile: d.mobile, cnicMasked: "", area: d.area,
          address: "", donationType: d.donationType, amount: d.amount,
          packages: d.packages, note: d.note, status: d.status, isDemo: 1,
          createdAt: created, updatedAt: created,
        }).returning();
        if (row) await db.insert(schema.activity).values({
          donorId: row.id, kind: "donor_created",
          text: `Donor ${d.name} (${d.code}) added (ration area: ${d.area}). Team will contact them.`, createdAt: created,
        });
      }
      ctx.invalidateQueries();
      return { seeded: true, requests: demoReqs.length, donors: demoDonors.length };
    },
  }),

  clearDemo: defineAction({
    description: "Removes all demo-labelled requests and donors, keeping real records entered by the admin.",
    request: z.object({
      adminToken: adminTokenField,}),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.adminToken);
      const db = ctx.db<typeof schema>();
      const demoReqs = await db.select().from(schema.requests).where(eq(schema.requests.isDemo, 1)).orderBy(asc(schema.requests.id));
      for (const r of demoReqs) await db.delete(schema.activity).where(eq(schema.activity.requestId, r.id));
      const demoDons = await db.select().from(schema.donors).where(eq(schema.donors.isDemo, 1));
      for (const d of demoDons) await db.delete(schema.activity).where(eq(schema.activity.donorId, d.id));
      await db.delete(schema.requests).where(eq(schema.requests.isDemo, 1));
      await db.delete(schema.donors).where(eq(schema.donors.isDemo, 1));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
  publicStats: defineAction({
    description: "Public aggregate counts for the client home page; no personal data.",
    request: z.object({}),
    response: z.object({ deliveredPackages: z.number(), familiesHelped: z.number(), activeRequests: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const reqs = await db.select().from(schema.requests);
      const delivered = reqs.filter((r) => r.status === "delivered" && r.isDemo === 0);
      return {
        deliveredPackages: delivered.reduce((a, r) => a + r.packages, 0),
        familiesHelped: delivered.length,
        activeRequests: reqs.filter((r) => r.isDemo === 0 && !["delivered", "rejected", "cancelled"].includes(r.status)).length,
      };
    },
  }),

  submitRequest: defineAction({
    description: "Public client ration request submission; creates a New request in the admin portal and returns its token. Never lists other people's data.",
    request: z.object({
      name: z.string().trim().min(2).max(80),
      mobile: mobileField,
      cnic: z.string().trim().regex(CNIC_RE, "Sahi CNIC likhen, masalan 42101-1234567-1."),
      area: z.string().trim().min(2).max(60),
      address: z.string().trim().min(5).max(200),
      familySize: z.number().int().min(1).max(30),
      urgency: z.enum(["normal", "urgent", "very_urgent"]).default("normal"),
      note: z.string().trim().max(500).default(""),
      website: z.string().max(100).default(""),
    }),
    response: z.object({
      ok: z.boolean(), token: z.string(), secret: z.string(), packages: z.number(), error: z.string(), alreadyActive: z.boolean(),
    }),
    async handler(ctx, args) {
      if (args.website) return { ok: false, token: "", secret: "", packages: 0, error: "Request qabool nahi hui.", alreadyActive: false };
      const db = ctx.db<typeof schema>();
      const mobile = digits(args.mobile);
      const since = new Date(Date.now() - 60 * 60 * 1000);
      const recent = await db.select().from(schema.submissionLog)
        .where(and(eq(schema.submissionLog.mobile, mobile), gt(schema.submissionLog.createdAt, since)));
      if (recent.length >= 3) {
        return { ok: false, token: "", secret: "", packages: 0, error: "Bohot zyada requests bhej di gayi hain. Kuch dair baad koshish karein. / Too many submissions, please wait.", alreadyActive: false };
      }
      // Flood cap across all numbers, so rotating mobiles cannot bury the
      // register in bot submissions.
      const recentAll = await db.select({ id: schema.submissionLog.id }).from(schema.submissionLog)
        .where(gt(schema.submissionLog.createdAt, since));
      if (recentAll.length >= 60) {
        return { ok: false, token: "", secret: "", packages: 0, error: "Is waqt bohot zyada requests aa rahi hain. Kuch dair baad koshish karein. / Too many submissions right now, please wait.", alreadyActive: false };
      }
      // One active request per family: matched on mobile digits OR CNIC
      // digits, so reformatting either number cannot open a second one.
      const cnicDigits = digits(args.cnic);
      const all = await db.select().from(schema.requests);
      const active = all.find((r) => !["delivered", "rejected", "cancelled"].includes(r.status)
        && (digits(r.mobile) === mobile || (cnicDigits !== "" && digits(r.cnic) === cnicDigits)));
      if (active) {
        return { ok: false, token: "", secret: "", packages: 0, error: "Is mobile number par ek request pehle se chal rahi hai. Jab tak woh khatam na ho, dusri request nahi ho sakti. / A request is already active for this mobile number.", alreadyActive: true };
      }
      const existing = await db.select({ id: schema.requests.id }).from(schema.requests);
      let token = `SS-${3001 + existing.length}`;
      const taken = new Set((await db.select({ token: schema.requests.token }).from(schema.requests)).map((r) => r.token));
      while (taken.has(token)) token = `SS-${Number(token.slice(3)) + 1}`;
      const packages = Math.max(1, Math.ceil(args.familySize / 4));
      const secret = crypto.randomUUID();
      const [row] = await db.insert(schema.requests).values({
        token, clientSecretHash: await sha256(`client:${secret}`),
        name: args.name, mobile: canonicalMobile(args.mobile), cnicMasked: maskCnic(args.cnic), cnic: formatCnic(args.cnic),
        area: args.area, address: args.address, familySize: args.familySize, packages,
        urgency: args.urgency, note: args.note, status: "new", isDemo: 0,
      }).returning();
      if (!row) return { ok: false, token: "", secret: "", packages: 0, error: "Request save nahi hui, dobara koshish karein.", alreadyActive: false };
      await db.insert(schema.submissionLog).values({ mobile, kind: "request" });
      await logActivity(ctx, row.id, null, "created", `Request ${token} created (${args.area}, ${packages} package${packages > 1 ? "s" : ""}).`);
      ctx.invalidateQueries();
      return { ok: true, token, secret, packages, error: "", alreadyActive: false };
    },
  }),

  clientRequestStatus: defineAction({
    description: "Returns the status of the client's own request when token and mobile match.",
    request: z.object({ token: z.string().trim().regex(/^SS-\d{1,10}$/), mobile: mobileField, secret: z.string().max(80).default("") }),
    response: z.object({ found: z.boolean(), status: z.string(), token: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.requests)
        .where(eq(schema.requests.token, args.token));
      if (!row || digits(row.mobile) !== digits(args.mobile) || !row.clientSecretHash
        || !timingSafeEqualStr(row.clientSecretHash, await sha256(`client:${args.secret}`))) {
        return { found: false, status: "", token: "" };
      }
      return { found: true, status: row.status, token: row.token };
    },
  }),

  cancelClientRequest: defineAction({
    description: "Cancels the client's own active request when token and mobile match, recording the reason.",
    request: z.object({
      token: z.string().trim().regex(/^SS-\d{1,10}$/), mobile: mobileField,
      secret: z.string().max(80).default(""),
      reason: z.string().trim().min(1).max(500),
    }),
    response: z.object({ ok: z.boolean(), error: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.requests)
        .where(eq(schema.requests.token, args.token));
      if (!row || digits(row.mobile) !== digits(args.mobile) || !row.clientSecretHash
        || !timingSafeEqualStr(row.clientSecretHash, await sha256(`client:${args.secret}`))) {
        return { ok: false, error: "Request nahi mili." };
      }
      if (["delivered", "rejected", "cancelled"].includes(row.status)) {
        return { ok: false, error: "Ye request pehle hi khatam ho chuki hai." };
      }
      await db.update(schema.requests)
        .set({ status: "cancelled", updatedAt: new Date() })
        .where(eq(schema.requests.id, row.id));
      await logActivity(ctx, row.id, null, "cancelled", `${row.token}: Cancelled — ${args.reason}`);
      ctx.invalidateQueries();
      return { ok: true, error: "" };
    },
  }),

  submitDonation: defineAction({
    description: "Public client donation submission; creates a donor in the admin portal and returns its donation code. Never lists other people's data.",
    request: z.object({
      name: z.string().trim().max(80).default(""),
      anonymous: z.boolean().default(false),
      mobile: mobileField,
      area: z.string().trim().max(60).default("Where it is needed most"),
      packages: z.number().int().min(0).max(10000).default(0),
      amount: z.number().int().min(0).max(100000000).default(0),
      website: z.string().max(100).default(""),
    }),
    response: z.object({ ok: z.boolean(), code: z.string(), error: z.string() }),
    async handler(ctx, args) {
      if (args.website) return { ok: false, code: "", error: "Donation qabool nahi hui." };
      if (args.packages <= 0 && args.amount <= 0) {
        return { ok: false, code: "", error: "Kam az kam 1 ration package ya kuch raqam likhen." };
      }
      const db = ctx.db<typeof schema>();
      const mobile = digits(args.mobile);
      const since = new Date(Date.now() - 60 * 60 * 1000);
      const recent = await db.select().from(schema.submissionLog)
        .where(and(eq(schema.submissionLog.mobile, mobile), gt(schema.submissionLog.createdAt, since)));
      if (recent.length >= 3) {
        return { ok: false, code: "", error: "Bohot zyada submissions ho gayi hain. Kuch dair baad koshish karein. / Too many submissions, please wait." };
      }
      const recentAll = await db.select({ id: schema.submissionLog.id }).from(schema.submissionLog)
        .where(gt(schema.submissionLog.createdAt, since));
      if (recentAll.length >= 60) {
        return { ok: false, code: "", error: "Is waqt bohot zyada submissions aa rahi hain. Kuch dair baad koshish karein. / Too many submissions right now, please wait." };
      }
      // Exact-duplicate block: the same mobile pledging the same packages
      // and amount again within 15 minutes is a double-submit, not a new
      // donation.
      const dupSince = Date.now() - 15 * 60 * 1000;
      const sameMobile = await db.select().from(schema.donors);
      const duplicate = sameMobile.find((d) => digits(d.mobile) === mobile
        && d.packages === args.packages && d.amount === args.amount
        && d.createdAt.getTime() >= dupSince);
      if (duplicate) {
        return { ok: false, code: "", error: "Ye donation pehle se mil chuki hai. Team jald rabta karegi. / This donation was already received." };
      }
      const donorName = args.anonymous || !args.name ? "Anonymous donor" : args.name;
      const existing = await db.select({ code: schema.donors.code }).from(schema.donors);
      const taken = new Set(existing.map((d) => d.code));
      let code = `DON-${3001 + existing.length}`;
      while (taken.has(code)) code = `DON-${Number(code.slice(4)) + 1}`;
      const donationType = args.packages > 0 && args.amount > 0 ? "both" as const : args.amount > 0 ? "cash" as const : "ration" as const;
      const [row] = await db.insert(schema.donors).values({
        code, name: donorName, mobile: canonicalMobile(args.mobile), cnicMasked: "", area: args.area, address: "",
        donationType, amount: args.amount, packages: args.packages, note: "", status: "new", isDemo: 0,
      }).returning();
      if (!row) return { ok: false, code: "", error: "Donation save nahi hui, dobara koshish karein." };
      await db.insert(schema.submissionLog).values({ mobile, kind: "donation" });
      await logActivity(ctx, null, row.id, "donor_created", `Donor ${donorName} (${code}) added (ration area: ${args.area}). Team will contact them.`);
      ctx.invalidateQueries();
      return { ok: true, code, error: "" };
    },
  }),

  importClientRequest: defineAction({
    description: "Owner/agent-only sync import: creates a New ration request with the exact token issued on the client slip, idempotent by token.",
    request: z.object({
      adminToken: adminTokenField,
      token: z.string().trim().regex(/^SS-\d+$/, "Token SS- number ki shakal mein hona chahiye."),
      name: z.string().trim().min(2).max(80),
      mobile: mobileField,
      cnic: optionalCnicField,
      area: z.string().trim().min(2).max(60),
      address: z.string().trim().min(5).max(200),
      familySize: z.number().int().min(1).max(30),
      packages: z.number().int().min(1).max(1000),
      urgency: z.enum(["normal", "urgent", "very_urgent"]).default("normal"),
      note: z.string().trim().max(500).default(""),
      createdAt: z.string().trim().max(40).optional(),
    }),
    response: z.object({ ok: z.boolean(), created: z.boolean(), replacedDemo: z.boolean(), request: requestOut }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.adminToken);
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.requests)
        .where(eq(schema.requests.token, args.token));
      let replacedDemo = false;
      if (existing && existing.isDemo === 1) {
        await db.delete(schema.activity).where(eq(schema.activity.requestId, existing.id));
        await db.delete(schema.requests).where(eq(schema.requests.id, existing.id));
        replacedDemo = true;
      } else if (existing) {
        if (digits(existing.mobile) !== digits(args.mobile)) {
          throw new Error(`Token ${args.token} pehle se ek aur asal request par hai (${existing.name}). Client request import nahi hui — pehle ye takrao hal karein.`);
        }
        const fullCnic = formatCnic(args.cnic);
        if (fullCnic && existing.cnic !== fullCnic) {
          const [updated] = await db.update(schema.requests)
            .set({ cnic: fullCnic, cnicMasked: maskCnic(args.cnic), updatedAt: new Date() })
            .where(eq(schema.requests.id, existing.id)).returning();
          if (updated) {
            ctx.invalidateQueries();
            return { ok: true, created: false, replacedDemo: false, request: mapReq(updated, true) };
          }
        }
        return { ok: true, created: false, replacedDemo: false, request: mapReq(existing, true) };
      }
      let createdAt = new Date();
      if (args.createdAt) {
        const parsed = new Date(args.createdAt);
        if (Number.isNaN(parsed.getTime())
          || parsed.getTime() > Date.now() + 24 * 60 * 60 * 1000
          || parsed.getTime() < Date.now() - 5 * 365 * 24 * 60 * 60 * 1000) {
          throw new Error("createdAt sahi date/time nahi hai.");
        }
        createdAt = parsed;
      }
      let row: ReqRow | undefined;
      try {
        [row] = await db.insert(schema.requests).values({
          token: args.token,
          name: args.name, mobile: canonicalMobile(args.mobile), cnicMasked: maskCnic(args.cnic), cnic: formatCnic(args.cnic),
          area: args.area, address: args.address, familySize: args.familySize,
          packages: args.packages, urgency: args.urgency, note: args.note,
          status: "new", isDemo: 0, createdAt, updatedAt: createdAt,
        }).returning();
      } catch {
        const [raced] = await db.select().from(schema.requests)
          .where(eq(schema.requests.token, args.token));
        if (raced) return { ok: true, created: false, replacedDemo, request: mapReq(raced, true) };
        throw new Error("Request import nahi hui, dobara koshish karein.");
      }
      if (!row) throw new Error("Request import nahi hui, dobara koshish karein.");
      await db.insert(schema.activity).values({
        requestId: row.id, kind: "created",
        text: `Request ${args.token} received from Client Portal (${args.area}, ${args.packages} package${args.packages > 1 ? "s" : ""}).`,
        createdAt,
      });
      ctx.invalidateQueries();
      return { ok: true, created: true, replacedDemo, request: mapReq(row, true) };
    },
  }),

  importClientDonation: defineAction({
    description: "Owner/agent-only sync import: creates a donor with the exact donation code issued on the client slip, idempotent by code.",
    request: z.object({
      adminToken: adminTokenField,
      code: z.string().trim().regex(/^DON-\d+$/, "Donation code DON- number ki shakal mein hona chahiye."),
      name: z.string().trim().max(80).default(""),
      anonymous: z.boolean().default(false),
      mobile: mobileField,
      area: z.string().trim().max(60).default("Where it is needed most"),
      packages: z.number().int().min(0).max(10000).default(0),
      amount: z.number().int().min(0).max(100000000).default(0),
      createdAt: z.string().trim().max(40).optional(),
    }),
    response: z.object({ ok: z.boolean(), created: z.boolean(), replacedDemo: z.boolean(), donor: donorOut }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.adminToken);
      if (args.packages <= 0 && args.amount <= 0) {
        throw new Error("Kam az kam 1 ration package ya kuch raqam honi chahiye.");
      }
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.donors)
        .where(eq(schema.donors.code, args.code));
      let replacedDemo = false;
      if (existing && existing.isDemo === 1) {
        await db.delete(schema.activity).where(eq(schema.activity.donorId, existing.id));
        await db.delete(schema.donors).where(eq(schema.donors.id, existing.id));
        replacedDemo = true;
      } else if (existing) {
        if (digits(existing.mobile) !== digits(args.mobile)) {
          throw new Error(`Donation code ${args.code} pehle se ek aur asal donor par hai (${existing.name}). Client donation import nahi hui — pehle ye takrao hal karein.`);
        }
        return { ok: true, created: false, replacedDemo: false, donor: mapDon(existing) };
      }
      let createdAt = new Date();
      if (args.createdAt) {
        const parsed = new Date(args.createdAt);
        if (Number.isNaN(parsed.getTime())
          || parsed.getTime() > Date.now() + 24 * 60 * 60 * 1000
          || parsed.getTime() < Date.now() - 5 * 365 * 24 * 60 * 60 * 1000) {
          throw new Error("createdAt sahi date/time nahi hai.");
        }
        createdAt = parsed;
      }
      const donorName = args.anonymous || !args.name ? "Anonymous donor" : args.name;
      const area = args.area || "Where it is needed most";
      const donationType = args.packages > 0 && args.amount > 0 ? "both" as const : args.amount > 0 ? "cash" as const : "ration" as const;
      const [row] = await db.insert(schema.donors).values({
        code: args.code, name: donorName, mobile: canonicalMobile(args.mobile), cnicMasked: "",
        area, address: "", donationType, amount: args.amount,
        packages: args.packages, note: "", status: "new", isDemo: 0,
        createdAt, updatedAt: createdAt,
      }).returning();
      if (!row) throw new Error("Donation import nahi hui, dobara koshish karein.");
      await db.insert(schema.activity).values({
        donorId: row.id, kind: "donor_created",
        text: `Donor ${donorName} (${args.code}) received from Client Portal (ration area: ${area}). Team will contact them.`,
        createdAt,
      });
      ctx.invalidateQueries();
      return { ok: true, created: true, replacedDemo, donor: mapDon(row) };
    },
  }),

  authStatus: defineAction({
    description: "Tells the portal whether the admin account is set up yet and whether the given session token is still logged in.",
    request: z.object({ adminToken: adminTokenField }),
    response: z.object({ setupDone: z.boolean(), loggedIn: z.boolean(), email: z.string() }),
    async handler(ctx, args) {
      const account = await getAdminAccount(ctx);
      const loggedIn = !!account && (await sessionValid(ctx, args.adminToken));
      return { setupDone: !!account, loggedIn, email: loggedIn && account ? account.email : "" };
    },
  }),

  setupAdmin: defineAction({
    description: "One-time first setup: creates the admin email + password account (password stored hashed) and logs in. Refused once an account exists.",
    request: z.object({
      email: z.string().trim().toLowerCase().email("Sahi email likhen. / Enter a valid email.").max(120),
      password: z.string()
        .min(10, "Password kam az kam 10 characters ka ho, harf aur number dono ke saath. / Password must be at least 10 characters with letters and numbers.")
        .max(128)
        .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v),
          "Password mein harf aur number dono hon. / Password must contain both letters and numbers."),
    }),
    response: z.object({ ok: z.boolean(), token: z.string(), error: z.string() }),
    async handler(ctx, args) {
      // First-time setup is owner-only: whoever opens the portal first must
      // not be able to claim the sole admin account. Abdullah opens it from
      // his own Muse (verified owner) and creates his email + password.
      if (ctx.viewer?.isOwner !== true) {
        return { ok: false, token: "", error: "Setup sirf owner kar sakta hai. Abdullah, portal apne Muse se khol kar email/password banayein. / Only the owner can do the first setup." };
      }
      if (await getAdminAccount(ctx)) {
        return { ok: false, token: "", error: "Admin account pehle se bana hua hai, login karein. / An admin account already exists, please log in." };
      }
      const db = ctx.db<typeof schema>();
      await db.delete(schema.adminSessions);
      await db.delete(schema.authAttempts);
      await db.delete(schema.adminAuth);
      await db.insert(schema.adminAuth).values({
        id: 1, pinHash: "", email: args.email, passwordHash: await hashPassword(args.password),
      });
      const token = await createSession(ctx);
      ctx.invalidateQueries();
      return { ok: true, token, error: "" };
    },
  }),

  login: defineAction({
    description: "Logs the admin in with email + password; wrong credentials are rejected and repeated failures are rate-limited.",
    request: z.object({
      email: z.string().trim().toLowerCase().max(120),
      password: z.string().min(1).max(128),
    }),
    response: z.object({ ok: z.boolean(), token: z.string(), error: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // Lockout: 5 failures within 30 minutes (counted since the last
      // successful login) locks further attempts until they age out.
      // Blocked attempts are not recorded, so the lock cannot be extended
      // forever against the real admin.
      await db.delete(schema.authAttempts)
        .where(lt(schema.authAttempts.createdAt, new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)));
      const attempts = await db.select().from(schema.authAttempts)
        .orderBy(desc(schema.authAttempts.createdAt)).limit(50);
      const since = Date.now() - 30 * 60 * 1000;
      let failures = 0;
      for (const a of attempts) {
        if (a.success === 1) break;
        if (a.createdAt.getTime() >= since) failures++;
      }
      if (failures >= 5) {
        return { ok: false, token: "", error: "Bohot zyada ghalat koshishen ho gayi hain. 30 minute baad dobara koshish karein. / Too many wrong attempts. Try again in 30 minutes." };
      }
      const account = await getAdminAccount(ctx);
      // Always run the full password verification — against a dummy hash
      // when the email does not match — and always answer with the same
      // generic error, so nothing reveals whether the email exists.
      const emailMatches = !!account && account.email === args.email;
      const passwordOk = await verifyPassword(
        args.password, emailMatches && account ? account.passwordHash : DUMMY_PASSWORD_HASH);
      const ok = emailMatches && passwordOk;
      await db.insert(schema.authAttempts).values({ success: ok ? 1 : 0 });
      if (!ok || !account) {
        return { ok: false, token: "", error: "Email ya password ghalat hai. / Incorrect email or password." };
      }
      // Transparently upgrade an older, weaker password hash.
      const storedIterations = Number(account.passwordHash.split("$")[1] ?? 0);
      if (storedIterations < PBKDF2_ITERATIONS) {
        await db.update(schema.adminAuth)
          .set({ passwordHash: await hashPassword(args.password) })
          .where(eq(schema.adminAuth.id, 1));
      }
      const token = await createSession(ctx);
      ctx.invalidateQueries();
      return { ok: true, token, error: "" };
    },
  }),

  logout: defineAction({
    description: "Logs the admin out by deleting the current session.",
    request: z.object({ adminToken: adminTokenField }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      if (args.adminToken) {
        const db = ctx.db<typeof schema>();
        await db.delete(schema.adminSessions)
          .where(eq(schema.adminSessions.tokenHash, await sha256(`session:${args.adminToken}`)));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  resetAdminAccount: defineAction({
    description: "Owner-only recovery: clears the admin email/password account and all sessions so a fresh setup can be done (e.g. forgotten password).",
    request: z.object({}),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      await db.delete(schema.adminSessions);
      await db.delete(schema.adminAuth);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
