// Privileged host-side forward to the Safar Saathi Admin Portal.
//
// The destination is derived entirely server-side from the platform daemon
// route (HATCH_API_SOCKET / HATCH_API_URL) plus the fixed admin slug path.
// No client input can influence where submissions are sent: the contract
// only carries which public admin action to call and its JSON arguments.

import { existsSync } from "node:fs";
import {
  definePrivilegedContracts,
  definePrivilegedHandlers,
  z,
} from "@hatch/space-sdk";

const ADMIN_SLUG = "safar-saathi-admin-portal";

export const privileged = definePrivilegedContracts({
  forwardAdminAction: {
    request: z.object({
      action: z.enum([
        "submitRequest",
        "submitDonation",
        "clientRequestStatus",
        "cancelClientRequest",
        "publicStats",
      ]),
      argsJson: z.string().max(8000),
    }),
    response: z.object({
      kind: z.enum(["data", "http_error", "bad_response", "unreachable"]),
      status: z.number(),
      dataJson: z.string(),
      detail: z.string(),
    }),
  },
});

export const privilegedHandlers = definePrivilegedHandlers(privileged, {
  async forwardAdminAction(args) {
    const socketCandidates = [
      process.env["HATCH_API_SOCKET"]?.trim(),
      "/run/hatch/daemon/http-api.sock",
    ].filter((p): p is string => Boolean(p));
    const socketPath = socketCandidates.find((p) => existsSync(p));
    const apiUrl = process.env["HATCH_API_URL"]?.trim();
    const path = `/spaces/v2/${ADMIN_SLUG}/actions`;
    let url: string;
    const init: Record<string, unknown> = {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: args.action,
        args: JSON.parse(args.argsJson) as unknown,
      }),
      signal: AbortSignal.timeout(15_000),
    };
    if (socketPath) {
      url = `http://localhost${path}`;
      init["unix"] = socketPath;
    } else if (apiUrl) {
      url = `${apiUrl.replace(/\/+$/, "")}${path}`;
    } else {
      return {
        kind: "http_error" as const,
        status: 503,
        dataJson: "",
        detail: "no daemon route configured",
      };
    }

    let response: Response;
    try {
      response = await fetch(url, init as RequestInit);
    } catch (error) {
      const code =
        error && typeof error === "object" && "code" in error
          ? String((error as { code: unknown }).code)
          : "";
      const message = error instanceof Error ? error.message : String(error);
      const neverSent =
        /ENOENT|ECONNREFUSED|ENOTFOUND|EACCES/.test(code) ||
        /ENOENT|ECONNREFUSED|no such file|connection refused/i.test(message);
      if (neverSent) {
        return {
          kind: "http_error" as const,
          status: 503,
          dataJson: "",
          detail: `${code ? `${code}: ` : ""}${message} (never sent)`,
        };
      }
      return {
        kind: "unreachable" as const,
        status: 0,
        dataJson: "",
        detail: `${code ? `${code}: ` : ""}${message}`,
      };
    }
    if (!response.ok) {
      return {
        kind: "http_error" as const,
        status: response.status,
        dataJson: "",
        detail: `HTTP ${response.status}`,
      };
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return { kind: "bad_response" as const, status: response.status, dataJson: "", detail: "" };
    }
    if (!body || typeof body !== "object") {
      return { kind: "bad_response" as const, status: response.status, dataJson: "", detail: "" };
    }
    const record = body as Record<string, unknown>;
    const inner = record["data"] ?? record["result"] ?? record;
    if (!inner || typeof inner !== "object") {
      return { kind: "bad_response" as const, status: response.status, dataJson: "", detail: "" };
    }
    return {
      kind: "data" as const,
      status: response.status,
      dataJson: JSON.stringify(inner),
      detail: "",
    };
  },
});
