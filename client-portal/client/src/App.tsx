import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { AREAS, LANGS, NEEDED_MOST, STRINGS, areaLabel, type Lang, type Strings } from "./i18n";
import { downloadSlipPdf, downloadSlipPng, type SlipData } from "./slip";
import { encodeQr } from "./qr";
import logoUrl from "./assets/logo.webp";

const FIELDS = actionFields<typeof Actions>();
type SubmitResult = ApiResponse<typeof api, "submitRequest">;
type AreaValue = (typeof AREAS)[number]["value"];
type Tab = "home" | "request" | "donate" | "help";
type Screen = Tab | "check" | "status";

interface ActiveRequest {
  token: string;
  mobile: string;
  secret: string;
  name: string;
  area: string;
  familySize: number;
  packages: number;
  dateISO: string;
  status: string;
  cnicMasked?: string;
}

interface SlipView {
  kind: "request" | "donation";
  reference: string;
  name: string;
  mobile: string;
  area: string;
  familySize: number;
  packages: number;
  dateISO: string;
}

const ACTIVE_KEY = "safar-saathi-active-request";
const LANG_KEY = "safar-saathi-lang";
const THEME_KEY = "safar-saathi-theme";
const FINAL_STATUSES = ["delivered", "rejected", "cancelled"];

function loadActive(): ActiveRequest | null {
  try {
    const raw = localStorage.getItem(ACTIVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveRequest;
    return parsed && parsed.token && parsed.secret ? parsed : null;
  } catch {
    return null;
  }
}

function formatMobile(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 11);
  return digits.length > 4 ? `${digits.slice(0, 4)}-${digits.slice(4)}` : digits;
}

function formatCnic(raw: string): string {
  const d = raw.replace(/\D/g, "").slice(0, 13);
  if (d.length <= 5) return d;
  if (d.length <= 12) return `${d.slice(0, 5)}-${d.slice(5)}`;
  return `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}`;
}

function maskCnic(cnic: string): string {
  const d = cnic.replace(/\D/g, "");
  return d.length === 13 ? `${d.slice(0, 5)}-*******-${d.slice(12)}` : "";
}

const MOBILE_RE = /^03\d{2}-\d{7}$/;
const CNIC_RE = /^\d{5}-\d{7}-\d$/;

function errorText(t: Strings, result: SubmitResult): string {
  if (result.alreadyActive) return t.errAlreadyActive;
  switch (result.errorCode) {
    case "too_fast":
    case "honeypot":
      return t.errTooFast;
    case "cooldown":
      return t.errCooldown;
    case "rate_limited":
      return t.errRateLimited;
    case "admin_rejected":
      return t.errAdminRejected;
    case "admin_unreachable":
    case "admin_bad_response":
      return t.errUnreachable;
    default:
      return t.errGeneric;
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function statusText(t: Strings, status: string): string {
  switch (status) {
    case "new":
      return t.status_new;
    case "call_done":
      return t.status_call_done;
    case "visit_done":
      return t.status_visit_done;
    case "verified":
      return t.status_verified;
    case "delivered":
      return t.status_delivered;
    case "rejected":
      return t.status_rejected;
    case "cancelled":
      return t.status_cancelled;
    default:
      return t.status_unknown;
  }
}

// ---------- logo (Ahmed's shared Safar Saathi logo image) ----------

function Logo({ large = false }: { large?: boolean }) {
  return (
    <img
      src={logoUrl}
      alt="Safar Saathi — Smarter Routes, Faster Relief, More Lives Helped."
      className={
        large
          ? "h-auto w-full max-w-[420px] rounded-2xl bg-white object-contain"
          : "h-12 w-auto max-w-[190px] rounded-xl bg-white object-contain px-1.5 py-0.5 shadow-sm sm:h-14 sm:max-w-[230px]"
      }
      draggable={false}
    />
  );
}

// ---------- small UI pieces ----------

function Icon({ path, className = "h-6 w-6" }: { path: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

const ICONS = {
  home: "M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z",
  request: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
  donate:
    "M12 21s-7.5-4.6-9.7-9A5.4 5.4 0 0 1 12 6.2 5.4 5.4 0 0 1 21.7 12C19.5 16.4 12 21 12 21z",
  help: "M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-3-.4-4.2-1.1L3 20l1.1-5.3A8.5 8.5 0 1 1 21 11.5z",
  chat: "M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-3-.4-4.2-1.1L3 20l1.1-5.3A8.5 8.5 0 1 1 21 11.5zM8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01",
  phone:
    "M5 4h4l2 5-2.5 1.5a12 12 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z",
  check: "M4 12.5 9.5 18 20 6.5",
  package: "M12 2.7 21 7.5v9L12 21.3 3 16.5v-9zM3 7.5 12 12l9-4.5M12 12v9.3",
  shield: "M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6zM9 12l2 2 4-4",
  pin: "M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  send: "M22 2 11 13M22 2l-7 20-4-9-9-4z",
  copy: "M9 9h11v11H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1",
  x: "M5 5l14 14M19 5L5 19",
  moon: "M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
};

const cardCls =
  "rounded-[26px] border border-[var(--border)] bg-[var(--surface)] shadow-[0_10px_30px_rgba(23,59,39,0.08)]";
const inputCls =
  "w-full rounded-2xl border border-[var(--border)] bg-white px-4 py-3 text-lg text-[var(--text)] placeholder:text-[#9db3a4] outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[#0e5c38]/20";
const orangeBtn =
  "rounded-full bg-[var(--orange)] px-6 py-3.5 text-lg font-bold text-[var(--on-orange)] shadow-[0_8px_20px_rgba(224,106,27,0.35)] transition active:scale-[0.98] disabled:opacity-50";
const greenBtn =
  "rounded-full bg-[var(--accent)] px-6 py-3.5 text-lg font-bold text-[var(--on-accent)] shadow-[0_8px_20px_rgba(14,92,56,0.3)] transition active:scale-[0.98] disabled:opacity-50";

function Field({
  label,
  error,
  note,
  children,
}: {
  label: string;
  error?: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <span className="mb-1.5 block text-base font-bold text-[var(--accent-deep)]">{label}</span>
      {children}
      {note && !error ? <span className="mt-1 block text-sm text-[var(--dim)]">{note}</span> : null}
      {error ? (
        <span role="alert" className="mt-1 block text-sm font-semibold text-[var(--danger)]">
          {error}
        </span>
      ) : null}
    </div>
  );
}

function Honeypot({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute h-0 overflow-hidden opacity-0">
      <label>
        Leave this field empty
        <input
          type="text"
          name="ss_hp_field"
          tabIndex={-1}
          autoComplete="new-password"
          data-1p-ignore="true"
          data-lpignore="true"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    </div>
  );
}

function Stepper({
  value,
  onChange,
  min,
  max,
  label,
  suffix,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  label: string;
  suffix?: string;
}) {
  return (
    <div className="flex items-center gap-3" dir="ltr">
      <button
        type="button"
        aria-label={`${label} −`}
        onClick={() => onChange(Math.max(min, value - 1))}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-[var(--accent)] text-2xl font-bold text-[var(--accent)]"
      >
        −
      </button>
      <span className="min-w-24 flex-1 rounded-2xl border border-[var(--border)] bg-white px-4 py-3 text-center text-xl font-bold">
        <span dir="ltr">{value}</span>
        {suffix ? <span className="ms-2 text-base font-semibold text-[var(--dim)]">{suffix}</span> : null}
      </span>
      <button
        type="button"
        aria-label={`${label} +`}
        onClick={() => onChange(Math.min(max, value + 1))}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-2xl font-bold text-[var(--on-accent)]"
      >
        +
      </button>
    </div>
  );
}

function QrCanvas({ value, label, size = "h-32 w-32" }: { value: string; label: string; size?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const modules = encodeQr(value);
      const quiet = 4;
      const scale = 6;
      const px = (modules.length + quiet * 2) * scale;
      canvas.width = px;
      canvas.height = px;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, px, px);
      ctx.fillStyle = "#0a3d26";
      modules.forEach((row, y) => {
        row.forEach((dark, x) => {
          if (dark) ctx.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale);
        });
      });
    } catch {
      // Token/code text remains visible even if QR encoding fails.
    }
  }, [value]);
  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={`${label}: ${value}`}
      className={`${size} shrink-0 rounded-xl border border-[var(--border)] bg-white p-1`}
    />
  );
}

function CopyIdButton({ t, value }: { t: Strings; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        void copyText(value).then((ok) => {
          if (ok) {
            setDone(true);
            setTimeout(() => setDone(false), 2000);
          }
        })
      }
      className="inline-flex items-center gap-2 rounded-full border-2 border-[var(--accent)] px-4 py-2 font-bold text-[var(--accent)]"
    >
      <Icon path={done ? ICONS.check : ICONS.copy} className="h-5 w-5" />
      {done ? t.copied : t.copyId}
    </button>
  );
}

// ---------- main app ----------

export function App() {
  const [lang, setLang] = useState<Lang>(() => {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      return saved === "en" || saved === "sd" || saved === "ur" ? saved : "ur";
    } catch {
      return "ur";
    }
  });
  const t = STRINGS[lang];
  const rtl = lang !== "en";
  const [screen, setScreen] = useState<Screen>("home");
  const [active, setActive] = useState<ActiveRequest | null>(loadActive);
  const [slip, setSlip] = useState<SlipView | null>(null);
  const [notice, setNotice] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [dark, setDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === "dark") return true;
      if (saved === "light") return false;
      return window.matchMedia("(prefers-color-scheme: dark)").matches;
    } catch {
      return false;
    }
  });
  const formOpenedAt = useRef(Date.now());

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    try {
      localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
    } catch {
      // storage unavailable; theme still applies for this session
    }
  }, [dark]);

  useEffect(() => {
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      // storage unavailable; language still applies for this session
    }
  }, [lang]);

  const go = useCallback((next: Screen) => {
    setScreen(next);
    formOpenedAt.current = Date.now();
    window.scrollTo({ top: 0 });
  }, []);

  const saveActive = useCallback((next: ActiveRequest | null) => {
    setActive(next);
    try {
      if (next) localStorage.setItem(ACTIVE_KEY, JSON.stringify(next));
      else localStorage.removeItem(ACTIVE_KEY);
    } catch {
      // keep in-memory state
    }
  }, []);

  const refreshStatus = useCallback(async (): Promise<boolean> => {
    if (!active) return false;
    try {
      // 8s timeout: a slow/hung lookup must never leave "Checking…" stuck.
      const res = await Promise.race([
        api.requestStatus({
          token: active.token,
          mobile: active.mobile,
          secret: active.secret,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("status timeout")), 8000),
        ),
      ]);
      if (res.ok && res.found) {
        saveActive({ ...active, status: res.status });
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [active, saveActive]);

  const slipData = useMemo<SlipData | null>(() => {
    if (!slip) return null;
    const date = new Date(slip.dateISO).toLocaleDateString(lang === "en" ? "en-GB" : "ur-PK", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    const rows =
      slip.kind === "request"
        ? [
            { label: t.detailName, value: slip.name },
            { label: t.detailMobile, value: slip.mobile },
            { label: t.detailArea, value: areaLabel(lang, slip.area) },
            { label: t.detailFamily, value: String(slip.familySize) },
            { label: t.detailPackages, value: String(slip.packages) },
            { label: t.detailDate, value: date },
          ]
        : [
            { label: t.summaryName, value: slip.name || t.anonName },
            { label: t.detailMobile, value: slip.mobile },
            { label: t.summaryPackages, value: String(slip.packages) },
            {
              label: t.summaryArea,
              value: slip.area === NEEDED_MOST ? t.neededMost : areaLabel(lang, slip.area),
            },
            { label: t.detailDate, value: date },
          ];
    return {
      kind: slip.kind,
      title: slip.kind === "request" ? t.successTitle : t.donSlipTitle,
      referenceLabel: slip.kind === "request" ? t.tokenLabel : t.donCodeLabel,
      reference: slip.reference,
      rows,
      footer: slip.kind === "request" ? t.slipFooterReq : t.slipFooterDon,
      rtl,
    };
  }, [slip, t, lang, rtl]);

  const tabs: [Tab, string, string][] = [
    ["home", t.navHome, ICONS.home],
    ["request", t.navRequest, ICONS.request],
    ["donate", t.navDonate, ICONS.donate],
    ["help", t.navHelp, ICONS.help],
  ];

  return (
    <div dir={rtl ? "rtl" : "ltr"} className={`min-h-screen text-[var(--text)] ${rtl ? "font-rtl" : ""}`}>
      <SafeAreaTopScrim backgroundColor="var(--bg)" />

      {/* Header */}
      <header className="pt-safe">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 pb-2 pt-4">
          <Logo />
          <span className="min-w-0 flex-1" />
          <span className="rounded-full bg-[var(--accent-deep)] px-4 py-1.5 text-sm font-bold text-[var(--on-accent)]">
            {t.demoPill}
          </span>
          <button
            type="button"
            aria-label={dark ? t.lightMode : t.darkMode}
            aria-pressed={dark}
            onClick={() => setDark((v) => !v)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--orange-deep)] shadow-sm transition-transform duration-200 hover:scale-105 active:scale-90"
          >
            <span key={dark ? "sun" : "moon"} className="screen-in inline-flex">
              <Icon path={dark ? ICONS.sun : ICONS.moon} className="h-6 w-6" />
            </span>
          </button>
          <nav
            aria-label="Language / زبان / ٻولي"
            className="flex shrink-0 overflow-hidden rounded-full border border-[var(--border)] bg-[var(--surface)] p-1 shadow-sm"
          >
            {LANGS.map((l) => (
              <button
                key={l.code}
                type="button"
                aria-pressed={lang === l.code}
                onClick={() => setLang(l.code)}
                className={`rounded-full px-3.5 py-1.5 text-sm font-bold ${
                  lang === l.code
                    ? "bg-[var(--orange)] text-[var(--on-orange)]"
                    : "text-[var(--accent-deep)]"
                }`}
                style={{ minHeight: "2.25rem" }}
              >
                {l.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-44 pt-3">
        <div key={screen} className="screen-in">
        {notice ? (
          <p
            role="status"
            className="mb-4 rounded-3xl border border-[var(--accent)] bg-[var(--mint)] px-5 py-3 text-base font-semibold text-[var(--accent-deep)]"
          >
            {notice}
          </p>
        ) : null}

        {screen === "home" && (
          <HomeTab
            t={t}
            lang={lang}
            onRequest={() => go("request")}
            onCheck={() => go("check")}
            onDonate={() => go("donate")}
          />
        )}
        {screen === "request" && (
          <RequestTab
            t={t}
            lang={lang}
            active={active}
            formOpenedAt={formOpenedAt}
            onRefreshStatus={refreshStatus}
            onSuccess={(a) => {
              saveActive(a);
              setSlip({
                kind: "request",
                reference: a.token,
                name: a.name,
                mobile: a.mobile,
                area: a.area,
                familySize: a.familySize,
                packages: a.packages,
                dateISO: a.dateISO,
              });
            }}
            onGoHome={() => go("home")}
            onGoStatus={() => go("status")}
            onCancelled={() => {
              saveActive(null);
              setNotice(t.cancelDone);
              go("home");
            }}
          />
        )}
        {screen === "donate" && (
          <DonateTab
            t={t}
            lang={lang}
            formOpenedAt={formOpenedAt}
            onSuccess={(s) => setSlip(s)}
          />
        )}
        {screen === "help" && <HelpTab t={t} onOpenChat={() => setChatOpen(true)} />}
        {screen === "check" && (
          <CheckTab
            t={t}
            active={active}
            onRefreshStatus={refreshStatus}
            onFound={() => go("status")}
            onGoHome={() => go("home")}
          />
        )}
        {screen === "status" && active && (
          <StatusTab
            t={t}
            lang={lang}
            active={active}
            onRefreshStatus={refreshStatus}
            onGoHome={() => go("home")}
            onGoHelp={() => go("help")}
            onDismiss={() => {
              saveActive(null);
              go("home");
            }}
            onCancelled={() => {
              saveActive(null);
              setNotice(t.cancelDone);
              go("home");
            }}
          />
        )}
        {screen === "status" && !active && (
          <CheckTab
            t={t}
            active={active}
            onRefreshStatus={refreshStatus}
            onFound={() => go("status")}
            onGoHome={() => go("home")}
          />
        )}

        <footer className="mt-12 text-center">
          <p className="text-sm text-[var(--dim)]">
            <span className="font-bold text-[var(--orange-deep)]">{t.footerDemo.split("—")[0]}—</span>
            {t.footerDemo.split("—").slice(1).join("—")}
          </p>
          <p dir="ltr" className="font-display mt-1 text-sm font-semibold text-[var(--accent)]">
            {t.tagline}
          </p>
        </footer>
        </div>
      </main>

      {/* Floating chat pill */}
      <button
        type="button"
        onClick={() => setChatOpen(true)}
        className="bottom-safe-offset-24 fixed end-4 z-40 inline-flex items-center gap-2 rounded-full bg-[var(--orange)] px-5 py-3 text-base font-bold text-[var(--on-orange)] shadow-[0_10px_24px_rgba(224,106,27,0.45)] transition-transform duration-200 hover:scale-105 active:scale-90"
      >
        <span className="relative">
          <Icon path={ICONS.chat} className="h-6 w-6" />
          <span className="absolute -end-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-[var(--orange)] bg-[#2fbf71]" />
        </span>
        {t.askSaathi}
      </button>

      {/* Floating bottom navigation: Home, Request, Donate, Help only */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 pb-safe">
        <div className="mx-auto max-w-xl px-3 pb-3">
          <div className="relative grid grid-cols-4 gap-1 rounded-[28px] bg-[var(--accent-deep)] p-2 shadow-[0_16px_36px_rgba(10,61,38,0.45)]">
            {/* Sliding selected-tab pill (visual index flips in RTL) */}
            <span
              aria-hidden="true"
              className="tab-pill absolute bottom-2 top-2 rounded-[20px] bg-[#fdf6e3]"
              style={{
                left: "8px",
                width: "calc((100% - 28px) / 4)",
                transform: `translateX(calc(${
                  rtl
                    ? 3 - Math.max(0, tabs.findIndex(([c]) => c === screen || (c === "home" && (screen === "check" || screen === "status"))))
                    : Math.max(0, tabs.findIndex(([c]) => c === screen || (c === "home" && (screen === "check" || screen === "status"))))
                } * (100% + 4px)))`,
              }}
            />
            {tabs.map(([code, label, icon]) => {
              const selected = screen === code || (code === "home" && (screen === "check" || screen === "status"));
              return (
                <button
                  key={code}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => go(code)}
                  className={`relative z-10 flex flex-col items-center gap-0.5 rounded-[20px] px-1 py-2 text-sm font-bold transition-colors duration-300 active:scale-95 ${
                    selected ? "tab-selected text-[var(--accent-deep)]" : "text-[#fdf6e3]"
                  }`}
                >
                  <span className={`transition-transform duration-300 ${selected ? "scale-110" : "scale-100"}`}>
                    <Icon path={icon} />
                  </span>
                  <span style={{ lineHeight: 1.7 }}>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      {chatOpen && <ChatPanel t={t} rtl={rtl} onClose={() => setChatOpen(false)} onGoTab={(tab) => { setChatOpen(false); go(tab); }} />}

      {slip && slipData && (
        <SlipModal
          t={t}
          lang={lang}
          slip={slip}
          slipData={slipData}
          canCancel={slip.kind === "request" && active?.token === slip.reference}
          active={active}
          onClose={() => {
            setSlip(null);
            go("home");
          }}
          onAnother={() => {
            setSlip(null);
            go("donate");
          }}
          onCheckStatus={() => {
            setSlip(null);
            go("status");
          }}
          onCancelled={() => {
            saveActive(null);
            setSlip(null);
            setNotice(t.cancelDone);
            go("home");
          }}
        />
      )}
    </div>
  );
}

// ---------- Home ----------

function HomeTab({
  t,
  lang,
  onRequest,
  onCheck,
  onDonate,
}: {
  t: Strings;
  lang: Lang;
  onRequest: () => void;
  onCheck: () => void;
  onDonate: () => void;
}) {
  const stats: [string, string][] = [
    ["1,240+", t.statFamilies],
    ["6,840+", t.statPeople],
    ["3,120+", t.statPackages],
    ["6", t.statAreas],
  ];
  const steps: [string, string][] = [
    [t.step1Title, t.step1Text],
    [t.step2Title, t.step2Text],
    [t.step3Title, t.step3Text],
  ];
  return (
    <div>
      {/* Hero */}
      <section className="overflow-hidden rounded-[32px] bg-[var(--accent-deep)] text-[var(--on-accent)] shadow-[0_18px_40px_rgba(10,61,38,0.35)]">
        <div className="grid items-center gap-6 p-6 sm:p-10 md:grid-cols-[1.15fr_0.85fr]">
          <div>
            <h1 className="font-display text-4xl font-extrabold leading-tight sm:text-5xl">
              {t.heroTitleA}
              <span className="text-[#f2994a]">{t.heroTitleB}</span>
              {t.heroTitleC}
            </h1>
            <p className="mt-4 text-lg text-[#dcecdf]">{t.heroText}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" onClick={onRequest} className={orangeBtn}>
                {t.heroRequest}
              </button>
              <button
                type="button"
                onClick={onCheck}
                className="rounded-full border-2 border-[#fdf6e3]/70 px-6 py-3.5 text-lg font-bold text-[#fdf6e3] transition active:scale-[0.98]"
              >
                {t.heroCheck}
              </button>
            </div>
          </div>
          <div className="rounded-[26px] bg-[#fffdf7] p-5 text-center shadow-lg">
            <div className="flex justify-center">
              <Logo large />
            </div>
            <p className="mt-2 text-base font-bold text-[var(--accent-deep)]">{t.heroCaption}</p>
          </div>
        </div>
      </section>

      {/* Demo stats */}
      <section className={`${cardCls} mt-6 p-6 sm:p-8`}>
        <span className="inline-block rounded-full bg-[#fdeeda] px-4 py-1 text-sm font-bold text-[var(--orange-deep)]">
          {t.statsPill}
        </span>
        <h2 className="font-display mt-3 text-2xl font-bold text-[var(--accent-deep)] sm:text-3xl">
          {t.statsTitle}
        </h2>
        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {stats.map(([value, label]) => (
            <div
              key={label}
              className="rounded-[22px] border border-[var(--border)] bg-white px-4 py-5 text-center"
            >
              <span dir="ltr" className="font-display block text-3xl font-extrabold text-[var(--orange)]">
                {value}
              </span>
              <span className="mt-1 block text-sm font-semibold text-[var(--dim)]">{label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="mt-10">
        <h2 className="font-display text-2xl font-bold text-[var(--accent-deep)] sm:text-3xl">{t.howTitle}</h2>
        <p className="mt-1 text-base text-[var(--dim)]">{t.howIntro}</p>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {steps.map(([title, text], i) => (
            <article key={title} className={`${cardCls} p-6`}>
              <span
                dir="ltr"
                className="font-display flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent)] text-xl font-extrabold text-[var(--on-accent)]"
              >
                {i + 1}
              </span>
              <h3 className="mt-3 text-xl font-bold text-[var(--accent-deep)]">{title}</h3>
              <p className="mt-1 text-base text-[var(--dim)]">{text}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Package contents + areas */}
      <section className="mt-6 grid gap-4 md:grid-cols-2">
        <article className={`${cardCls} p-6`}>
          <h2 className="flex items-center gap-2 text-xl font-bold text-[var(--accent-deep)]">
            <span className="text-[var(--orange)]">
              <Icon path={ICONS.package} />
            </span>
            {t.packageTitle}
          </h2>
          <ul className="mt-4">
            {t.items.map(([name, qty, unit]) => (
              <li
                key={name}
                className="flex items-center justify-between gap-3 border-b border-dashed border-[var(--border)] py-2.5 text-base last:border-0"
              >
                <span className="font-semibold">{name}</span>
                <span dir="ltr" className="font-display font-bold text-[var(--accent)]">
                  {qty} {unit}
                </span>
              </li>
            ))}
          </ul>
        </article>
        <article className={`${cardCls} p-6`}>
          <h2 className="flex items-center gap-2 text-xl font-bold text-[var(--accent-deep)]">
            <span className="text-[var(--orange)]">
              <Icon path={ICONS.pin} />
            </span>
            {t.areasTitle}
          </h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {AREAS.map((a) => (
              <span
                key={a.value}
                className="rounded-full border border-[var(--border)] bg-[#fdf6e3] px-4 py-1.5 text-base font-bold text-[var(--accent-deep)]"
              >
                {a[lang]}
              </span>
            ))}
          </div>
          <div className="mt-5 flex gap-3 rounded-[20px] bg-[var(--mint)] p-4">
            <span className="mt-1 shrink-0 text-[var(--accent)]">
              <Icon path={ICONS.shield} />
            </span>
            <span>
              <span className="block text-base font-bold text-[var(--accent-deep)]">{t.privacyTitle}</span>
              <span className="block text-sm text-[#3f5a48]">{t.privacyText}</span>
            </span>
          </div>
        </article>
      </section>

      {/* Donate banner */}
      <section className="mt-6 overflow-hidden rounded-[32px] bg-[var(--orange)] text-[var(--on-orange)] shadow-[0_18px_40px_rgba(224,106,27,0.35)]">
        <div className="flex flex-wrap items-center gap-5 p-6 sm:p-10">
          <div className="min-w-56 flex-1">
            <h2 className="font-display text-3xl font-extrabold">{t.donateBannerTitle}</h2>
            <p className="mt-2 text-lg text-[#ffe9d2]">{t.donateBannerText}</p>
          </div>
          <button
            type="button"
            onClick={onDonate}
            className="rounded-full bg-white px-7 py-3.5 text-lg font-bold text-[var(--orange-deep)] shadow-lg transition active:scale-[0.98]"
          >
            {t.donateBannerBtn}
          </button>
        </div>
      </section>
    </div>
  );
}

// ---------- cancel flow (shared) ----------

function CancelFlow({
  t,
  active,
  onCancelled,
  onBack,
}: {
  t: Strings;
  active: ActiveRequest;
  onCancelled: () => void;
  onBack: () => void;
}) {
  const [reason, setReason] = useState("");
  const [explain, setExplain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const rootRef = useRef<HTMLDivElement | null>(null);

  // The cancel link sits at the bottom of a tall card, so without this the
  // form opens half-hidden under the floating chat pill and bottom nav.
  useEffect(() => {
    rootRef.current?.scrollIntoView({ block: "start" });
  }, []);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError("");
    const fullReason = [reason, explain.trim()].filter(Boolean).join(" — ");
    try {
      // No artificial delay: one fast server update. The 8s guard only stops
      // a hung connection from spinning forever; retrying is safe because
      // the server treats an already-cancelled request as success.
      const res = await Promise.race([
        api.cancelRequest({
          token: active.token,
          mobile: active.mobile,
          secret: active.secret,
          reason: fullReason,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("cancel_timeout")), 8000),
        ),
      ]);
      if (res.ok) {
        onCancelled();
        return;
      }
      setError(
        res.errorCode === "already_final"
          ? t.errCancelFinal
          : res.errorCode === "not_found"
            ? t.errCancelNotFound
            : res.errorCode === "rate_limited"
              ? t.errRateLimited
              : res.adminMessage || t.errCancel,
      );
    } catch {
      setError(t.errCancel);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={rootRef} className="scroll-mt-4">
      <h2 className="text-xl font-bold text-[var(--accent-deep)]">{t.cancelTitle}</h2>
      <p className="mt-1 text-sm font-semibold text-[var(--dim)]">{t.cancelFastHint}</p>
      <div className="mt-3 space-y-2">
        {t.cancelReasons.map((r) => (
          <label
            key={r}
            className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-2.5 text-base font-semibold ${
              reason === r
                ? "border-[var(--danger)] bg-[#fdecea] text-[#7a1a14]"
                : "border-[var(--border)] bg-white"
            }`}
          >
            <input
              type="radio"
              name="cancel-reason"
              aria-label={r}
              className="h-5 w-5 shrink-0 accent-[#b3261e]"
              checked={reason === r}
              onChange={() => setReason(r)}
            />
            {r}
          </label>
        ))}
      </div>
      <label className="mt-3 block">
        <span className="mb-1.5 block text-base font-bold text-[var(--accent-deep)]">{t.cancelExplain}</span>
        <textarea
          aria-label={t.cancelExplain}
          className={`${inputCls} min-h-16`}
          placeholder={t.cancelExplainPh}
          maxLength={400}
          rows={2}
          value={explain}
          onChange={(e) => setExplain(e.target.value)}
        />
      </label>
      {error ? (
        <p role="alert" className="mt-2 text-sm font-semibold text-[var(--danger)]">
          {error}
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => void confirm()}
          className="min-w-44 flex-1 rounded-full bg-[var(--danger)] px-6 py-3.5 text-lg font-bold text-white shadow-[0_8px_20px_rgba(179,38,30,0.3)] transition active:scale-[0.98] disabled:opacity-50"
        >
          {busy ? t.cancelBusy : t.cancelYes}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onBack}
          className="rounded-full border-2 border-[var(--accent)] px-6 py-3.5 font-bold text-[var(--accent)] disabled:opacity-50"
        >
          {t.cancelNo}
        </button>
      </div>
    </div>
  );
}

// ---------- active request card ----------

function ActiveCard({
  t,
  lang,
  active,
  onRefreshStatus,
  onGoHome,
  onGoStatus,
  onCancelled,
  showStatusBtn,
}: {
  t: Strings;
  lang: Lang;
  active: ActiveRequest;
  onRefreshStatus: () => Promise<boolean>;
  onGoHome: () => void;
  onGoStatus?: () => void;
  onCancelled: () => void;
  showStatusBtn: boolean;
}) {
  const [cancelling, setCancelling] = useState(false);
  const [checking, setChecking] = useState(false);
  const [statusError, setStatusError] = useState("");
  const [dlError, setDlError] = useState("");
  const isFinal = FINAL_STATUSES.includes(active.status);

  const slipData: SlipData = useMemo(() => {
    const date = new Date(active.dateISO).toLocaleDateString(lang === "en" ? "en-GB" : "ur-PK", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    return {
      kind: "request",
      title: t.successTitle,
      referenceLabel: t.tokenLabel,
      reference: active.token,
      rows: [
        { label: t.detailName, value: active.name },
        { label: t.detailMobile, value: active.mobile },
        { label: t.detailArea, value: areaLabel(lang, active.area) },
        { label: t.detailFamily, value: String(active.familySize) },
        { label: t.detailPackages, value: String(active.packages) },
        { label: t.detailDate, value: date },
      ],
      footer: t.slipFooterReq,
      rtl: lang !== "en",
    };
  }, [active, t, lang]);

  async function check() {
    // Open the status screen straight away and refresh in the background,
    // so the button never sits on "Checking…" without anything happening.
    if (onGoStatus) {
      onGoStatus();
      void onRefreshStatus();
      return;
    }
    if (checking) return;
    setChecking(true);
    setStatusError("");
    try {
      const ok = await onRefreshStatus();
      if (!ok) setStatusError(t.errStatus);
    } finally {
      setChecking(false);
    }
  }

  if (cancelling) {
    return (
      <section className={`${cardCls} p-6`}>
        <CancelFlow
          t={t}
          active={active}
          onCancelled={onCancelled}
          onBack={() => setCancelling(false)}
        />
      </section>
    );
  }

  return (
    <section className={`${cardCls} p-6 sm:p-8`}>
      <h1 className="font-display text-2xl font-bold text-[var(--accent-deep)] sm:text-3xl">{t.activeTitle}</h1>
      <p className="mt-2 text-base text-[var(--dim)]">
        {isFinal
          ? active.status === "delivered"
            ? t.finalDelivered
            : active.status === "rejected"
              ? t.finalRejected
              : t.finalCancelled
          : t.activeText}
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-5 rounded-[24px] border-2 border-[var(--accent)] bg-[var(--mint)] p-5">
        <div className="min-w-44 flex-1 text-center">
          <span className="block text-sm font-semibold text-[#3f5a48]">{t.tokenLabel}</span>
          <span dir="ltr" className="font-display block text-4xl font-extrabold tracking-wide text-[var(--accent-deep)]">
            {active.token}
          </span>
          <span className="mt-1 block text-base font-bold text-[var(--accent-deep)]">
            {t.statusLabel}: {statusText(t, active.status)}
          </span>
        </div>
        <div className="text-center">
          <QrCanvas value={active.token} label={t.qrTitle} />
          <span className="mt-1 block text-sm font-bold text-[var(--accent-deep)]">{t.qrTitle}</span>
        </div>
      </div>
      <p className="mt-2 text-sm text-[var(--dim)]">{t.qrText}</p>

      {statusError ? (
        <p role="alert" className="mt-2 text-sm font-semibold text-[var(--danger)]">
          {statusError}
        </p>
      ) : null}
      {dlError ? (
        <p role="alert" className="mt-2 text-sm font-semibold text-[var(--danger)]">
          {dlError}
        </p>
      ) : null}

      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => void downloadSlipPng(slipData).catch(() => setDlError(t.errGeneric))}
          className={greenBtn}
        >
          {t.downloadPng}
        </button>
        <button
          type="button"
          onClick={() => void downloadSlipPdf(slipData).catch(() => setDlError(t.errGeneric))}
          className="rounded-full border-2 border-[var(--accent)] px-6 py-3.5 text-lg font-bold text-[var(--accent)]"
        >
          {t.downloadPdf}
        </button>
        <CopyIdButton t={t} value={active.token} />
      </div>
      <div className="mt-3 flex flex-wrap gap-3">
        {!isFinal && (
          <button
            type="button"
            disabled={checking}
            onClick={() => void check()}
            className="rounded-full border-2 border-[var(--orange)] px-6 py-3 font-bold text-[var(--orange-deep)] disabled:opacity-50"
          >
            {checking ? t.checking : t.checkStatusBtn}
          </button>
        )}
        {showStatusBtn && onGoStatus && isFinal && (
          <button
            type="button"
            onClick={onGoStatus}
            className="rounded-full border-2 border-[var(--border)] px-6 py-3 font-bold text-[var(--accent-deep)]"
          >
            {t.heroCheck}
          </button>
        )}
        <button type="button" onClick={onGoHome} className={orangeBtn}>
          {t.goHome}
        </button>
      </div>
      {!isFinal && (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => setCancelling(true)}
            className="w-full rounded-full border-2 border-[var(--danger)] px-6 py-3 font-bold text-[var(--danger)] transition active:scale-[0.98] sm:w-auto"
          >
            {t.cancelRequest}
          </button>
        </div>
      )}
    </section>
  );
}

// ---------- Request form ----------

function RequestTab({
  t,
  lang,
  active,
  formOpenedAt,
  onRefreshStatus,
  onSuccess,
  onGoHome,
  onGoStatus,
  onCancelled,
}: {
  t: Strings;
  lang: Lang;
  active: ActiveRequest | null;
  formOpenedAt: { current: number };
  onRefreshStatus: () => Promise<boolean>;
  onSuccess: (a: ActiveRequest) => void;
  onGoHome: () => void;
  onGoStatus: () => void;
  onCancelled: () => void;
}) {
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [cnic, setCnic] = useState("");
  const [area, setArea] = useState("");
  const [familySize, setFamilySize] = useState(5);
  const [urgency, setUrgency] = useState<"normal" | "urgent" | "very_urgent">("normal");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [website, setWebsite] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [adminMessage, setAdminMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const interactions = useRef(0);
  const packages = Math.max(1, Math.ceil(familySize / 4));
  const hasActive = active && !FINAL_STATUSES.includes(active.status);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submittingRef.current) return;
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next["name"] = t.errName;
    if (!MOBILE_RE.test(mobile)) next["mobile"] = t.errMobile;
    if (!CNIC_RE.test(cnic)) next["cnic"] = t.errCnic;
    if (!area) next["area"] = t.errArea;
    if (!Number.isInteger(familySize) || familySize < 1 || familySize > 30) next["family"] = t.errFamily;
    if (address.trim().length < 5) next["address"] = t.errAddress;
    setErrors(next);
    setFormError("");
    setAdminMessage("");
    if (Object.keys(next).length > 0) return;

    submittingRef.current = true;
    setSubmitting(true);
    const startedAt = Date.now();
    const args = {
      name: name.trim(),
      mobile,
      cnic,
      area: area as AreaValue,
      address: address.trim(),
      familySize,
      urgency,
      note: note.trim(),
      website,
    };
    try {
      const result = await api.submitRequest({
        ...args,
        formAgeMs: Date.now() - formOpenedAt.current,
        interactions: interactions.current,
      });
      await minLoadingDelay(startedAt);
      if (result.ok && result.reference) {
        onSuccess({
          token: result.reference,
          mobile,
          secret: result.secret,
          name: name.trim(),
          area,
          familySize,
          packages: result.packages || packages,
          dateISO: new Date().toISOString(),
          status: "new",
          cnicMasked: maskCnic(cnic),
        });
      } else {
        setFormError(errorText(t, result));
        if (result.adminMessage && !result.alreadyActive) setAdminMessage(result.adminMessage);
      }
    } catch {
      setFormError(t.errUnreachable);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  if (hasActive) {
    return (
      <ActiveCard
        t={t}
        lang={lang}
        active={active}
        onRefreshStatus={onRefreshStatus}
        onGoHome={onGoHome}
        onGoStatus={onGoStatus}
        onCancelled={onCancelled}
        showStatusBtn
      />
    );
  }

  const urgencyOptions: [typeof urgency, string][] = [
    ["normal", t.urgencyNormal],
    ["urgent", t.urgencyUrgent],
    ["very_urgent", t.urgencyVery],
  ];

  return (
    <>
    {submitting && <LoadingOverlay t={t} />}
    <form
      noValidate
      onSubmit={submit}
      onChange={() => {
        interactions.current += 1;
      }}
      className={`${cardCls} relative mx-auto max-w-2xl p-6 sm:p-8`}
    >
      <Honeypot value={website} onChange={setWebsite} />
      <h1 className="font-display text-3xl font-extrabold text-[var(--accent-deep)]">{t.reqTitle}</h1>
      <p className="mt-2 text-base text-[var(--dim)]">{t.reqIntro}</p>

      <div className="mt-6 space-y-5">
        <Field label={t.nameLabel} error={errors["name"]}>
          <input
            {...FIELDS.submitRequest.name}
            aria-label={t.nameLabel}
            className={inputCls}
            placeholder={t.namePh}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>

        <Field label={t.mobileLabel} error={errors["mobile"]} note={t.mobileHelper}>
          <input
            aria-label={t.mobileLabel}
            className={inputCls}
            dir="ltr"
            inputMode="tel"
            autoComplete="tel"
            placeholder={t.mobilePh}
            maxLength={12}
            value={mobile}
            onChange={(e) => setMobile(formatMobile(e.target.value))}
          />
        </Field>

        <Field label={t.cnicLabel} error={errors["cnic"]} note={t.cnicHelper}>
          <input
            aria-label={t.cnicLabel}
            className={inputCls}
            dir="ltr"
            inputMode="numeric"
            placeholder={t.cnicPh}
            maxLength={15}
            value={cnic}
            onChange={(e) => setCnic(formatCnic(e.target.value))}
          />
        </Field>

        <Field label={t.areaLabel} error={errors["area"]}>
          <select
            aria-label={t.areaLabel}
            className={inputCls}
            value={area}
            onChange={(e) => setArea(e.target.value)}
          >
            <option value="">{t.areaPh}</option>
            {AREAS.map((a) => (
              <option key={a.value} value={a.value}>
                {a[lang]}
              </option>
            ))}
          </select>
        </Field>

        <Field label={t.familyLabel} error={errors["family"]}>
          <Stepper
            value={familySize}
            onChange={setFamilySize}
            min={1}
            max={30}
            label={t.familyLabel}
            suffix={t.membersWord}
          />
        </Field>

        <Field label={t.urgencyLabel}>
          <div className="grid grid-cols-3 gap-2">
            {urgencyOptions.map(([value, label]) => (
              <label
                key={value}
                className={`flex cursor-pointer items-center justify-center gap-2 rounded-full border-2 px-2 py-3 text-center text-base font-bold ${
                  urgency === value
                    ? "border-[var(--orange)] bg-[#fdeeda] text-[var(--orange-deep)]"
                    : "border-[var(--border)] bg-white text-[var(--dim)]"
                }`}
              >
                <input
                  type="radio"
                  name="urgency"
                  aria-label={label}
                  className="sr-only"
                  checked={urgency === value}
                  onChange={() => setUrgency(value)}
                />
                {label}
              </label>
            ))}
          </div>
        </Field>

        <Field label={t.addressLabel} error={errors["address"]}>
          <textarea
            {...FIELDS.submitRequest.address}
            aria-label={t.addressLabel}
            className={`${inputCls} min-h-24`}
            placeholder={t.addressPh}
            autoComplete="street-address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
        </Field>

        {/* Live package box */}
        <div className="rounded-[24px] bg-[var(--mint)] p-5">
          <p className="flex items-center gap-2 text-lg font-bold text-[var(--accent-deep)]">
            <span className="text-[var(--accent)]">
              <Icon path={ICONS.package} />
            </span>
            {t.packageBoxTitle}
          </p>
          <p className="mt-1 text-sm text-[#3f5a48]">{t.packageBoxText}</p>
          <p className="mt-3 text-xl font-bold text-[var(--accent-deep)]">
            <span dir="ltr" className="font-display text-3xl font-extrabold text-[var(--orange)]">
              {packages}
            </span>{" "}
            {t.packagesWord}
          </p>
          <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-base text-[#2c4a38] sm:grid-cols-3">
            {t.items.map(([itemName, qty, unit]) => {
              const total = Number(qty) * packages;
              return (
                <li key={itemName} className="flex items-baseline justify-between gap-2">
                  <span>{itemName}</span>
                  <span dir="ltr" className="font-bold">
                    {total.toLocaleString("en-PK")} {unit}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        <Field label={t.noteLabel}>
          <textarea
            {...FIELDS.submitRequest.note}
            aria-label={t.noteLabel}
            className={`${inputCls} min-h-24`}
            placeholder={t.notePh}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </div>

      {formError ? (
        <div role="alert" className="mt-5 rounded-2xl border border-[var(--danger)] bg-[#fdecea] px-4 py-3">
          <p className="text-base font-bold text-[#7a1a14]">{formError}</p>
          {adminMessage ? <p className="mt-1 text-sm text-[#7a1a14]">{adminMessage}</p> : null}
        </div>
      ) : null}

      <button type="submit" disabled={submitting} className={`${orangeBtn} mt-6 w-full text-xl`}>
        {submitting ? t.sending : t.sendRequest}
      </button>
      <p className="mt-3 flex items-center justify-center gap-2 text-center text-sm text-[var(--dim)]">
        <Icon path={ICONS.shield} className="h-5 w-5 shrink-0 text-[var(--accent)]" />
        {t.reqPrivacy}
      </p>
    </form>
    </>
  );
}

// ---------- check status ----------

function CheckTab({
  t,
  active,
  onRefreshStatus,
  onFound,
  onGoHome,
}: {
  t: Strings;
  active: ActiveRequest | null;
  onRefreshStatus: () => Promise<boolean>;
  onFound: () => void;
  onGoHome: () => void;
}) {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const wanted = token.trim().toUpperCase();
    if (!active || active.token.toUpperCase() !== wanted) {
      setError(t.checkNotFound);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onRefreshStatus();
    } finally {
      setBusy(false);
    }
    onFound();
  }

  return (
    <section className={`${cardCls} mx-auto max-w-2xl p-6 sm:p-8`}>
      <h1 className="font-display text-3xl font-extrabold text-[var(--accent-deep)]">{t.checkTitle}</h1>
      <p className="mt-2 text-base text-[var(--dim)]">{t.checkIntro}</p>
      <form noValidate onSubmit={submit} className="mt-6 space-y-4">
        <Field label={t.tokenLabel} error={error || undefined}>
          <input
            aria-label={t.tokenLabel}
            className={inputCls}
            dir="ltr"
            placeholder={t.checkPh}
            maxLength={20}
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
        </Field>
        <button type="submit" disabled={busy} className={`${orangeBtn} w-full text-xl`}>
          {busy ? t.checking : t.checkBtn}
        </button>
        <button
          type="button"
          onClick={onGoHome}
          className="w-full rounded-full border-2 border-[var(--border)] px-6 py-3 font-bold text-[var(--accent-deep)]"
        >
          {t.goHome}
        </button>
      </form>
    </section>
  );
}

// ---------- status detail ----------

function StatusTab({
  t,
  lang,
  active,
  onRefreshStatus,
  onGoHome,
  onGoHelp,
  onDismiss,
  onCancelled,
}: {
  t: Strings;
  lang: Lang;
  active: ActiveRequest;
  onRefreshStatus: () => Promise<boolean>;
  onGoHome: () => void;
  onGoHelp: () => void;
  onDismiss: () => void;
  onCancelled: () => void;
}) {
  const isFinal = FINAL_STATUSES.includes(active.status);
  const [refreshFailed, setRefreshFailed] = useState(false);
  // Fresh status every time the status screen opens; if the lookup fails
  // or times out, say so instead of silently showing the saved status.
  useEffect(() => {
    let alive = true;
    void onRefreshStatus().then((ok) => {
      if (alive) setRefreshFailed(!ok);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const date = new Date(active.dateISO).toLocaleDateString(lang === "en" ? "en-GB" : "ur-PK", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const rows: [string, string][] = [
    [t.detailName, active.name],
    [t.detailMobile, active.mobile],
    ...(active.cnicMasked ? [[t.detailCnic, active.cnicMasked] as [string, string]] : []),
    [t.detailArea, areaLabel(lang, active.area)],
    [t.detailFamily, String(active.familySize)],
    [t.detailPackages, String(active.packages)],
    [t.detailDate, date],
    [t.statusLabel, statusText(t, active.status)],
  ];
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {refreshFailed ? (
        <p
          role="alert"
          className="rounded-3xl border border-[var(--danger)] bg-[#fdecea] px-5 py-3 text-base font-semibold text-[#7a1a14]"
        >
          {t.errStatus}
        </p>
      ) : null}
      <ActiveCard
        t={t}
        lang={lang}
        active={active}
        onRefreshStatus={onRefreshStatus}
        onGoHome={onGoHome}
        onCancelled={onCancelled}
        showStatusBtn={false}
      />
      <section className={`${cardCls} p-6`}>
        <dl>
          {rows.map(([label, value]) => (
            <div
              key={label}
              className="flex items-center justify-between gap-3 border-b border-dashed border-[var(--border)] py-2.5 text-base last:border-0"
            >
              <dt className="text-[var(--dim)]">{label}</dt>
              <dd
                dir={/^[0-9+\-* ]+$/.test(value) ? "ltr" : undefined}
                className="text-end font-bold text-[var(--accent-deep)]"
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
        {isFinal && (
          <button type="button" onClick={onDismiss} className={`${greenBtn} mt-4 w-full`}>
            {t.dismiss}
          </button>
        )}
      </section>
      <section className={`${cardCls} flex flex-wrap items-center gap-4 p-6`}>
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--mint)] text-[var(--accent)]">
          <Icon path={ICONS.phone} />
        </span>
        <span className="min-w-48 flex-1">
          <span className="block text-lg font-bold text-[var(--accent-deep)]">{t.helplineMiniTitle}</span>
          <span className="block text-sm text-[var(--dim)]">{t.helplineMiniText}</span>
        </span>
        <button type="button" onClick={onGoHelp} className={orangeBtn}>
          {t.navHelp}
        </button>
      </section>
    </div>
  );
}

// ---------- Donate form ----------

function DonateTab({
  t,
  lang,
  formOpenedAt,
  onSuccess,
}: {
  t: Strings;
  lang: Lang;
  formOpenedAt: { current: number };
  onSuccess: (s: SlipView) => void;
}) {
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [packages, setPackages] = useState(1);
  const [area, setArea] = useState(NEEDED_MOST);
  const [website, setWebsite] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [adminMessage, setAdminMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const interactions = useRef(0);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submittingRef.current) return;
    const next: Record<string, string> = {};
    if (!MOBILE_RE.test(mobile)) next["mobile"] = t.errMobile;
    if (packages < 1) next["donation"] = t.errDonationEmpty;
    setErrors(next);
    setFormError("");
    setAdminMessage("");
    if (Object.keys(next).length > 0) return;

    submittingRef.current = true;
    setSubmitting(true);
    const startedAt = Date.now();
    const args = {
      name: anonymous ? "" : name.trim(),
      anonymous,
      mobile,
      area: area as AreaValue | typeof NEEDED_MOST,
      packages,
      amount: 0,
      website,
    };
    try {
      const result = await api.submitDonation({
        ...args,
        formAgeMs: Date.now() - formOpenedAt.current,
        interactions: interactions.current,
      });
      await minLoadingDelay(startedAt);
      if (result.ok && result.reference) {
        onSuccess({
          kind: "donation",
          reference: result.reference,
          name: anonymous ? "" : name.trim(),
          mobile,
          area,
          familySize: 0,
          packages,
          dateISO: new Date().toISOString(),
        });
      } else {
        setFormError(errorText(t, result));
        if (result.adminMessage) setAdminMessage(result.adminMessage);
      }
    } catch {
      setFormError(t.errUnreachable);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const presets: [number, string][] = [
    [1, t.donFamilyOne],
    [5, t.donFamilyFive],
    [10, t.donFamilyTen],
  ];

  return (
    <>
    {submitting && <LoadingOverlay t={t} donation />}
    <form
      noValidate
      onSubmit={submit}
      onChange={() => {
        interactions.current += 1;
      }}
      className={`${cardCls} relative mx-auto max-w-2xl p-6 sm:p-8`}
    >
      <Honeypot value={website} onChange={setWebsite} />
      <h1 className="font-display text-3xl font-extrabold text-[var(--accent-deep)]">{t.donTitle}</h1>
      <p className="mt-3 flex items-start gap-2 rounded-[20px] bg-[#fdeeda] px-4 py-3 text-base font-semibold text-[#7a3c0d]">
        <span className="mt-1 shrink-0 text-[var(--orange)]">
          <Icon path={ICONS.donate} className="h-5 w-5" />
        </span>
        {t.donIntro}
      </p>

      <div className="mt-6 space-y-5">
        <Field label={t.donChoose} error={errors["donation"]}>
          <div className="grid grid-cols-3 gap-2">
            {presets.map(([value, label]) => (
              <label
                key={value}
                className={`flex cursor-pointer flex-col items-center gap-1 rounded-[22px] border-2 px-2 py-4 text-center ${
                  packages === value
                    ? "border-[var(--orange)] bg-[#fdeeda]"
                    : "border-[var(--border)] bg-white"
                }`}
              >
                <input
                  type="radio"
                  name="don-preset"
                  aria-label={label}
                  className="sr-only"
                  checked={packages === value}
                  onChange={() => setPackages(value)}
                />
                <span dir="ltr" className="font-display text-3xl font-extrabold text-[var(--orange)]">
                  {value}
                </span>
                <span className="text-sm font-bold text-[var(--accent-deep)]">{label}</span>
              </label>
            ))}
          </div>
        </Field>

        <Field label={t.donCustom}>
          <Stepper
            value={packages}
            onChange={setPackages}
            min={1}
            max={10000}
            label={t.donPackagesLabel}
            suffix={t.packagesWord}
          />
        </Field>

        <Field label={t.donAreaLabel}>
          <select
            aria-label={t.donAreaLabel}
            className={inputCls}
            value={area}
            onChange={(e) => setArea(e.target.value)}
          >
            <option value={NEEDED_MOST}>{t.neededMost}</option>
            {AREAS.map((a) => (
              <option key={a.value} value={a.value}>
                {a[lang]}
              </option>
            ))}
          </select>
        </Field>

        <Field label={t.donorNameLabel}>
          <input
            {...FIELDS.submitDonation.name}
            aria-label={t.donorNameLabel}
            className={inputCls}
            placeholder={t.donorNamePh}
            autoComplete="name"
            value={name}
            disabled={anonymous}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>

        <Field label={t.mobileLabel} error={errors["mobile"]} note={t.donorMobileHelper}>
          <input
            aria-label={t.mobileLabel}
            className={inputCls}
            dir="ltr"
            inputMode="tel"
            autoComplete="tel"
            placeholder={t.mobilePh}
            maxLength={12}
            value={mobile}
            onChange={(e) => setMobile(formatMobile(e.target.value))}
          />
        </Field>

        <div className="flex items-center justify-between gap-4 rounded-[22px] border border-[var(--border)] bg-[#fdf6e3] px-5 py-4">
          <span onClick={() => setAnonymous((v) => !v)} className="cursor-pointer">
            <span className="block text-base font-bold text-[var(--accent-deep)]">{t.anonTitle}</span>
            <span className="block text-sm text-[var(--dim)]">{t.anonText}</span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={anonymous}
            aria-label={t.anonTitle}
            dir="ltr"
            onClick={() => setAnonymous((v) => !v)}
            className={`relative h-8 min-h-8 w-14 shrink-0 cursor-pointer rounded-full border transition-colors duration-300 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 ${
              anonymous
                ? "border-[var(--accent)] bg-[var(--accent)]"
                : "border-[var(--border)] bg-[#e7dcc0]"
            }`}
          >
            <span
              aria-hidden="true"
              className={`absolute top-1/2 h-6 w-6 -translate-y-1/2 toggle-knob rounded-full bg-white shadow transition-all duration-300 ease-in-out ${
                anonymous ? "left-[26px]" : "left-[3px]"
              }`}
            />
          </button>
        </div>
      </div>

      {/* Live summary */}
      <div className="mt-6 rounded-[24px] bg-[var(--accent-deep)] p-5 text-[var(--on-accent)]">
        <h2 className="text-lg font-bold">{t.summaryTitle}</h2>
        <dl className="mt-2 space-y-1.5 text-base">
          <div className="flex justify-between gap-3">
            <dt className="text-[#bcd8c6]">{t.summaryPackages}</dt>
            <dd dir="ltr" className="font-display font-extrabold">
              {packages}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[#bcd8c6]">{t.summaryFamilies}</dt>
            <dd dir="ltr" className="font-display font-extrabold">
              {packages}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[#bcd8c6]">{t.summaryArea}</dt>
            <dd className="text-end font-bold">{area === NEEDED_MOST ? t.neededMost : areaLabel(lang, area)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[#bcd8c6]">{t.summaryName}</dt>
            <dd className="text-end font-bold">
              {anonymous || !name.trim() ? t.keptAnonymous : name.trim()}
            </dd>
          </div>
        </dl>
        <p className="mt-2 text-sm text-[#bcd8c6]">{t.summaryNote}</p>
      </div>

      <div className="mt-4 flex gap-3 rounded-[20px] bg-[var(--mint)] p-4">
        <span className="mt-1 shrink-0 text-[var(--accent)]">
          <Icon path={ICONS.shield} />
        </span>
        <span>
          <span className="block text-base font-bold text-[var(--accent-deep)]">{t.donPrivacyTitle}</span>
          <span className="block text-sm text-[#3f5a48]">{t.donPrivacyText}</span>
        </span>
      </div>

      {formError ? (
        <div role="alert" className="mt-5 rounded-2xl border border-[var(--danger)] bg-[#fdecea] px-4 py-3">
          <p className="text-base font-bold text-[#7a1a14]">{formError}</p>
          {adminMessage ? <p className="mt-1 text-sm text-[#7a1a14]">{adminMessage}</p> : null}
        </div>
      ) : null}

      <button type="submit" disabled={submitting} className={`${orangeBtn} mt-6 w-full text-xl`}>
        {submitting ? t.sending : t.sendDonation}
      </button>
    </form>
    </>
  );
}

// ---------- Help ----------

const SAMPLE_CHAT = [
  "Assalam-o-Alaikum, main Fatima Bibi, Lyari se. Hamari family mein 6 afraad hain, ration ki madad chahiye. — 10:02 AM",
  "Wa-alaikum assalam Fatima Bibi. Aap ki request mil gayi hai. Token: SS-1042. Hamari team pehle call karegi, phir ghar aa kar tasdeeq karegi. — 10:04 AM",
  "JazakAllah. Main mobile on rakhungi. — 10:05 AM",
];

function HelpTab({ t, onOpenChat }: { t: Strings; onOpenChat: () => void }) {
  const [topic, setTopic] = useState(0);
  const [message, setMessage] = useState("");
  const [callback, setCallback] = useState(3);
  const [mobile, setMobile] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [sampleCopied, setSampleCopied] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!MOBILE_RE.test(mobile)) {
      setError(t.errMobile);
      return;
    }
    if (message.trim().length < 3) {
      setError(t.helpMsgLabel);
      return;
    }
    setError("");
    setSent(true);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-display text-3xl font-extrabold text-[var(--accent-deep)]">{t.helpTitle}</h1>
      <p className="mt-2 text-lg text-[var(--dim)]">{t.helpIntro}</p>

      {/* Sample WhatsApp chat */}
      <section className={`${cardCls} mt-6 p-6`}>
        <h2 className="text-xl font-bold text-[var(--accent-deep)]">{t.sampleTitle}</h2>
        <div dir="ltr" className="mt-4 space-y-2.5 rounded-[22px] bg-[#e7dfd3] p-4 text-left">
          <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-4 py-2.5 shadow-sm">
            <p className="text-sm text-[#1c2b21]">
              Assalam-o-Alaikum, main <strong>Fatima Bibi</strong>, Lyari se. Hamari family mein{" "}
              <strong>6 afraad</strong> hain, ration ki madad chahiye.
            </p>
            <span className="mt-1 block text-right text-xs text-[#7a8a7f]">10:02 AM</span>
          </div>
          <div className="ms-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-[#d9fdd3] px-4 py-2.5 shadow-sm">
            <p className="text-sm text-[#1c2b21]">
              Wa-alaikum assalam Fatima Bibi. Aap ki request mil gayi hai. Token: <strong>SS-1042</strong>.
              Hamari team pehle call karegi, phir ghar aa kar tasdeeq karegi.
            </p>
            <span className="mt-1 block text-right text-xs text-[#7a8a7f]">10:04 AM</span>
          </div>
          <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-4 py-2.5 shadow-sm">
            <p className="text-sm text-[#1c2b21]">JazakAllah. Main mobile on rakhungi.</p>
            <span className="mt-1 block text-right text-xs text-[#7a8a7f]">10:05 AM</span>
          </div>
        </div>
        <p className="mt-3 text-sm text-[var(--dim)]">{t.sampleNote}</p>
        <button
          type="button"
          onClick={() =>
            void copyText(SAMPLE_CHAT.join("\n")).then((ok) => {
              if (ok) {
                setSampleCopied(true);
                setTimeout(() => setSampleCopied(false), 2000);
              }
            })
          }
          className="mt-3 inline-flex items-center gap-2 rounded-full border-2 border-[var(--accent)] px-5 py-2.5 font-bold text-[var(--accent)]"
        >
          <Icon path={sampleCopied ? ICONS.check : ICONS.copy} className="h-5 w-5" />
          {sampleCopied ? t.sampleCopied : t.copySample}
        </button>
      </section>

      {/* Talk to Saathi */}
      <section className={`${cardCls} mt-4 flex flex-wrap items-center gap-4 p-6`}>
        <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#fdeeda] text-[var(--orange)]">
          <Icon path={ICONS.chat} />
          <span className="absolute end-0 top-0 h-3 w-3 rounded-full border-2 border-white bg-[#2fbf71]" />
        </span>
        <span className="min-w-48 flex-1">
          <span className="block text-lg font-bold text-[var(--accent-deep)]">{t.talkTitle}</span>
          <span className="block text-sm text-[var(--dim)]">{t.talkText}</span>
        </span>
        <button type="button" onClick={onOpenChat} className={orangeBtn}>
          {t.openChat}
        </button>
      </section>

      {/* Helpline form */}
      <section className={`${cardCls} mt-4 p-6`}>
        <h2 className="text-xl font-bold text-[var(--accent-deep)]">{t.helplineTitle}</h2>
        <p dir="ltr" className="font-display mt-1 text-start text-2xl font-extrabold text-[var(--orange)]">
          {t.helplineNumber}
        </p>
        {sent ? (
          <p role="status" className="mt-4 rounded-2xl bg-[var(--mint)] px-4 py-3 font-semibold text-[var(--accent-deep)]">
            {t.helpSent}
          </p>
        ) : (
          <form noValidate onSubmit={submit} className="mt-4 space-y-5">
            <Field label={t.topicLabel}>
              <div className="flex flex-wrap gap-2">
                {t.topics.map((label, i) => (
                  <label
                    key={label}
                    className={`flex cursor-pointer items-center rounded-full border-2 px-4 py-2.5 text-base font-bold ${
                      topic === i
                        ? "border-[var(--orange)] bg-[#fdeeda] text-[var(--orange-deep)]"
                        : "border-[var(--border)] bg-white text-[var(--dim)]"
                    }`}
                  >
                    <input
                      type="radio"
                      name="help-topic"
                      aria-label={label}
                      className="sr-only"
                      checked={topic === i}
                      onChange={() => setTopic(i)}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </Field>
            <Field label={t.helpMsgLabel}>
              <textarea
                aria-label={t.helpMsgLabel}
                className={`${inputCls} min-h-24`}
                placeholder={t.helpMsgPh}
                maxLength={500}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </Field>
            <Field label={t.callbackLabel}>
              <div className="flex flex-wrap gap-2">
                {t.callbackTimes.map((label, i) => (
                  <label
                    key={label}
                    className={`flex cursor-pointer items-center rounded-full border-2 px-4 py-2.5 text-base font-bold ${
                      callback === i
                        ? "border-[var(--accent)] bg-[var(--mint)] text-[var(--accent-deep)]"
                        : "border-[var(--border)] bg-white text-[var(--dim)]"
                    }`}
                  >
                    <input
                      type="radio"
                      name="help-callback"
                      aria-label={label}
                      className="sr-only"
                      checked={callback === i}
                      onChange={() => setCallback(i)}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </Field>
            <Field label={t.helpMobileLabel}>
              <input
                aria-label={t.helpMobileLabel}
                className={inputCls}
                dir="ltr"
                inputMode="tel"
                autoComplete="tel"
                placeholder={t.mobilePh}
                maxLength={12}
                value={mobile}
                onChange={(e) => setMobile(formatMobile(e.target.value))}
              />
            </Field>
            {error ? (
              <p role="alert" className="text-sm font-semibold text-[var(--danger)]">
                {error}
              </p>
            ) : null}
            <button type="submit" className={`${greenBtn} w-full text-xl`}>
              {t.helpSubmit}
            </button>
          </form>
        )}
      </section>

      {/* FAQs */}
      <section className="mt-8">
        <h2 className="font-display text-2xl font-bold text-[var(--accent-deep)]">{t.faqTitle}</h2>
        <div className="mt-4 space-y-3">
          {t.faqs.map(([q, a]) => (
            <details key={q} className={`${cardCls} px-6 py-4`}>
              <summary className="cursor-pointer text-lg font-bold text-[var(--accent-deep)]">{q}</summary>
              <p className="mt-2 text-base text-[var(--dim)]">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}

// ---------- Saathi chat ----------

interface ChatMsg {
  from: "saathi" | "user";
  text: string;
}

function ChatPanel({
  t,
  rtl,
  onClose,
  onGoTab,
}: {
  t: Strings;
  rtl: boolean;
  onClose: () => void;
  onGoTab: (tab: Tab) => void;
}) {
  const [messages, setMessages] = useState<ChatMsg[]>([{ from: "saathi", text: t.chatGreeting }]);
  const [input, setInput] = useState("");
  const [closing, setClosing] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Play the pop-out animation, then actually close / navigate.
  const closeWithAnimation = useCallback(
    (after: () => void) => {
      if (closing) return;
      setClosing(true);
      setTimeout(after, 220);
    },
    [closing],
  );

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const ask = useCallback(
    (question: string, replyIndex?: number) => {
      const q = question.trim();
      if (!q) return;
      let reply = t.chatFallback;
      if (replyIndex !== undefined) {
        reply = t.chatReplies[replyIndex] ?? t.chatFallback;
      } else {
        const lower = q.toLowerCase();
        const keywords: [number, string[]][] = [
          [1, ["درخواست", "request", "درخواست ڪيئن", "apply"]],
          [2, ["اسٹیٹس", "status", "اسٽيٽس", "token", "ٹوکن", "ٽوڪن"]],
          [3, ["عطیہ", "donate", "donation", "عطيو"]],
          [4, ["ہیلپ", "helpline", "ہیلپ لائن", "هيلپ", "number", "نمبر"]],
          [5, ["علاق", "area", "لياري", "لیاری"]],
          [6, ["محفوظ", "safe", "privacy", "معلومات", "cnic"]],
          [7, ["پیکج", "package", "پيڪيج", "آٹا", "اٽو"]],
          [0, ["پلیٹ فارم", "platform", "کام کرتا", "ڪم ڪري"]],
        ];
        for (const [index, words] of keywords) {
          if (words.some((w) => lower.includes(w))) {
            reply = t.chatReplies[index] ?? t.chatFallback;
            break;
          }
        }
      }
      setMessages((prev) => [...prev, { from: "user", text: q }, { from: "saathi", text: reply }]);
      setInput("");
    },
    [t],
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.chatName}
      className={`fixed inset-0 z-50 flex items-end justify-center bg-black/45 sm:items-center sm:p-4 ${closing ? "saathi-fade-out" : "saathi-fade"}`}
      onClick={() => closeWithAnimation(onClose)}
    >
      <div
        dir={rtl ? "rtl" : "ltr"}
        className={`flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] bg-[var(--surface)] text-[var(--text)] shadow-2xl sm:rounded-[28px] ${rtl ? "font-rtl" : ""} ${closing ? "saathi-pop-out" : "saathi-pop"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 bg-[var(--accent-deep)] px-5 py-4 text-[var(--on-accent)]">
          <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--orange)] text-white">
            <Icon path={ICONS.chat} />
            <span className="absolute end-0 top-0 h-3 w-3 rounded-full border-2 border-[var(--accent-deep)] bg-[#2fbf71]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-bold">{t.chatName}</span>
            <span className="block text-sm text-[#bcd8c6]">{t.chatSub}</span>
          </span>
          <button
            type="button"
            aria-label={t.chatClose}
            onClick={() => closeWithAnimation(onClose)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/15 text-white"
          >
            <Icon path={ICONS.x} className="h-5 w-5" />
          </button>
        </div>

        <div ref={scrollRef} className="min-h-56 flex-1 space-y-2.5 overflow-y-auto bg-[var(--bg)] px-4 py-4">
          {messages.map((m, i) => (
            <div
              key={i}
              className={`max-w-[85%] rounded-[20px] px-4 py-2.5 text-base shadow-sm ${
                m.from === "user"
                  ? "ms-auto rounded-ee-md bg-[var(--accent)] text-[var(--on-accent)]"
                  : "me-auto rounded-es-md bg-white text-[var(--text)]"
              }`}
            >
              {m.text}
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 px-4 pt-3">
          {t.chatChips.map((chip, i) => (
            <button
              key={chip}
              type="button"
              onClick={() => ask(chip, i)}
              className="rounded-full border border-[var(--orange)] bg-[#fdeeda] px-3.5 py-1.5 text-sm font-bold text-[var(--orange-deep)]"
              style={{ minHeight: "2.25rem" }}
            >
              {chip}
            </button>
          ))}
        </div>

        <form
          className="flex items-center gap-2 px-4 py-3 pb-safe"
          onSubmit={(e) => {
            e.preventDefault();
            ask(input);
          }}
        >
          <input
            aria-label={t.chatPlaceholder}
            className={`${inputCls} flex-1`}
            placeholder={t.chatPlaceholder}
            maxLength={300}
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button
            type="submit"
            aria-label={t.chatSend}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--orange)] text-white shadow-md"
          >
            <Icon path={ICONS.send} className="h-5 w-5" />
          </button>
        </form>
        <div className="flex gap-2 px-4 pb-4">
          <button
            type="button"
            onClick={() => closeWithAnimation(() => onGoTab("request"))}
            className="flex-1 rounded-full border-2 border-[var(--accent)] px-3 py-2 text-sm font-bold text-[var(--accent)]"
          >
            {t.navRequest}
          </button>
          <button
            type="button"
            onClick={() => closeWithAnimation(() => onGoTab("donate"))}
            className="flex-1 rounded-full border-2 border-[var(--orange)] px-3 py-2 text-sm font-bold text-[var(--orange-deep)]"
          >
            {t.navDonate}
          </button>
          <button
            type="button"
            onClick={() => closeWithAnimation(() => onGoTab("help"))}
            className="flex-1 rounded-full border-2 border-[var(--border)] px-3 py-2 text-sm font-bold text-[var(--accent-deep)]"
          >
            {t.navHelp}
          </button>
        </div>
      </div>
    </div>
  );
}


// ---------- loading overlay (like Ahmed's shared project) ----------

function LoadingOverlay({ t, donation = false }: { t: Strings; donation?: boolean }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={donation ? t.loadingDonTitle : t.loadingTitle}
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-[#faf3e3]/97 px-6 text-center backdrop-blur-sm"
    >
      <div className="rounded-[28px] bg-white p-5 shadow-[0_18px_40px_rgba(10,61,38,0.18)]">
        <Logo large />
      </div>
      <div className="relative mt-8 h-20 w-20">
        <span className="absolute inset-0 rounded-full border-[6px] border-[#e4f2e8]" />
        <span className="absolute inset-0 animate-spin rounded-full border-[6px] border-transparent border-t-[#0e5c38] border-e-[#e06a1b]" />
        <span className="absolute inset-0 flex items-center justify-center text-[var(--orange)]">
          <Icon path={donation ? ICONS.donate : ICONS.package} className="h-8 w-8" />
        </span>
      </div>
      <h2 className="font-display mt-6 text-2xl font-extrabold text-[var(--accent-deep)]">
        {donation ? t.loadingDonTitle : t.loadingTitle}
      </h2>
      <p className="mt-2 max-w-sm text-base text-[var(--dim)]">{t.loadingText}</p>
      <div className="mt-6 flex gap-2" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="h-3 w-3 animate-bounce rounded-full bg-[var(--orange)]"
            style={{ animationDelay: `${i * 160}ms` }}
          />
        ))}
      </div>
    </div>
  );
}

async function minLoadingDelay(startedAt: number) {
  const remaining = 1100 - (Date.now() - startedAt);
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
}

// ---------- slip modal ----------

function SlipModal({
  t,
  lang,
  slip,
  slipData,
  canCancel,
  active,
  onClose,
  onAnother,
  onCheckStatus,
  onCancelled,
}: {
  t: Strings;
  lang: Lang;
  slip: SlipView;
  slipData: SlipData;
  canCancel: boolean;
  active: ActiveRequest | null;
  onClose: () => void;
  onAnother: () => void;
  onCheckStatus: () => void;
  onCancelled: () => void;
}) {
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState("");
  const isDonation = slip.kind === "donation";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={slipData.title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
    >
      <div className="slip-modal max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-[28px] bg-[#fffdf7] text-[var(--text)] shadow-2xl">
        {!cancelling ? (
          <div className="px-5 py-4">
            <div className="text-center">
              <div className="flex justify-center [&>img]:h-9 [&>img]:max-w-[150px]">
                <Logo />
              </div>
              <span
                className={`mx-auto mt-2 flex h-11 w-11 items-center justify-center rounded-full text-white ${
                  isDonation ? "bg-[var(--orange)]" : "bg-[var(--accent)]"
                }`}
              >
                <Icon path={isDonation ? ICONS.donate : ICONS.check} />
              </span>
              <h2 className="font-display mt-1 text-2xl font-extrabold text-[var(--accent-deep)]">
                {isDonation ? t.donSuccessTitle : t.successTitle}
              </h2>
              <p className="text-sm text-[var(--dim)]">{isDonation ? t.donSlipTitle : t.successText}</p>
            </div>

            <div
              className={`mt-4 flex items-center gap-3 rounded-[22px] border-2 px-4 py-3 ${
                isDonation ? "border-[var(--orange)] bg-[#fdf0e2]" : "border-[var(--accent)] bg-[var(--mint)]"
              }`}
            >
              <div className="min-w-0 flex-1 text-center">
                <span className="block text-sm font-semibold text-[#3f5a48]">{slipData.referenceLabel}</span>
                <span dir="ltr" className="font-display block text-3xl font-extrabold tracking-wide text-[var(--accent-deep)]">
                  {slip.reference}
                </span>
                <span className="block text-xs font-semibold text-[#3f5a48]">{t.qrTitle}</span>
              </div>
              <QrCanvas value={slip.reference} label={t.qrTitle} size="h-24 w-24" />
            </div>
            <p className="mt-1.5 text-center text-xs text-[var(--dim)]">{t.qrText}</p>

            <dl className="mt-2">
              {slipData.rows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-3 border-b border-dashed border-[var(--border)] py-1.5 text-base"
                >
                  <dt className="text-[var(--dim)]">{row.label}</dt>
                  <dd
                    dir={/^[0-9+\- ]+$/.test(row.value) ? "ltr" : undefined}
                    className="text-end font-bold text-[var(--accent-deep)]"
                  >
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>

            {isDonation && (
              <p className="mt-3 rounded-[18px] bg-[#fdeeda] px-4 py-3 text-sm font-semibold text-[#7a3c0d]">
                {t.donTeamBox}
              </p>
            )}

            <div className="mt-4 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => void downloadSlipPng(slipData).catch(() => setError(t.errGeneric))}
                className={greenBtn}
              >
                {t.downloadPng}
              </button>
              <button
                type="button"
                onClick={() => void downloadSlipPdf(slipData).catch(() => setError(t.errGeneric))}
                className="rounded-full border-2 border-[var(--accent)] px-6 py-3.5 text-lg font-bold text-[var(--accent)]"
              >
                {t.downloadPdf}
              </button>
              <CopyIdButton t={t} value={slip.reference} />
            </div>
            {error ? (
              <p role="alert" className="mt-2 text-center text-sm font-semibold text-[var(--danger)]">
                {error}
              </p>
            ) : null}
            <div className="mt-3 flex gap-2.5">
              <button type="button" onClick={onClose} className={`${orangeBtn} flex-1`}>
                {t.goHome}
              </button>
              {!isDonation && (
                <button
                  type="button"
                  onClick={onCheckStatus}
                  className="flex-1 rounded-full bg-[var(--accent)] px-4 py-3.5 font-bold text-[var(--on-accent)] shadow-[0_8px_20px_rgba(14,92,56,0.3)]"
                >
                  {t.checkStatusBtn}
                </button>
              )}
              {isDonation && (
                <button
                  type="button"
                  onClick={onAnother}
                  className="flex-1 rounded-full border-2 border-[var(--orange)] px-4 py-3.5 font-bold text-[var(--orange-deep)]"
                >
                  {t.anotherDonation}
                </button>
              )}
            </div>
            {canCancel && active && (
              <div className="mt-2.5">
                <button
                  type="button"
                  onClick={() => setCancelling(true)}
                  className="w-full rounded-full border-2 border-[var(--danger)] px-6 py-3 font-bold text-[var(--danger)] transition active:scale-[0.98]"
                >
                  {t.cancelRequest}
                </button>
              </div>
            )}
            <span className="sr-only">{lang}</span>
          </div>
        ) : (
          <div className="px-5 py-5">
            {active && (
              <CancelFlow
                t={t}
                active={active}
                onCancelled={onCancelled}
                onBack={() => setCancelling(false)}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
