// Safar Saathi Client Portal actions.
//
// Architecture (2026-12-30): cross-Space calls to the Admin Portal do not
// work live — Abdullah's real browser showed HTTP 503 "no daemon route
// configured" from the server forward and the browser same-origin fetch
// also failed. So submissions are stored in THIS Space's database, token /
// donation code are generated here, and the slip shows immediately.
// Owner/agent-only sync actions (listUnsyncedSubmissions /
// markSubmissionsSynced) expose unsynced rows so Takken can copy them into
// the Admin Portal with the same token/code. No fake success: a token/code
// is returned only after the row is saved.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, eq, gt, inArray, lt, notInArray } from "drizzle-orm";
import * as schema from "./schema";

const COOLDOWN_MS = 20_000;
const MAX_PER_HOUR = 5;
const MAX_PER_DAY = 10;
// Global flood cap: even with rotating mobile numbers, bots cannot push
// more than this many submissions per hour into the database.
const GLOBAL_MAX_PER_HOUR = 100;
const MIN_FORM_AGE_MS = 2_500;
// Failed status/cancel lookups (wrong secret) lock that token+mobile pair
// for the rest of the hour, so the secret cannot be brute-forced.
const MAX_FAILED_LOOKUPS_PER_HOUR = 10;
// An identical donation re-sent inside this window (double-click / retry)
// returns the same code instead of creating a duplicate row.
const DONATION_DEDUPE_MS = 120_000;
const FINAL_STATUSES = ["delivered", "rejected", "cancelled"] as const;

// Areas are a fixed list in the UI, so the server only accepts those exact
// values — no free-text area can be injected through the API.
const AREAS = ["Lyari", "Korangi", "Orangi Town", "Landhi", "Malir", "Gulshan-e-Iqbal"] as const;
const areaField = z.enum(AREAS);
const donationAreaField = z.enum([...AREAS, "Where it is needed most"] as const);

// No markup, control characters or links in free-text fields: stored text
// is shown in the Admin Portal, so it must never carry HTML/script/URLs.
const UNSAFE_TEXT = /[<>\u0000-\u0008\u000b-\u001f\u007f]|https?:\/\/|www\./i;
function cleanText(min: number, max: number) {
  return z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine((v) => !UNSAFE_TEXT.test(v), "invalid_text");
}
// A real person's name: has letters, no digits.
const nameField = cleanText(2, 80).refine(
  (v) => /\p{L}/u.test(v) && !/\d/.test(v),
  "invalid_name",
);
const donorNameField = cleanText(0, 80)
  .default("")
  .refine((v) => v === "" || (/\p{L}/u.test(v) && !/\d/.test(v)), "invalid_name");

const mobileField = z
  .string()
  .trim()
  .regex(/^03\d{2}-?\d{7}$/, "mobile")
  .refine((v) => {
    const subscriber = v.replace(/\D/g, "").slice(4);
    return !/^(\d)\1{6}$/.test(subscriber) && subscriber !== "1234567" && subscriber !== "7654321";
  }, "mobile");
const cnicField = z
  .string()
  .trim()
  .regex(/^\d{5}-?\d{7}-?\d$/, "cnic")
  .refine((v) => {
    const digits = v.replace(/\D/g, "");
    // First CNIC digit is the region code (1-8); reject 0/9 and fakes
    // like 11111-1111111-1.
    return /^[1-8]/.test(digits) && !/^(\d)\1{12}$/.test(digits);
  }, "cnic");
// Status/cancel: token format is strict and the secret must be the exact
// UUID issued at submit time — the token alone reveals nothing.
const tokenField = z
  .string()
  .trim()
  .regex(/^SS-\d{4,8}$/i, "token");
const secretField = z
  .string()
  .trim()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "secret");
const honeypotField = z.string().max(100).default("");
const formAgeField = z.number().int().min(0).max(86_400_000).default(60_000);
const interactionsField = z.number().int().min(0).max(1000).default(0);

const submitResult = z.object({
  ok: z.boolean(),
  reference: z.string(),
  secret: z.string(),
  packages: z.number(),
  alreadyActive: z.boolean(),
  errorCode: z.string(),
  adminMessage: z.string(),
  definitiveFailure: z.boolean(),
});

type SubmitResult = z.infer<typeof submitResult>;

function fail(errorCode: string, extra: Partial<SubmitResult> = {}): SubmitResult {
  return {
    ok: false,
    reference: "",
    secret: "",
    packages: 0,
    alreadyActive: false,
    errorCode,
    adminMessage: "",
    definitiveFailure: true,
    ...extra,
  };
}

function normalizeMobile(mobile: string): string {
  return mobile.includes("-") ? mobile : `${mobile.slice(0, 4)}-${mobile.slice(4)}`;
}

function normalizeCnic(cnic: string): string {
  const d = cnic.replace(/\D/g, "");
  return `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}`;
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function checkRateLimit(
  ctx: Ctx,
  mobile: string,
  kind: "request" | "donation",
): Promise<string | null> {
  const db = ctx.db<typeof schema>();
  const mobileHash = await sha256(`safar-client:${mobile.replace(/\D/g, "")}`);
  const now = Date.now();
  await db
    .delete(schema.submitAttempts)
    .where(lt(schema.submitAttempts.createdAt, new Date(now - 24 * 60 * 60 * 1000)));
  const dayAgo = new Date(now - 24 * 60 * 60 * 1000);
  const hourAgo = new Date(now - 60 * 60 * 1000);
  const recentDay = await db
    .select({ createdAt: schema.submitAttempts.createdAt })
    .from(schema.submitAttempts)
    .where(
      and(eq(schema.submitAttempts.mobileHash, mobileHash), gt(schema.submitAttempts.createdAt, dayAgo)),
    );
  if (recentDay.length >= MAX_PER_DAY) return "rate_limited";
  const recentHour = recentDay.filter((row) => row.createdAt.getTime() > hourAgo.getTime());
  if (recentHour.length >= MAX_PER_HOUR) return "rate_limited";
  const last = recentHour.reduce((max, row) => Math.max(max, row.createdAt.getTime()), 0);
  if (last && now - last < COOLDOWN_MS) return "cooldown";
  // Global cap across all numbers: rotating fake mobiles cannot flood.
  const globalHour = await db
    .select({ id: schema.submitAttempts.id })
    .from(schema.submitAttempts)
    .where(
      and(
        inArray(schema.submitAttempts.kind, ["request", "donation"]),
        gt(schema.submitAttempts.createdAt, hourAgo),
      ),
    );
  if (globalHour.length >= GLOBAL_MAX_PER_HOUR) return "rate_limited";
  await db.insert(schema.submitAttempts).values({ mobileHash, kind });
  return null;
}

/** Constant-time string compare so secret checks leak no timing signal. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function lookupKeyHash(token: string, mobile: string): Promise<string> {
  return sha256(`safar-lookup:${token.toUpperCase()}:${mobile.replace(/\D/g, "")}`);
}

async function lookupBlocked(ctx: Ctx, token: string, mobile: string): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  const keyHash = await lookupKeyHash(token, mobile);
  const failed = await db
    .select({ id: schema.submitAttempts.id })
    .from(schema.submitAttempts)
    .where(
      and(
        eq(schema.submitAttempts.mobileHash, keyHash),
        gt(schema.submitAttempts.createdAt, new Date(Date.now() - 60 * 60 * 1000)),
      ),
    );
  return failed.length >= MAX_FAILED_LOOKUPS_PER_HOUR;
}

async function recordLookupFailure(
  ctx: Ctx,
  token: string,
  mobile: string,
  kind: "status" | "cancel",
): Promise<void> {
  const db = ctx.db<typeof schema>();
  // Bound the log itself: a flood of rotating fake tokens cannot grow the
  // attempts table without limit.
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const recent = await db
    .select({ id: schema.submitAttempts.id })
    .from(schema.submitAttempts)
    .where(gt(schema.submitAttempts.createdAt, hourAgo));
  if (recent.length >= 1000) return;
  const keyHash = await lookupKeyHash(token, mobile);
  await db.insert(schema.submitAttempts).values({ mobileHash: keyHash, kind });
}

/**
 * Finds the client's own request only when token + mobile + secret all
 * match. Secrets are stored as SHA-256 hashes; a legacy plaintext secret
 * still matches once and is upgraded to its hash on the spot.
 */
async function findOwnRequest(ctx: Ctx, token: string, mobile: string, secret: string) {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select({
      id: schema.requests.id,
      status: schema.requests.status,
      secret: schema.requests.secret,
    })
    .from(schema.requests)
    .where(
      and(
        eq(schema.requests.token, token.toUpperCase()),
        eq(schema.requests.mobile, normalizeMobile(mobile)),
      ),
    );
  const row = rows[0];
  if (!row) return null;
  const secretHash = await sha256(secret);
  if (safeEqual(row.secret, secretHash)) return row;
  if (safeEqual(row.secret, secret)) {
    await db
      .update(schema.requests)
      .set({ secret: secretHash, updatedAt: new Date() })
      .where(eq(schema.requests.id, row.id));
    return row;
  }
  return null;
}

/**
 * Sync actions are owner-only: require a verified viewer with
 * isOwner === true (the owner, or their Muse acting for them). Null or
 * non-owner viewers (signed-out guests, peers) are denied.
 */
function isBlockedViewer(ctx: Ctx): boolean {
  return ctx.viewer?.isOwner !== true;
}

let statsCache: {
  at: number;
  value: { ok: boolean; deliveredPackages: number; familiesHelped: number; activeRequests: number };
} | null = null;

const syncRequestRow = z.object({
  id: z.number(),
  token: z.string(),
  name: z.string(),
  mobile: z.string(),
  cnic: z.string(),
  area: z.string(),
  address: z.string(),
  familySize: z.number(),
  urgency: z.string(),
  note: z.string(),
  packages: z.number(),
  status: z.string(),
  cancelReason: z.string(),
  synced: z.boolean(),
  createdAt: z.string(),
});

const syncDonationRow = z.object({
  id: z.number(),
  code: z.string(),
  name: z.string(),
  anonymous: z.boolean(),
  mobile: z.string(),
  area: z.string(),
  packages: z.number(),
  amount: z.number(),
  synced: z.boolean(),
  createdAt: z.string(),
});

export const Actions = {
  submitRequest: defineAction({
    description:
      "Saves a client's ration request in this portal and returns its SS token and private secret for status/cancel.",
    request: z.object({
      name: nameField,
      mobile: mobileField,
      cnic: cnicField,
      area: areaField,
      address: cleanText(5, 200),
      familySize: z.number().int().min(1).max(30),
      urgency: z.enum(["normal", "urgent", "very_urgent"]).default("normal"),
      note: cleanText(0, 500).default(""),
      website: honeypotField,
      formAgeMs: formAgeField,
      interactions: interactionsField,
    }),
    response: submitResult,
    async handler(ctx, args): Promise<SubmitResult> {
      if (args.website) return fail("honeypot");
      if (args.formAgeMs < MIN_FORM_AGE_MS && args.interactions < 2) return fail("too_fast");
      const db = ctx.db<typeof schema>();
      const mobile = normalizeMobile(args.mobile);
      const cnic = normalizeCnic(args.cnic);
      // One active request per mobile AND per CNIC: changing the phone
      // number cannot create a second active request for the same person.
      const active = await db
        .select({ id: schema.requests.id, mobile: schema.requests.mobile, cnic: schema.requests.cnic })
        .from(schema.requests)
        .where(notInArray(schema.requests.status, [...FINAL_STATUSES]));
      const duplicate = active.some(
        (row) => row.mobile === mobile || normalizeCnic(row.cnic) === cnic,
      );
      if (duplicate) return fail("admin_rejected", { alreadyActive: true });
      const limited = await checkRateLimit(ctx, mobile, "request");
      if (limited) return fail(limited);
      const packages = Math.max(1, Math.ceil(args.familySize / 4));
      const secret = crypto.randomUUID();
      const inserted = await db
        .insert(schema.requests)
        .values({
          token: `PENDING-${crypto.randomUUID()}`,
          // Only the hash is stored; the plain secret goes to the client
          // once and is never kept server-side or synced to Admin.
          secret: await sha256(secret),
          name: args.name,
          mobile,
          cnic,
          area: args.area,
          address: args.address,
          familySize: args.familySize,
          urgency: args.urgency,
          note: args.note,
          packages,
          status: "new",
        })
        .returning({ id: schema.requests.id });
      const row = inserted[0];
      if (!row) return fail("admin_bad_response");
      const token = `SS-${1000 + row.id}`;
      await db
        .update(schema.requests)
        .set({ token, updatedAt: new Date() })
        .where(eq(schema.requests.id, row.id));
      const saved = await db
        .select({ id: schema.requests.id })
        .from(schema.requests)
        .where(eq(schema.requests.token, token));
      if (saved.length === 0) return fail("admin_bad_response");
      return {
        ok: true,
        reference: token,
        secret,
        packages,
        alreadyActive: false,
        errorCode: "",
        adminMessage: "",
        definitiveFailure: false,
      };
    },
  }),

  submitDonation: defineAction({
    description:
      "Saves a donor's ration donation pledge in this portal and returns its DON donation code.",
    request: z.object({
      name: donorNameField,
      anonymous: z.boolean().default(false),
      mobile: mobileField,
      area: donationAreaField,
      packages: z.number().int().min(0).max(1_000).default(0),
      amount: z.number().int().min(0).max(10_000_000).default(0),
      website: honeypotField,
      formAgeMs: formAgeField,
      interactions: interactionsField,
    }),
    response: submitResult,
    async handler(ctx, args): Promise<SubmitResult> {
      if (args.website) return fail("honeypot");
      if (args.formAgeMs < MIN_FORM_AGE_MS && args.interactions < 2) return fail("too_fast");
      if (args.packages <= 0 && args.amount <= 0) return fail("validation");
      const db = ctx.db<typeof schema>();
      const mobile = normalizeMobile(args.mobile);
      // Double-click / retry guard: the identical pledge re-sent within
      // two minutes returns the original code, never a duplicate row.
      const donorName = args.anonymous ? "" : args.name;
      const recentDonations = await db
        .select()
        .from(schema.donations)
        .where(
          and(
            eq(schema.donations.mobile, mobile),
            gt(schema.donations.createdAt, new Date(Date.now() - DONATION_DEDUPE_MS)),
          ),
        );
      const duplicate = recentDonations.find(
        (row) =>
          row.name === donorName &&
          row.anonymous === (args.anonymous ? 1 : 0) &&
          row.area === args.area &&
          row.packages === args.packages &&
          row.amount === args.amount &&
          !row.code.startsWith("PENDING-"),
      );
      if (duplicate) {
        return {
          ok: true,
          reference: duplicate.code,
          secret: "",
          packages: duplicate.packages,
          alreadyActive: false,
          errorCode: "",
          adminMessage: "",
          definitiveFailure: false,
        };
      }
      const limited = await checkRateLimit(ctx, mobile, "donation");
      if (limited) return fail(limited);
      const inserted = await db
        .insert(schema.donations)
        .values({
          code: `PENDING-${crypto.randomUUID()}`,
          name: args.anonymous ? "" : args.name,
          anonymous: args.anonymous ? 1 : 0,
          mobile,
          area: args.area,
          packages: args.packages,
          amount: args.amount,
        })
        .returning({ id: schema.donations.id });
      const row = inserted[0];
      if (!row) return fail("admin_bad_response");
      const code = `DON-${2000 + row.id}`;
      await db.update(schema.donations).set({ code }).where(eq(schema.donations.id, row.id));
      const saved = await db
        .select({ id: schema.donations.id })
        .from(schema.donations)
        .where(eq(schema.donations.code, code));
      if (saved.length === 0) return fail("admin_bad_response");
      return {
        ok: true,
        reference: code,
        secret: "",
        packages: args.packages,
        alreadyActive: false,
        errorCode: "",
        adminMessage: "",
        definitiveFailure: false,
      };
    },
  }),

  requestStatus: defineAction({
    description:
      "Returns the status of the client's own request, verified by token, mobile and the private secret.",
    request: z.object({
      token: tokenField,
      mobile: mobileField,
      secret: secretField,
    }),
    response: z.object({
      ok: z.boolean(),
      found: z.boolean(),
      status: z.string(),
      errorCode: z.string(),
    }),
    async handler(ctx, args) {
      // Generic not-found for every failure (wrong token, wrong mobile,
      // wrong secret, locked out) so nothing can be enumerated.
      if (await lookupBlocked(ctx, args.token, args.mobile)) {
        return { ok: true, found: false, status: "", errorCode: "rate_limited" };
      }
      const row = await findOwnRequest(ctx, args.token, args.mobile, args.secret);
      if (!row) {
        await recordLookupFailure(ctx, args.token, args.mobile, "status");
        return { ok: true, found: false, status: "", errorCode: "" };
      }
      return { ok: true, found: true, status: row.status, errorCode: "" };
    },
  }),

  cancelRequest: defineAction({
    description:
      "Cancels the client's own active request (reason optional), verified by token, mobile and secret; already-cancelled counts as success.",
    request: z.object({
      token: tokenField,
      mobile: mobileField,
      secret: secretField,
      reason: cleanText(0, 500).default(""),
    }),
    response: z.object({ ok: z.boolean(), errorCode: z.string(), adminMessage: z.string() }),
    async handler(ctx, args) {
      if (await lookupBlocked(ctx, args.token, args.mobile)) {
        return { ok: false, errorCode: "rate_limited", adminMessage: "" };
      }
      const row = await findOwnRequest(ctx, args.token, args.mobile, args.secret);
      if (!row) {
        await recordLookupFailure(ctx, args.token, args.mobile, "cancel");
        return { ok: false, errorCode: "not_found", adminMessage: "" };
      }
      // Double-tap / retry after a slow connection: already cancelled is
      // the result the client asked for, so report success.
      if (row.status === "cancelled") return { ok: true, errorCode: "", adminMessage: "" };
      if ((FINAL_STATUSES as readonly string[]).includes(row.status)) {
        return { ok: false, errorCode: "already_final", adminMessage: "" };
      }
      const db = ctx.db<typeof schema>();
      // Atomic update guarded on still-active, so a race with Admin
      // delivering/rejecting can never overwrite a final status.
      // synced=0 re-queues the row so Admin sync picks up the cancellation.
      const updated = await db
        .update(schema.requests)
        .set({
          status: "cancelled",
          cancelReason: args.reason || "Cancelled by client",
          synced: 0,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.requests.id, row.id),
            notInArray(schema.requests.status, [...FINAL_STATUSES]),
          ),
        )
        .returning({ id: schema.requests.id });
      if (updated.length > 0) return { ok: true, errorCode: "", adminMessage: "" };
      return { ok: false, errorCode: "already_final", adminMessage: "" };
    },
  }),

  publicStats: defineAction({
    description: "Public aggregate counts from this portal's own submissions; no personal data.",
    request: z.object({}),
    response: z.object({
      ok: z.boolean(),
      deliveredPackages: z.number(),
      familiesHelped: z.number(),
      activeRequests: z.number(),
    }),
    async handler(ctx) {
      // Cached for a minute so flooding this public action cannot hammer
      // the database; aggregates only, never personal data.
      const now = Date.now();
      if (statsCache && now - statsCache.at < 60_000) return statsCache.value;
      const db = ctx.db<typeof schema>();
      const all = await db
        .select({ status: schema.requests.status, packages: schema.requests.packages })
        .from(schema.requests);
      const delivered = all.filter((r) => r.status === "delivered");
      const value = {
        ok: true,
        deliveredPackages: delivered.reduce((sum, r) => sum + r.packages, 0),
        familiesHelped: delivered.length,
        activeRequests: all.filter(
          (r) => !(FINAL_STATUSES as readonly string[]).includes(r.status),
        ).length,
      };
      statsCache = { at: now, value };
      return value;
    },
  }),

  listUnsyncedSubmissions: defineAction({
    description:
      "Owner/agent only: lists requests and donations not yet synced to the Admin Portal, with token/code and all fields except the private secret.",
    request: z.object({}),
    response: z.object({
      ok: z.boolean(),
      requests: z.array(syncRequestRow),
      donations: z.array(syncDonationRow),
    }),
    async handler(ctx) {
      if (isBlockedViewer(ctx)) return { ok: false, requests: [], donations: [] };
      const db = ctx.db<typeof schema>();
      const reqs = await db.select().from(schema.requests).where(eq(schema.requests.synced, 0));
      const dons = await db.select().from(schema.donations).where(eq(schema.donations.synced, 0));
      return {
        ok: true,
        requests: reqs.map((r) => ({
          id: r.id,
          token: r.token,
          name: r.name,
          mobile: r.mobile,
          cnic: r.cnic,
          area: r.area,
          address: r.address,
          familySize: r.familySize,
          urgency: r.urgency,
          note: r.note,
          packages: r.packages,
          status: r.status,
          cancelReason: r.cancelReason,
          synced: r.synced === 1,
          createdAt: r.createdAt.toISOString(),
        })),
        donations: dons.map((d) => ({
          id: d.id,
          code: d.code,
          name: d.name,
          anonymous: d.anonymous === 1,
          mobile: d.mobile,
          area: d.area,
          packages: d.packages,
          amount: d.amount,
          synced: d.synced === 1,
          createdAt: d.createdAt.toISOString(),
        })),
      };
    },
  }),

  markSubmissionsSynced: defineAction({
    description:
      "Owner/agent only: marks the given request and donation ids as synced to the Admin Portal.",
    request: z.object({
      requestIds: z.array(z.number().int().positive()).max(500).default([]),
      donationIds: z.array(z.number().int().positive()).max(500).default([]),
    }),
    response: z.object({
      ok: z.boolean(),
      requestsMarked: z.number(),
      donationsMarked: z.number(),
    }),
    async handler(ctx, args) {
      if (isBlockedViewer(ctx)) return { ok: false, requestsMarked: 0, donationsMarked: 0 };
      const db = ctx.db<typeof schema>();
      let requestsMarked = 0;
      let donationsMarked = 0;
      if (args.requestIds.length > 0) {
        const updated = await db
          .update(schema.requests)
          .set({ synced: 1, updatedAt: new Date() })
          .where(inArray(schema.requests.id, args.requestIds))
          .returning({ id: schema.requests.id });
        requestsMarked = updated.length;
      }
      if (args.donationIds.length > 0) {
        const updated = await db
          .update(schema.donations)
          .set({ synced: 1 })
          .where(inArray(schema.donations.id, args.donationIds))
          .returning({ id: schema.donations.id });
        donationsMarked = updated.length;
      }
      return { ok: true, requestsMarked, donationsMarked };
    },
  }),

  listAllSubmissions: defineAction({
    description:
      "Owner/agent only: lists ALL saved requests and donations including synced flag, for verifying and repairing Admin sync.",
    request: z.object({}),
    response: z.object({
      ok: z.boolean(),
      requests: z.array(syncRequestRow),
      donations: z.array(syncDonationRow),
    }),
    async handler(ctx) {
      if (isBlockedViewer(ctx)) return { ok: false, requests: [], donations: [] };
      const db = ctx.db<typeof schema>();
      const reqs = await db.select().from(schema.requests);
      const dons = await db.select().from(schema.donations);
      return {
        ok: true,
        requests: reqs.map((r) => ({
          id: r.id,
          token: r.token,
          name: r.name,
          mobile: r.mobile,
          cnic: r.cnic,
          area: r.area,
          address: r.address,
          familySize: r.familySize,
          urgency: r.urgency,
          note: r.note,
          packages: r.packages,
          status: r.status,
          cancelReason: r.cancelReason,
          synced: r.synced === 1,
          createdAt: r.createdAt.toISOString(),
        })),
        donations: dons.map((d) => ({
          id: d.id,
          code: d.code,
          name: d.name,
          anonymous: d.anonymous === 1,
          mobile: d.mobile,
          area: d.area,
          packages: d.packages,
          amount: d.amount,
          synced: d.synced === 1,
          createdAt: d.createdAt.toISOString(),
        })),
      };
    },
  }),

  resetSubmissionsSynced: defineAction({
    description:
      "Owner/agent only: resets synced flag to unsynced for the given request/donation ids so they can be re-imported into Admin.",
    request: z.object({
      requestIds: z.array(z.number().int().positive()).max(500).default([]),
      donationIds: z.array(z.number().int().positive()).max(500).default([]),
    }),
    response: z.object({
      ok: z.boolean(),
      requestsReset: z.number(),
      donationsReset: z.number(),
    }),
    async handler(ctx, args) {
      if (isBlockedViewer(ctx)) return { ok: false, requestsReset: 0, donationsReset: 0 };
      const db = ctx.db<typeof schema>();
      let requestsReset = 0;
      let donationsReset = 0;
      if (args.requestIds.length > 0) {
        const updated = await db
          .update(schema.requests)
          .set({ synced: 0, updatedAt: new Date() })
          .where(inArray(schema.requests.id, args.requestIds))
          .returning({ id: schema.requests.id });
        requestsReset = updated.length;
      }
      if (args.donationIds.length > 0) {
        const updated = await db
          .update(schema.donations)
          .set({ synced: 0 })
          .where(inArray(schema.donations.id, args.donationIds))
          .returning({ id: schema.donations.id });
        donationsReset = updated.length;
      }
      return { ok: true, requestsReset, donationsReset };
    },
  }),
} satisfies ActionsModule;
