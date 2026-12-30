import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import {
  AlertTriangle, BadgeCheck, CheckCircle2, ClipboardList, Download, Eye, EyeOff, HandHeart,
  Home, LayoutDashboard, Lock, LogOut, Mail, MapPin, Moon, Package, Phone, Plus, RotateCcw, Search, Sun,
  Trash2, Truck, UserCheck, Users, X, XCircle,
} from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { STR, LANGS, type Lang, type Dict } from "./i18n";

const FIELDS = actionFields<typeof Actions>();

type Data = ApiResponse<typeof api, "getAll">;
type Req = Data["requests"][number];
type Donor = Data["donors"][number];
type ReqStatus = Req["status"];
type Tab = "dashboard" | "requests" | "donors";

const PIPELINE: ReqStatus[] = ["new", "called", "visit_pending", "verified", "delivered", "rejected"];
const AREAS = ["Korangi", "Orangi Town", "Mehmoodabad", "Lyari", "North Karachi", "Malir", "Landhi", "Gulshan-e-Iqbal", "Nazimabad", "PECHS", "Clifton", "SITE Area", "Baldia Town", "Surjani Town", "New Karachi", "Federal B Area", "Shah Faisal", "Bin Qasim", "Gadap", "Other Karachi area"];

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" });
}
function ago(iso: string, t: Dict) {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 60) return mins <= 1 ? t.agoNow : t.agoMin(mins);
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return t.agoHours(hrs);
  const days = Math.floor(hrs / 24);
  return days === 1 ? t.agoYesterday : t.agoDays(days);
}
const money = (n: number) => `Rs ${n.toLocaleString("en-PK")}`;

function Badge({ children, tone = "soft" }: { children: ReactNode; tone?: "soft" | "orange" | "red" | "green" }) {
  const cls = tone === "orange" ? "bg-[var(--orange-soft)] text-[var(--orange)]"
    : tone === "red" ? "bg-[var(--red-soft)] text-[var(--red)]"
    : tone === "green" ? "bg-[var(--accent)] text-[var(--on-accent)]"
    : "bg-[var(--accent-soft)] text-[var(--accent)]";
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{children}</span>;
}


// Activity rows are stored in English; render them in the chosen language.
const EN_STATUS: Record<string, string> = {
  "New request — call pending": "new", "Phone call done": "called",
  "Home verification visit pending": "visit_pending", "Verified — delivery pending": "verified",
  "Ration delivered": "delivered", "Rejected after verification": "rejected", "Cancelled": "cancelled",
};
const EN_DONOR: Record<string, string> = {
  "New donor": "new", "Team contacted donor": "contacted",
  "Donation collected": "collected", "Thank-you sent": "thanked",
};
function localizeActivity(text: string, t: Dict): string {
  let m = text.match(/^Request (SS-\d+) created \((.+?)(?:, \d+ packages?)?\)\.$/);
  if (m) return t.actRequestCreated(m[1] ?? "", m[2] ?? "");
  m = text.match(/^Donor (.+?) \((DON-\d+)\) added \(ration area: (.+?)\)\. Team will contact them\.$/);
  if (m) return t.actDonorAdded(m[1] ?? "", m[2] ?? "", m[3] === "Where it is needed most" ? t.neededMost : (m[3] ?? ""));
  m = text.match(/^(SS-\d+): (.+?)(?: — (.+))?\.?$/);
  if (m && EN_STATUS[m[2] ?? ""]) {
    const label = t.status[EN_STATUS[m[2] ?? ""] ?? ""] ?? m[2];
    return `${m[1]}: ${label}${m[3] ? ` — ${m[3]}` : ""}`;
  }
  m = text.match(/^(.+?): (.+?)\.$/);
  if (m && EN_DONOR[m[2] ?? ""]) return `${m[1]}: ${t.donorStatus[EN_DONOR[m[2] ?? ""] ?? ""] ?? m[2]}`;
  return text;
}

function urgencyBadge(u: Req["urgency"], t: Dict) {
  if (u === "very_urgent") return <Badge tone="red"><AlertTriangle size={12} /> {t.veryUrgent}</Badge>;
  if (u === "urgent") return <Badge tone="orange">{t.urgent}</Badge>;
  return null;
}

function AdminPortal({ lang, pickLang, theme, toggleTheme, adminToken, onLogout }: { lang: Lang; pickLang: (l: Lang) => void; theme: "light" | "dark"; toggleTheme: () => void; adminToken: string; onLogout: () => void }) {
  const t = STR[lang];
  const dir = lang === "en" ? "ltr" : "rtl";
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("dashboard");
  const [statusFilter, setStatusFilter] = useState<ReqStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [areaFilter, setAreaFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedDonorId, setSelectedDonorId] = useState<number | null>(null);
  const [showAddReq, setShowAddReq] = useState(false);
  const [showAddDonor, setShowAddDonor] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const data = useQuery({ queryKey: ["admin"], queryFn: () => api.getAll({ adminToken }), refetchInterval: 30000 });
  useEffect(() => {
    if (data.data && !data.data.isOwner) onLogout();
  }, [data.data, onLogout]);
  useEffect(() => {
    // Session expired or was revoked server-side: return to the login
    // screen instead of showing a dead dashboard.
    if (data.error instanceof Error && /login|log in/i.test(data.error.message)) onLogout();
  }, [data.error, onLogout]);
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin"] });
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : t.loadFailed);
  const ok = (msg: string) => { setNotice(msg); setError(""); };

  const seed = useMutation({ mutationFn: () => api.seedDemo({ adminToken }), onSuccess: () => { ok(t.msgDemoLoaded); invalidate(); }, onError: fail });
  const clearDemo = useMutation({ mutationFn: () => api.clearDemo({ adminToken }), onSuccess: () => { ok(t.msgDemoRemoved); setSelectedId(null); invalidate(); }, onError: fail });
  const setStatus = useMutation({
    mutationFn: (v: { id: number; status: ReqStatus; note?: string }) => api.updateRequestStatus({ adminToken, id: v.id, status: v.status, note: v.note ?? "" }),
    onSuccess: (r) => { ok(`${r.request.token}: ${t.status[r.request.status] ?? r.request.status}`); invalidate(); },
    onError: fail,
  });
  const addNote = useMutation({
    mutationFn: (v: { id: number; note: string }) => api.addRequestNote({ adminToken, ...v }),
    onSuccess: () => { ok(t.msgNoteSaved); invalidate(); }, onError: fail,
  });
  const delReq = useMutation({ mutationFn: (id: number) => api.deleteRequest({ adminToken, id }), onSuccess: () => { ok(t.msgRequestDeleted); setSelectedId(null); invalidate(); }, onError: fail });
  const donorStatus = useMutation({
    mutationFn: (v: { id: number; status: Donor["status"] }) => api.updateDonorStatus({ adminToken, ...v }),
    onSuccess: (r) => { ok(`${r.donor.name}: ${t.donorStatus[r.donor.status] ?? r.donor.status}`); invalidate(); }, onError: fail,
  });
  const delDonor = useMutation({ mutationFn: (id: number) => api.deleteDonor({ adminToken, id }), onSuccess: () => { ok(t.msgDonorDeleted); setSelectedDonorId(null); invalidate(); }, onError: fail });

  const requests = useMemo(() => data.data?.requests ?? [], [data.data]);
  const donors = useMemo(() => data.data?.donors ?? [], [data.data]);
  const activity = data.data?.activity ?? [];
  const hasDemo = requests.some((r) => r.isDemo) || donors.some((d) => d.isDemo);
  const selected = requests.find((r) => r.id === selectedId) ?? null;
  const selectedDonor = donors.find((d) => d.id === selectedDonorId) ?? null;

  const counts = useMemo(() => {
    const c = {} as Record<ReqStatus, number>;
    for (const s of [...PIPELINE, "cancelled" as ReqStatus]) c[s] = requests.filter((r) => r.status === s).length;
    return c;
  }, [requests]);
  const stats = {
    active: requests.filter((r) => !["delivered", "rejected", "cancelled"].includes(r.status)).length,
    deliveryPackages: requests.filter((r) => r.status === "verified").reduce((a, r) => a + r.packages, 0),
    deliveredPackages: requests.filter((r) => r.status === "delivered").reduce((a, r) => a + r.packages, 0),
    donorPackages: donors.reduce((a, d) => a + d.packages, 0),
    donorCash: donors.reduce((a, d) => a + d.amount, 0),
    donorsWaiting: donors.filter((d) => d.status === "new").length,
  };
  const areasPresent = useMemo(() => [...new Set([...requests.map((r) => r.area), ...donors.map((d) => d.area)].filter(Boolean))].sort(), [requests, donors]);

  const q = search.trim().toLowerCase();
  const filteredReqs = requests.filter((r) =>
    (statusFilter === "all" || r.status === statusFilter) &&
    (areaFilter === "all" || r.area === areaFilter) &&
    (!q || [r.name, r.token, r.mobile, r.area, r.cnic, r.cnicMasked].join(" ").toLowerCase().includes(q)));
  const filteredDonors = donors.filter((d) =>
    (areaFilter === "all" || d.area === areaFilter) &&
    (!q || [d.name, d.code, d.mobile, d.area].join(" ").toLowerCase().includes(q)));
  const attention = requests
    .filter((r) => ["new", "visit_pending", "verified"].includes(r.status))
    .sort((a, b) => Number(a.isDemo) - Number(b.isDemo) || new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    .slice(0, 6);

  function exportCsv() {
    const rows = [["Token", "Name", "Mobile", "CNIC", "Area", "Family", "Packages", "Urgency", "Status", "Date"],
      ...filteredReqs.map((r) => [r.token, r.name, r.mobile, r.cnic || r.cnicMasked, r.area, String(r.familySize), String(r.packages), r.urgency, t.status[r.status] ?? r.status, fmtDate(r.createdAt)])];
    // Neutralise spreadsheet formula injection: a cell starting with
    // =, +, -, @ (or tab/CR) is prefixed so Excel/Sheets show it as text.
    const safeCell = (c: string) => (/^[=+\-@\t\r]/.test(c) ? `'${c}` : c);
    const csv = rows.map((row) => row.map((c) => `"${safeCell(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = "safar-saathi-requests.csv"; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div dir={dir} lang={lang} className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto w-full max-w-5xl px-4 pb-28 pt-4">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="urdu text-2xl font-bold text-[var(--accent)]">{t.title}</p>
            <p className="text-sm text-[var(--dim)]">{t.subtitle}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-full border border-[var(--border)] bg-[var(--surface)] p-1" role="group" aria-label="Language / زبان / ٻولي">
                {LANGS.map((l) => (
                  <button key={l.code} type="button" aria-label={l.label} aria-pressed={lang === l.code} onClick={() => pickLang(l.code)}
                    className={`rounded-full px-3.5 py-1.5 text-sm font-bold ${lang === l.code ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--dim)]"}`}>
                    {l.label}
                  </button>
                ))}
              </div>
              <button type="button" onClick={toggleTheme} aria-pressed={theme === "dark"}
                aria-label={theme === "dark" ? t.themeLight : t.themeDark}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm font-bold text-[var(--text)]">
                {theme === "dark" ? <Sun size={16} className="text-[var(--orange)]" /> : <Moon size={16} className="text-[var(--accent)]" />}
                {theme === "dark" ? t.themeLight : t.themeDark}
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setShowAddReq(true)} className="flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]">
              <Plus size={16} /> {t.addRequest}
            </button>
            <button type="button" onClick={() => setShowAddDonor(true)} className="flex items-center gap-1.5 rounded-full bg-[var(--orange)] px-4 py-2 text-sm font-semibold text-[var(--on-orange)]">
              <HandHeart size={16} /> {t.addDonor}
            </button>
            <button type="button" onClick={onLogout} className="flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-semibold text-[var(--text)]">
              <LogOut size={16} /> {t.logout}
            </button>
          </div>
        </header>


        <nav aria-label={t.dashboard} className="mt-4 grid grid-cols-3 gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] p-1 shadow-sm">
          {([
            ["dashboard", t.dashboard, LayoutDashboard],
            ["requests", `${t.requests} (${stats.active})`, ClipboardList],
            ["donors", `${t.donors} (${donors.length})`, HandHeart],
          ] as const).map(([key, label, Icon]) => (
            <button key={key} type="button" aria-label={label} aria-current={tab === key ? "page" : undefined}
              onClick={() => setTab(key)}
              className={`flex items-center justify-center gap-1.5 rounded-full px-1.5 py-2 text-xs font-bold leading-tight sm:text-sm ${tab === key ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--dim)]"}`}>
              <Icon size={16} className="shrink-0" /> <span className="text-center">{label}</span>
            </button>
          ))}
        </nav>

        {data.data && !data.data.isOwner && (
          <p className="mt-4 rounded-2xl bg-[var(--orange-soft)] px-4 py-3 text-sm font-medium text-[var(--orange)]">
            {lang === "en" ? "Demo view — real requests and donations are visible to the owner only." : lang === "sd" ? "ڊيمو منظر — اصل درخواستون ۽ عطيا صرف مالڪ کي نظر اچن ٿا." : "ڈیمو منظر — اصل درخواستیں اور عطیات صرف مالک کو نظر آتے ہیں۔"}
          </p>
        )}
        {hasDemo && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed border-[var(--orange)] bg-[var(--orange-soft)] px-4 py-3 text-sm">
            <span>{t.demoBanner}</span>
            <button type="button" onClick={() => clearDemo.mutate()} disabled={clearDemo.isPending} className="rounded-full bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--orange)]">
              {t.demoRemove}
            </button>
          </div>
        )}
        {notice && <p role="status" className="anim-page mt-3 rounded-xl bg-[var(--accent-soft)] px-4 py-2.5 text-sm font-medium text-[var(--accent)]">{notice}</p>}
        {error && <p role="alert" className="anim-page mt-3 rounded-xl bg-[var(--red-soft)] px-4 py-2.5 text-sm font-medium text-[var(--red)]">{error}</p>}

        {data.isPending && <p className="py-16 text-center text-[var(--dim)]">{t.loading}</p>}
        {data.error && (
          <div className="py-16 text-center">
            <p className="text-[var(--red)]">{data.error instanceof Error ? data.error.message : t.loadFailed}</p>
            <button type="button" onClick={() => data.refetch()} className="mt-3 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]">{t.retry}</button>
          </div>
        )}

        {data.data && requests.length === 0 && donors.length === 0 && (
          <div className="mt-10 rounded-3xl bg-[var(--surface)] p-8 text-center shadow-sm">
            <ClipboardList className="mx-auto text-[var(--accent)]" size={40} />
            <p className="urdu mt-2 text-xl font-semibold">{t.emptyTitle}</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-[var(--dim)]">{t.emptyBody}</p>
            <button type="button" onClick={() => seed.mutate()} disabled={seed.isPending} className="mt-4 rounded-full bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--on-accent)]">
              {seed.isPending ? t.loadingDemo : t.loadDemo}
            </button>
          </div>
        )}

        {data.data && (
          <>
            {/* Pipeline */}
            <section aria-label="Verification pipeline" className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-6">
              {PIPELINE.map((s, i) => (
                <button key={s} type="button" aria-label={`Filter: ${t.status[s] ?? s}`}
                  onClick={() => { setStatusFilter(statusFilter === s ? "all" : s); setTab("requests"); }}
                  className={`rounded-2xl p-3 text-start shadow-sm transition ${statusFilter === s ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface)]"}`}>
                  <span className={`text-xs font-bold ${statusFilter === s ? "" : "text-[var(--dim)]"}`}>{t.step} {i + 1}</span>
                  <span className="block text-2xl font-extrabold leading-tight">{counts[s]}</span>
                  <span className="block text-sm font-semibold leading-snug">{t.status[s] ?? s}</span>
                </button>
              ))}
            </section>

            {tab === "dashboard" && (
              <div key="dashboard" className="anim-page mt-6 grid gap-6 md:grid-cols-2">
                <section aria-label="Summary">
                  <h2 className="urdu text-lg font-bold text-[var(--accent)]">{t.summary}</h2>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Stat icon={<ClipboardList size={18} />} label={t.activeRequests} value={String(stats.active)} />
                    <Stat icon={<Package size={18} />} label={t.deliveryPackages} value={String(stats.deliveryPackages)} />
                    <Stat icon={<Truck size={18} />} label={t.deliveredPackages} value={String(stats.deliveredPackages)} />
                    <Stat icon={<Users size={18} />} label={t.totalDonors} value={String(donors.length)} />
                    <Stat icon={<HandHeart size={18} />} label={t.donorPackages} value={String(stats.donorPackages)} />
                    <Stat icon={<Phone size={18} />} label={t.donorsWaiting} value={String(stats.donorsWaiting)} />
                  </div>
                  <p className="mt-3 rounded-2xl bg-[var(--surface)] p-4 text-sm shadow-sm">
                    {t.cashPledge} <strong>{money(stats.donorCash)}</strong>
                    <span className="block text-xs text-[var(--dim)]">{t.packageRule}</span>
                  </p>
                </section>

                <section aria-label="Needs attention">
                  <h2 className="urdu text-lg font-bold text-[var(--accent)]">{t.attention} <span className="text-sm font-normal text-[var(--dim)]">{t.attentionSub}</span></h2>
                  <div className="mt-2 space-y-2">
                    {attention.length === 0 && <p className="rounded-2xl bg-[var(--surface)] p-4 text-sm text-[var(--dim)] shadow-sm">{t.noPending}</p>}
                    {attention.map((r) => (
                      <button key={r.id} type="button" onClick={() => setSelectedId(r.id)} className="flex w-full items-center justify-between gap-3 rounded-2xl bg-[var(--surface)] p-3.5 text-start shadow-sm">
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-2 font-semibold">{r.name} {urgencyBadge(r.urgency, t)}</span>
                          <span className="block text-xs text-[var(--dim)]">{r.token} · {r.area} · {ago(r.createdAt, t)}</span>
                        </span>
                        <Badge tone="orange">{t.statusNext[r.status] ?? ""}</Badge>
                      </button>
                    ))}
                  </div>
                </section>


                <section aria-label={t.latestRequests}>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="urdu text-lg font-bold text-[var(--accent)]">{t.latestRequests}</h2>
                    <button type="button" onClick={() => setTab("requests")} className="text-sm font-bold text-[var(--accent)] underline">{t.viewAll}</button>
                  </div>
                  <div className="mt-2 space-y-2">
                    {requests.length === 0 && <p className="rounded-2xl bg-[var(--surface)] p-4 text-sm text-[var(--dim)] shadow-sm">{t.noRequestsFilter}</p>}
                    {requests.slice(0, 5).map((r) => (
                      <button key={r.id} type="button" onClick={() => setSelectedId(r.id)} className="w-full rounded-2xl bg-[var(--surface)] p-3.5 text-start shadow-sm">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg bg-[var(--accent)] px-2 py-0.5 text-xs font-bold text-[var(--on-accent)]">{r.token}</span>
                          <span className="font-bold">{r.name}</span>
                          {urgencyBadge(r.urgency, t)}
                          {hasDemo && (r.isDemo ? <Badge tone="orange">{t.demo}</Badge> : <Badge tone="green">{lang === "en" ? "Real" : "اصل"}</Badge>)}
                          <span className="ms-auto"><Badge tone={r.status === "rejected" ? "red" : r.status === "delivered" ? "green" : "soft"}>{t.status[r.status] ?? r.status}</Badge></span>
                        </span>
                        <span className="mt-1 block text-xs text-[var(--dim)]">{r.area} · {r.familySize} {t.people} · {r.packages} {t.pkg} · {ago(r.createdAt, t)}</span>
                      </button>
                    ))}
                  </div>
                </section>

                <section aria-label={t.latestDonations}>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="urdu text-lg font-bold text-[var(--accent)]">{t.latestDonations}</h2>
                    <button type="button" onClick={() => setTab("donors")} className="text-sm font-bold text-[var(--accent)] underline">{t.viewAll}</button>
                  </div>
                  <div className="mt-2 space-y-2">
                    {donors.length === 0 && <p className="rounded-2xl bg-[var(--surface)] p-4 text-sm text-[var(--dim)] shadow-sm">{t.noDonorsFilter}</p>}
                    {donors.slice(0, 5).map((d) => (
                      <button key={d.id} type="button" onClick={() => setSelectedDonorId(d.id)} className="w-full rounded-2xl bg-[var(--surface)] p-3.5 text-start shadow-sm">
                        <span className="flex flex-wrap items-center gap-2">
                          <HandHeart size={16} className="text-[var(--orange)]" />
                          {d.code && <span className="rounded-lg bg-[var(--orange)] px-2 py-0.5 text-xs font-bold text-[var(--on-orange)]">{d.code}</span>}
                          <span className="font-bold">{d.name}</span>
                          {hasDemo && (d.isDemo ? <Badge tone="orange">{t.demo}</Badge> : <Badge tone="green">{lang === "en" ? "Real" : "اصل"}</Badge>)}
                          <span className="ms-auto"><Badge tone={d.status === "new" ? "orange" : "soft"}>{t.donorStatus[d.status] ?? d.status}</Badge></span>
                        </span>
                        <span className="mt-1 block text-xs text-[var(--dim)]">
                          {t.rationArea}: {d.area === "Where it is needed most" || !d.area ? t.neededMost : d.area}
                          {d.packages > 0 ? ` · ${d.packages} ${t.rationPackages}` : ""}
                          {d.amount > 0 ? ` · ${money(d.amount)}` : ""}
                          {` · ${ago(d.createdAt, t)}`}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>

                <section aria-label="Recent activity" className="md:col-span-2">
                  <h2 className="urdu text-lg font-bold text-[var(--accent)]">{t.recentActivity}</h2>
                  <ul className="mt-2 divide-y divide-[var(--border)] rounded-2xl bg-[var(--surface)] px-4 shadow-sm">
                    {activity.slice(0, 10).map((a) => (
                      <li key={a.id} className="flex items-baseline justify-between gap-3 py-2.5 text-sm">
                        <span>{localizeActivity(a.text, t)}</span>
                        <span className="shrink-0 text-xs text-[var(--dim)]">{ago(a.createdAt, t)}</span>
                      </li>
                    ))}
                    {activity.length === 0 && <li className="py-3 text-sm text-[var(--dim)]">{t.noActivity}</li>}
                  </ul>
                </section>
              </div>
            )}

            {tab !== "dashboard" && (
              <div key={tab} className="anim-page mt-5">
                <div className="flex flex-wrap gap-2">
                  <label className="relative min-w-52 flex-1">
                    <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
                    <input aria-label={t.searchLabel} maxLength={100} value={search} onChange={(e) => setSearch(e.target.value)}
                      placeholder={t.searchPlaceholder} className="w-full rounded-full border border-[var(--border)] bg-[var(--surface)] py-2.5 ps-9 pe-4 text-sm outline-none focus:border-[var(--accent)]" />
                  </label>
                  <select aria-label={t.areaFilterLabel} value={areaFilter} onChange={(e) => setAreaFilter(e.target.value)}
                    className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm">
                    <option value="all">{t.allAreas}</option>
                    {areasPresent.map((a) => <option key={a} value={a}>{a}</option>)}
                  </select>
                  {tab === "requests" && (
                    <>
                      <select aria-label={t.statusFilterLabel} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as ReqStatus | "all")}
                        className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm">
                        <option value="all">{t.allStatuses}</option>
                        {[...PIPELINE, "cancelled" as ReqStatus].map((s) => <option key={s} value={s}>{t.status[s] ?? s} ({counts[s]})</option>)}
                      </select>
                      <button type="button" onClick={exportCsv} className="flex items-center gap-1.5 rounded-full bg-[var(--surface-alt)] px-4 py-2.5 text-sm font-semibold">
                        <Download size={15} /> CSV
                      </button>
                    </>
                  )}
                </div>

                {tab === "requests" && (
                  <div className="mt-3 space-y-2">
                    {filteredReqs.length === 0 && <Empty text={t.noRequestsFilter} />}
                    {filteredReqs.map((r) => (
                      <button key={r.id} type="button" onClick={() => setSelectedId(r.id)} className="w-full rounded-2xl bg-[var(--surface)] p-4 text-start shadow-sm">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg bg-[var(--accent)] px-2 py-0.5 text-xs font-bold text-[var(--on-accent)]">{r.token}</span>
                          <span className="font-bold">{r.name}</span>
                          {urgencyBadge(r.urgency, t)}
                          {hasDemo && (r.isDemo ? <Badge tone="orange">{t.demo}</Badge> : <Badge tone="green">{lang === "en" ? "Real" : "اصل"}</Badge>)}
                          <span className="ms-auto"><Badge tone={r.status === "rejected" ? "red" : r.status === "delivered" ? "green" : "soft"}>{t.status[r.status] ?? r.status}</Badge></span>
                        </span>
                        <span className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-[var(--dim)]">
                          <span className="inline-flex items-center gap-1"><MapPin size={13} /> {r.area}</span>
                          <span className="inline-flex items-center gap-1"><Users size={13} /> {r.familySize} {t.people} · {r.packages} {t.pkg}</span>
                          <span className="inline-flex items-center gap-1"><Phone size={13} /> {r.mobile}</span>
                          <span>{ago(r.createdAt, t)}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {tab === "donors" && (
                  <div className="mt-3 space-y-2">
                    {filteredDonors.length === 0 && <Empty text={t.noDonorsFilter} />}
                    {filteredDonors.map((d) => (
                      <button key={d.id} type="button" onClick={() => setSelectedDonorId(d.id)} className="w-full rounded-2xl bg-[var(--surface)] p-4 text-start shadow-sm">
                        <span className="flex flex-wrap items-center gap-2">
                          <HandHeart size={17} className="text-[var(--orange)]" />
                          {d.code && <span className="rounded-lg bg-[var(--orange)] px-2 py-0.5 text-xs font-bold text-[var(--on-orange)]">{d.code}</span>}
                          <span className="font-bold">{d.name}</span>
                          {hasDemo && (d.isDemo ? <Badge tone="orange">{t.demo}</Badge> : <Badge tone="green">{lang === "en" ? "Real" : "اصل"}</Badge>)}
                          <span className="ms-auto"><Badge tone={d.status === "new" ? "orange" : "soft"}>{t.donorStatus[d.status] ?? d.status}</Badge></span>
                        </span>
                        <span className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-[var(--dim)]">
                          <span className="inline-flex items-center gap-1"><MapPin size={13} /> {t.rationArea}: {d.area === "Where it is needed most" || !d.area ? t.neededMost : d.area}</span>
                          {d.packages > 0 && <span>{d.packages} {t.rationPackages}</span>}
                          {d.amount > 0 && <span>{money(d.amount)}</span>}
                          <span className="inline-flex items-center gap-1"><Phone size={13} /> {d.mobile}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>

      {/* Bottom nav */}
      <nav aria-label={t.title} className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] bg-[var(--surface)] pb-safe">
        <div className="mx-auto grid max-w-5xl grid-cols-3">
          {([
            ["dashboard", t.dashboard, LayoutDashboard],
            ["requests", `${t.requests} (${stats.active})`, ClipboardList],
            ["donors", `${t.donors} (${donors.length})`, HandHeart],
          ] as const).map(([key, label, Icon]) => (
            <button key={key} type="button" aria-label={label} aria-current={tab === key ? "page" : undefined}
              onClick={() => setTab(key)}
              className={`flex flex-col items-center gap-0.5 py-2.5 text-xs font-semibold ${tab === key ? "text-[var(--accent)]" : "text-[var(--dim)]"}`}>
              <Icon size={20} />
              <span className="px-1 text-center text-xs leading-tight sm:text-sm">{label}</span>
            </button>
          ))}
        </div>
      </nav>

      {selected && (
        <RequestDetail t={t} req={selected} history={activity.filter((a) => a.requestId === selected.id)}
          busy={setStatus.isPending}
          onClose={() => setSelectedId(null)}
          onStatus={(status, note) => setStatus.mutate({ id: selected.id, status, note })}
          onNote={(note) => addNote.mutate({ id: selected.id, note })}
          onDelete={() => delReq.mutate(selected.id)} />
      )}
      {selectedDonor && (
        <DonorDetail t={t} donor={selectedDonor} history={activity.filter((a) => a.donorId === selectedDonor.id)}
          onClose={() => setSelectedDonorId(null)}
          onStatus={(status) => donorStatus.mutate({ id: selectedDonor.id, status })}
          onDelete={() => delDonor.mutate(selectedDonor.id)} />
      )}
      {showAddReq && <AddRequestForm t={t} adminToken={adminToken} onClose={() => setShowAddReq(false)} onDone={(msg) => { setShowAddReq(false); ok(msg); invalidate(); }} onError={fail} />}
      {showAddDonor && <AddDonorForm t={t} adminToken={adminToken} onClose={() => setShowAddDonor(false)} onDone={(msg) => { setShowAddDonor(false); ok(msg); invalidate(); }} onError={fail} />}
    </div>
  );
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-[var(--surface)] p-3.5 shadow-sm">
      <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--dim)]"><span className="text-[var(--accent)]">{icon}</span>{label}</span>
      <span className="mt-0.5 block text-2xl font-extrabold">{value}</span>
    </div>
  );
}
function Empty({ text }: { text: string }) {
  return <p className="rounded-2xl bg-[var(--surface)] p-6 text-center text-sm text-[var(--dim)] shadow-sm">{text}</p>;
}

function Sheet({ title, urdu, closeLabel, onClose, children }: { title: string; urdu: string; closeLabel: string; onClose: () => void; children: ReactNode }) {
  const [closing, setClosing] = useState(false);
  const handleClose = () => {
    if (closing) return;
    setClosing(true);
    window.setTimeout(onClose, 180);
  };
  return (
    <div className={`fixed inset-0 z-50 flex items-end justify-center bg-black/45 sm:items-center ${closing ? "anim-overlay-out" : "anim-overlay"}`} role="dialog" aria-modal="true" aria-label={title}>
      <div className={`max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 pb-safe shadow-xl sm:rounded-3xl ${closing ? "anim-pop-out" : "anim-pop"}`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="urdu text-xl font-bold text-[var(--accent)]">{urdu}</p>
            <p className="text-sm text-[var(--dim)]">{title}</p>
          </div>
          <button type="button" aria-label={closeLabel} onClick={handleClose} className="rounded-full bg-[var(--surface-alt)] p-2"><X size={17} /></button>
        </div>
        <div className="mt-3">{children}</div>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <span className="shrink-0 text-[var(--dim)]">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

function RequestDetail({ t, req, history, busy, onClose, onStatus, onNote, onDelete }: {
  t: Dict; req: Req; history: Data["activity"]; busy: boolean;
  onClose: () => void; onStatus: (s: ReqStatus, note?: string) => void;
  onNote: (note: string) => void; onDelete: () => void;
}) {
  const [note, setNote] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const stepIndex = PIPELINE.indexOf(req.status);

  const primary: { status: ReqStatus; label: string; icon: ReactNode } | null =
    req.status === "new" ? { status: "called", label: t.callDoneBtn, icon: <Phone size={16} /> }
    : req.status === "called" ? { status: "visit_pending", label: t.visitBtn, icon: <Home size={16} /> }
    : req.status === "visit_pending" ? { status: "verified", label: t.verifyBtn, icon: <BadgeCheck size={16} /> }
    : req.status === "verified" ? { status: "delivered", label: t.deliverBtn, icon: <Truck size={16} /> }
    : null;

  return (
    <Sheet closeLabel={t.close} title={`${req.token} · ${t.status[req.status] ?? req.status}`} urdu={req.name} onClose={onClose}>
      <div className="flex flex-wrap gap-2">{urgencyBadge(req.urgency, t)}{req.isDemo && <Badge tone="orange">{t.demo}</Badge>}<Badge>{t.status[req.status] ?? req.status}</Badge></div>

      {/* Stepper */}
      <ol className="mt-4 flex items-start" aria-label={t.summary}>
        {PIPELINE.slice(0, 5).map((s, i) => {
          const done = req.status === "delivered" ? true : i < stepIndex;
          const current = s === req.status;
          return (
            <li key={s} className="flex flex-1 flex-col items-center text-center">
              <span className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${done || current ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface-alt)] text-[var(--dim)]"}`}>
                {done && !current ? <CheckCircle2 size={16} /> : i + 1}
              </span>
              <span className={`mt-1 px-0.5 text-[10px] leading-tight ${current ? "font-bold text-[var(--accent)]" : "text-[var(--dim)]"}`}>{t.status[s] ?? s.split("—")[0]}</span>
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-center text-xs text-[var(--dim)]">{t.flowNote}</p>

      <div className="mt-3 divide-y divide-[var(--border)] rounded-2xl bg-[var(--bg)] px-4 py-2">
        <Row label={t.token} value={req.token} />
        <Row label={t.mobile} value={<a className="text-[var(--accent)] underline" href={`tel:${req.mobile.replace(/[^+\d]/g, "")}`}>{req.mobile}</a>} />
        <Row label={t.cnicMasked} value={req.cnic || req.cnicMasked || "—"} />
        <Row label={t.areaLocation} value={req.area} />
        <Row label={t.address} value={req.address || "—"} />
        <Row label={t.family} value={`${req.familySize} ${t.people}`} />
        <Row label={t.packages} value={`${req.packages} (${t.packagesRule})`} />
        <Row label={t.requestDate} value={`${fmtDate(req.createdAt)} (${ago(req.createdAt, t)})`} />
        {req.note && <Row label={t.note} value={req.note} />}
        {req.status === "rejected" && req.rejectReason && <Row label={t.rejectReason} value={<span className="text-[var(--red)]">{req.rejectReason}</span>} />}
      </div>

      {primary && !rejecting && (
        <button type="button" disabled={busy} onClick={() => onStatus(primary.status)}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] py-3 text-sm font-bold text-[var(--on-accent)] disabled:opacity-60">
          {primary.icon} {primary.label}
        </button>
      )}
      {["delivered", "rejected", "cancelled"].includes(req.status) && (
        <button type="button" disabled={busy} onClick={() => onStatus("new")}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-[var(--surface-alt)] py-3 text-sm font-bold">
          <RotateCcw size={15} /> {t.reopenBtn}
        </button>
      )}

      {!rejecting && !["delivered", "rejected", "cancelled"].includes(req.status) && (
        <button type="button" onClick={() => setRejecting(true)} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-full bg-[var(--red-soft)] py-2.5 text-sm font-bold text-[var(--red)]">
          <XCircle size={15} /> {t.rejectBtn}
        </button>
      )}
      {rejecting && (
        <form className="mt-3 rounded-2xl bg-[var(--red-soft)] p-3" onSubmit={(e: FormEvent) => { e.preventDefault(); if (note.trim()) { onStatus("rejected", note.trim()); setRejecting(false); setNote(""); } }}>
          <label htmlFor="reject-reason" className="text-sm font-bold text-[var(--red)]">{t.rejectReasonLabel}</label>
          <textarea {...FIELDS.updateRequestStatus.note} id="reject-reason" value={note} onChange={(e) => setNote(e.target.value)} rows={2} required
            placeholder={t.rejectPlaceholder} className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 text-sm" />
          <div className="mt-2 flex gap-2">
            <button type="submit" disabled={busy || !note.trim()} className="flex-1 rounded-full bg-[var(--red)] py-2.5 text-sm font-bold text-[var(--on-red)] disabled:opacity-50">{t.confirmReject}</button>
            <button type="button" onClick={() => setRejecting(false)} className="rounded-full bg-[var(--surface)] px-4 py-2.5 text-sm font-bold">{t.back}</button>
          </div>
        </form>
      )}

      <form className="mt-4" onSubmit={(e: FormEvent) => { e.preventDefault(); if (note.trim() && !rejecting) { onNote(note.trim()); setNote(""); } }}>
        <label htmlFor="team-note" className="text-sm font-bold">{t.teamNote}</label>
        <div className="mt-1.5 flex gap-2">
          <input {...FIELDS.addRequestNote.note} id="team-note" value={rejecting ? "" : note} onChange={(e) => setNote(e.target.value)} disabled={rejecting}
            placeholder={t.teamNotePlaceholder} className="min-w-0 flex-1 rounded-full border border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 text-sm" />
          <button type="submit" disabled={!note.trim() || rejecting} className="rounded-full bg-[var(--orange)] px-4 py-2.5 text-sm font-bold text-[var(--on-orange)] disabled:opacity-50">{t.save}</button>
        </div>
      </form>

      <h3 className="mt-5 text-sm font-bold">{t.history}</h3>
      <ul className="mt-1.5 space-y-1.5">
        {history.map((h) => (
          <li key={h.id} className="flex items-baseline justify-between gap-3 rounded-xl bg-[var(--bg)] px-3 py-2 text-sm">
            <span>{localizeActivity(h.text, t)}</span><span className="shrink-0 text-xs text-[var(--dim)]">{ago(h.createdAt, t)}</span>
          </li>
        ))}
        {history.length === 0 && <li className="text-sm text-[var(--dim)]">{t.noHistory}</li>}
      </ul>

      {!confirmDelete ? (
        <button type="button" onClick={() => setConfirmDelete(true)} className="mt-5 flex items-center gap-1.5 text-sm font-semibold text-[var(--red)]">
          <Trash2 size={15} /> {t.deleteRequest}
        </button>
      ) : (
        <div className="mt-5 flex items-center gap-2 text-sm">
          <span className="font-semibold text-[var(--red)]">{t.confirmDelete}</span>
          <button type="button" onClick={onDelete} className="rounded-full bg-[var(--red)] px-4 py-1.5 font-bold text-[var(--on-red)]">{t.yesDelete}</button>
          <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-full bg-[var(--surface-alt)] px-4 py-1.5 font-bold">{t.no}</button>
        </div>
      )}
    </Sheet>
  );
}

function DonorDetail({ t, donor, history, onClose, onStatus, onDelete }: {
  t: Dict; donor: Donor; history: Data["activity"]; onClose: () => void;
  onStatus: (s: Donor["status"]) => void; onDelete: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const next: { status: Donor["status"]; label: string } | null =
    donor.status === "new" ? { status: "contacted", label: t.contactedBtn }
    : donor.status === "contacted" ? { status: "collected", label: t.collectedBtn }
    : donor.status === "collected" ? { status: "thanked", label: t.thankedBtn }
    : null;
  return (
    <Sheet closeLabel={t.close} title={`${t.donors} · ${t.donorStatus[donor.status] ?? donor.status}`} urdu={donor.name} onClose={onClose}>
      <div className="flex flex-wrap gap-2">{donor.isDemo && <Badge tone="orange">{t.demo}</Badge>}<Badge tone={donor.status === "new" ? "orange" : "soft"}>{t.donorStatus[donor.status] ?? donor.status}</Badge></div>
      <div className="mt-3 divide-y divide-[var(--border)] rounded-2xl bg-[var(--bg)] px-4 py-2">
        <Row label={t.donationCode} value={donor.code || "—"} />
        <Row label="Mobile" value={<a className="text-[var(--accent)] underline" href={`tel:${donor.mobile.replace(/[^+\d]/g, "")}`}>{donor.mobile}</a>} />
        <Row label={t.rationForArea} value={donor.area === "Where it is needed most" || !donor.area ? t.neededMost : donor.area} />
        <Row label={t.donationType} value={donor.donationType === "ration" ? t.rationPackages : donor.donationType === "cash" ? t.cash : t.rationCash} />
        {donor.packages > 0 && <Row label={t.packages} value={String(donor.packages)} />}
        {donor.amount > 0 && <Row label={t.amount} value={money(donor.amount)} />}
        <Row label={t.date} value={`${fmtDate(donor.createdAt)} (${ago(donor.createdAt, t)})`} />
        {donor.note && <Row label={t.note} value={donor.note} />}
      </div>
      <p className="mt-3 text-sm text-[var(--dim)]">{t.donorSlipNote}</p>
      {next && (
        <button type="button" onClick={() => onStatus(next.status)} className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] py-3 text-sm font-bold text-[var(--on-accent)]">
          <UserCheck size={16} /> {next.label}
        </button>
      )}
      <h3 className="mt-5 text-sm font-bold">{t.history}</h3>
      <ul className="mt-1.5 space-y-1.5">
        {history.map((h) => (
          <li key={h.id} className="flex items-baseline justify-between gap-3 rounded-xl bg-[var(--bg)] px-3 py-2 text-sm">
            <span>{localizeActivity(h.text, t)}</span><span className="shrink-0 text-xs text-[var(--dim)]">{ago(h.createdAt, t)}</span>
          </li>
        ))}
        {history.length === 0 && <li className="text-sm text-[var(--dim)]">{t.noHistory}</li>}
      </ul>
      {!confirmDelete ? (
        <button type="button" onClick={() => setConfirmDelete(true)} className="mt-5 flex items-center gap-1.5 text-sm font-semibold text-[var(--red)]"><Trash2 size={15} /> {t.deleteDonor}</button>
      ) : (
        <div className="mt-5 flex items-center gap-2 text-sm">
          <span className="font-semibold text-[var(--red)]">{t.confirmDelete}</span>
          <button type="button" onClick={onDelete} className="rounded-full bg-[var(--red)] px-4 py-1.5 font-bold text-[var(--on-red)]">{t.yesDelete}</button>
          <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-full bg-[var(--surface-alt)] px-4 py-1.5 font-bold">{t.no}</button>
        </div>
      )}
    </Sheet>
  );
}

const inputCls = "w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]";
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-sm"><span className="mb-1 block font-semibold">{label}</span>{children}</label>;
}

function AddRequestForm({ t, adminToken, onClose, onDone, onError }: { t: Dict; adminToken: string; onClose: () => void; onDone: (m: string) => void; onError: (e: unknown) => void }) {
  const [form, setForm] = useState({ name: "", mobile: "", cnic: "", area: "Korangi", address: "", familySize: 4, urgency: "normal" as Req["urgency"], note: "" });
  const add = useMutation({ mutationFn: () => api.addRequest({ adminToken, ...form }), onSuccess: (r) => onDone(t.msgRequestCreated(r.request.token)), onError });
  const set = (k: keyof typeof form, v: string | number) => setForm((f) => ({ ...f, [k]: v }));
  return (
    <Sheet closeLabel={t.close} title={t.newRequestTitle} urdu={t.addRequest} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e: FormEvent) => { e.preventDefault(); add.mutate(); }}>
        <Field label={t.familyName}><input {...FIELDS.addRequest.name} aria-label="Family name" value={form.name} onChange={(e) => set("name", e.target.value)} className={inputCls} placeholder={t.familyNamePh} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t.mobileReq}><input {...FIELDS.addRequest.mobile} aria-label="Mobile number" inputMode="tel" value={form.mobile} onChange={(e) => set("mobile", e.target.value)} className={inputCls} placeholder="03XX-XXXXXXX" /></Field>
          <Field label={t.cnicSaveMasked}><input {...FIELDS.addRequest.cnic} aria-label="CNIC" inputMode="numeric" value={form.cnic} onChange={(e) => set("cnic", e.target.value)} className={inputCls} placeholder="42101-XXXXXXX-X" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t.areaReq}>
            <select aria-label="Area" value={form.area} onChange={(e) => set("area", e.target.value)} className={inputCls}>
              {AREAS.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </Field>
          <Field label={t.familySize}>
            <input {...FIELDS.addRequest.familySize} aria-label="Family size" value={form.familySize} onChange={(e) => set("familySize", Number(e.target.value))} className={inputCls} />
          </Field>
        </div>
        <p className="rounded-xl bg-[var(--accent-soft)] px-3.5 py-2 text-sm text-[var(--accent)]">
          {t.packages}: <strong>{Math.max(1, Math.ceil((form.familySize || 1) / 4))}</strong> ({t.packagesRule})
        </p>
        <Field label={t.fullAddress}><input {...FIELDS.addRequest.address} aria-label="Address" value={form.address} onChange={(e) => set("address", e.target.value)} className={inputCls} placeholder={t.addressPh} /></Field>
        <Field label={t.urgency}>
          <select aria-label="Urgency" value={form.urgency} onChange={(e) => set("urgency", e.target.value)} className={inputCls}>
            <option value="normal">{t.normal}</option><option value="urgent">{t.urgent}</option><option value="very_urgent">{t.veryUrgent}</option>
          </select>
        </Field>
        <Field label={t.note}><textarea {...FIELDS.addRequest.note} aria-label="Note" rows={2} value={form.note} onChange={(e) => set("note", e.target.value)} className={inputCls} placeholder={t.notePh} /></Field>
        <button type="submit" disabled={add.isPending} className="w-full rounded-full bg-[var(--accent)] py-3 text-sm font-bold text-[var(--on-accent)] disabled:opacity-60">
          {add.isPending ? t.saving : t.saveRequest}
        </button>
      </form>
    </Sheet>
  );
}

function AddDonorForm({ t, adminToken, onClose, onDone, onError }: { t: Dict; adminToken: string; onClose: () => void; onDone: (m: string) => void; onError: (e: unknown) => void }) {
  const [form, setForm] = useState({ name: "", mobile: "", area: "Where it is needed most", donationType: "ration" as Donor["donationType"], amount: 0, packages: 0, note: "" });
  const add = useMutation({ mutationFn: () => api.addDonor({ adminToken, ...form }), onSuccess: (r) => onDone(t.msgDonorCreated(r.donor.name, r.donor.code)), onError });
  const set = (k: keyof typeof form, v: string | number) => setForm((f) => ({ ...f, [k]: v }));
  return (
    <Sheet closeLabel={t.close} title={t.newDonorTitle} urdu={t.addDonor} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e: FormEvent) => { e.preventDefault(); add.mutate(); }}>
        <Field label={t.donorName}><input {...FIELDS.addDonor.name} aria-label="Donor name" value={form.name} onChange={(e) => set("name", e.target.value)} className={inputCls} placeholder={t.donorNamePh} /></Field>
        <Field label={t.donorMobile}><input {...FIELDS.addDonor.mobile} aria-label="Donor mobile" inputMode="tel" value={form.mobile} onChange={(e) => set("mobile", e.target.value)} className={inputCls} placeholder="03XX-XXXXXXX" /></Field>
        <Field label={t.rationForArea}>
          <select aria-label="Ration area" value={form.area} onChange={(e) => set("area", e.target.value)} className={inputCls}>
            <option value="Where it is needed most">{t.neededMost}</option>
            {AREAS.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </Field>
        <Field label={t.donationType}>
          <select aria-label="Donation type" value={form.donationType} onChange={(e) => set("donationType", e.target.value)} className={inputCls}>
            <option value="ration">{t.rationPackages}</option><option value="cash">{t.cash}</option><option value="both">{t.rationCash}</option>
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t.packages}><input {...FIELDS.addDonor.packages} aria-label="Donor packages" value={form.packages} onChange={(e) => set("packages", Number(e.target.value))} className={inputCls} /></Field>
          <Field label={`${t.amount} (Rs)`}><input {...FIELDS.addDonor.amount} aria-label="Donor amount" value={form.amount} onChange={(e) => set("amount", Number(e.target.value))} className={inputCls} /></Field>
        </div>
        <Field label={t.note}><textarea {...FIELDS.addDonor.note} aria-label="Donor note" rows={2} value={form.note} onChange={(e) => set("note", e.target.value)} className={inputCls} placeholder={t.donorNotePh} /></Field>
        <button type="submit" disabled={add.isPending} className="w-full rounded-full bg-[var(--orange)] py-3 text-sm font-bold text-[var(--on-orange)] disabled:opacity-60">
          {add.isPending ? t.saving : t.saveDonor}
        </button>
      </form>
    </Sheet>
  );
}

// ---- Login / first-time setup screen ----
function AuthScreen({ lang, pickLang, theme, toggleTheme, setup, onAuthed }: {
  lang: Lang; pickLang: (l: Lang) => void; theme: "light" | "dark"; toggleTheme: () => void;
  setup: boolean; onAuthed: (token: string) => void;
}) {
  const t = STR[lang];
  const dir = lang === "en" ? "ltr" : "rtl";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const auth = useMutation({
    mutationFn: async () => setup
      ? await api.setupAdmin({ email: email.trim(), password })
      : await api.login({ email: email.trim(), password }),
    onSuccess: (r) => { if (r.ok && r.token) onAuthed(r.token); else setError(r.error || t.loadFailed); },
    onError: (e) => setError(e instanceof Error ? e.message : t.loadFailed),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError(t.emailInvalid); return; }
    if (setup && (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password))) { setError(t.passwordTooShort); return; }
    if (setup && password !== confirm) { setError(t.passwordMismatch); return; }
    if (!password) { setError(t.passwordTooShort); return; }
    auth.mutate();
  };
  const pwField = (label: string, value: string, set: (v: string) => void, autoComplete: string, field: object) => (
    <label className="block text-sm">
      <span className="mb-1 block font-semibold">{label}</span>
      <span className="relative block">
        <Lock size={16} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
        <input {...field} aria-label={label} type={showPw ? "text" : "password"} autoComplete={autoComplete}
          value={value} onChange={(e) => set(e.target.value)}
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] py-3 ps-10 pe-12 text-sm outline-none focus:border-[var(--accent)]" />
        <button type="button" aria-label={showPw ? t.hidePassword : t.showPassword} aria-pressed={showPw}
          onClick={() => setShowPw(!showPw)}
          className="absolute end-1.5 top-1/2 -translate-y-1/2 rounded-full p-2 text-[var(--dim)]">
          {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </span>
    </label>
  );
  return (
    <div dir={dir} lang={lang} className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="anim-page mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10 pb-safe">
        <p className="urdu text-center text-2xl font-bold text-[var(--accent)]">{t.title}</p>
        <p className="mt-1 text-center text-sm text-[var(--dim)]">{t.subtitle}</p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <div className="inline-flex rounded-full border border-[var(--border)] bg-[var(--surface)] p-1" role="group" aria-label="Language / زبان / ٻولي">
            {LANGS.map((l) => (
              <button key={l.code} type="button" aria-label={l.label} aria-pressed={lang === l.code} onClick={() => pickLang(l.code)}
                className={`rounded-full px-3.5 py-1.5 text-sm font-bold ${lang === l.code ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--dim)]"}`}>
                {l.label}
              </button>
            ))}
          </div>
          <button type="button" onClick={toggleTheme} aria-pressed={theme === "dark"}
            aria-label={theme === "dark" ? t.themeLight : t.themeDark}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm font-bold text-[var(--text)]">
            {theme === "dark" ? <Sun size={16} className="text-[var(--orange)]" /> : <Moon size={16} className="text-[var(--accent)]" />}
            {theme === "dark" ? t.themeLight : t.themeDark}
          </button>
        </div>
        <form onSubmit={submit} className="anim-pop mt-6 rounded-3xl bg-[var(--surface)] p-6 shadow-sm">
          <p className="urdu text-xl font-bold text-[var(--accent)]">{setup ? t.setupTitle : t.loginTitle}</p>
          <p className="mt-1 text-sm text-[var(--dim)]">{setup ? t.setupSub : t.loginSub}</p>
          <div className="mt-5 space-y-4">
            <label className="block text-sm">
              <span className="mb-1 block font-semibold">{t.email}</span>
              <span className="relative block">
                <Mail size={16} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
                <input {...FIELDS.login.email} aria-label={t.email} type="email" autoComplete="email" dir="ltr"
                  value={email} onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] py-3 ps-10 pe-4 text-start text-sm outline-none focus:border-[var(--accent)]" />
              </span>
            </label>
            {pwField(t.password, password, setPassword, setup ? "new-password" : "current-password", setup ? FIELDS.setupAdmin.password : FIELDS.login.password)}
            {setup && pwField(t.confirmPassword, confirm, setConfirm, "new-password", FIELDS.setupAdmin.password)}
          </div>
          {error && <p role="alert" className="mt-4 rounded-xl bg-[var(--red-soft)] px-4 py-2.5 text-sm font-medium text-[var(--red)]">{error}</p>}
          <button type="submit" disabled={auth.isPending}
            className="mt-5 w-full rounded-full bg-[var(--accent)] py-3 text-sm font-bold text-[var(--on-accent)] disabled:opacity-60">
            {auth.isPending ? t.loggingIn : setup ? t.createAccountBtn : t.loginBtn}
          </button>
        </form>
      </main>
    </div>
  );
}

// ---- Entry: this Space is ONLY the Admin Portal. It opens on the
// email + password login (first time: one-time account setup), then the
// dashboard. ----
export function App() {
  const [lang, setLang] = useState<Lang>(() => {
    try { const v = localStorage.getItem("ss-lang"); return v === "en" || v === "sd" ? v : "ur"; } catch { return "ur"; }
  });
  const pickLang = (l: Lang) => { setLang(l); try { localStorage.setItem("ss-lang", l); } catch { /* ignore */ } };
  // Dark/light mode: remembered choice wins; until the admin picks one,
  // follow the device's system setting.
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      const v = localStorage.getItem("ss-admin-theme");
      if (v === "dark" || v === "light") return v;
    } catch { /* ignore */ }
    try { return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; } catch { return "light"; }
  });
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try { localStorage.setItem("ss-admin-theme", next); } catch { /* ignore */ }
  };
  const [token, setToken] = useState<string>(() => {
    try { return localStorage.getItem("ss-admin-token") ?? ""; } catch { return ""; }
  });
  const auth = useQuery({ queryKey: ["auth", token], queryFn: () => api.authStatus({ adminToken: token }), refetchInterval: 60000 });
  const onAuthed = (tok: string) => {
    setToken(tok);
    try { localStorage.setItem("ss-admin-token", tok); } catch { /* ignore */ }
  };
  const onLogout = () => {
    const tok = token;
    setToken("");
    try { localStorage.removeItem("ss-admin-token"); } catch { /* ignore */ }
    if (tok) void api.logout({ adminToken: tok }).catch(() => undefined);
  };
  const t = STR[lang];
  if (auth.isPending) {
    return (
      <div dir={lang === "en" ? "ltr" : "rtl"} lang={lang} className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-[var(--dim)]">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <p>{t.loading}</p>
      </div>
    );
  }
  if (!auth.data?.setupDone || !auth.data?.loggedIn) {
    return <AuthScreen lang={lang} pickLang={pickLang} theme={theme} toggleTheme={toggleTheme}
      setup={!auth.data?.setupDone} onAuthed={onAuthed} />;
  }
  return <AdminPortal lang={lang} pickLang={pickLang} theme={theme} toggleTheme={toggleTheme}
    adminToken={token} onLogout={onLogout} />;
}
