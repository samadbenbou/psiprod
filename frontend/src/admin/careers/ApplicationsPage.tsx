import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useState, type DragEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { useOnNotification } from "../notifications";
import { useStoredState } from "../theme";
import { Button, Empty, Field, Icon, IconButton, Input, Loading, Modal, PageHeader, Select, Textarea, Toggle, formatBytes, formatDate, useFeedback, useLoad } from "../ui";
import { tr, trNode } from "../i18n";
import { useRowSelect, type RowProps } from "../select";

/* ------------------------------------------------------------------ types */

export type AppStatus = "new" | "reviewing" | "shortlisted" | "interview" | "offer" | "hired" | "rejected";
type AppFile = {
  id: number;
  kind: "cv" | "letter";
  name: string;
  mime: string;
  size: number;
};
export type Application = {
  id: number;
  job_id: number | null;
  job_title: string;
  name: string;
  email: string;
  phone: string;
  city: string;
  linkedin: string;
  portfolio: string;
  experience: string;
  availability: string;
  salary_expectation: string;
  cover_letter: string;
  status: AppStatus;
  rating: number;
  notes: string | null;
  lang: string;
  source: string;
  created_at: string;
  updated_at: string;
  job_slug: string | null;
  job_active: boolean | null;
  files: AppFile[];
};
type JobRef = {
  id: number;
  slug: string;
  title_en: string;
  active: boolean;
  city: string;
  deadline: string | null;
  applications: number;
};
type ListResponse = {
  items: Application[];
  counts: Record<AppStatus, number>;
  total: number;
  jobs: JobRef[];
  spontaneous: number;
};

/** Pipeline stages, in order. Colors reuse the chart series tokens (light & dark). */
export const STAGES: {
  id: AppStatus;
  label: string;
  color: string;
  hint: string;
}[] = [
  {
    id: "new",
    label: "New",
    color: "var(--color-series-1)",
    hint: "Not reviewed yet",
  },
  {
    id: "reviewing",
    label: "In review",
    color: "var(--color-series-4)",
    hint: "CV being read",
  },
  {
    id: "shortlisted",
    label: "Shortlisted",
    color: "var(--color-series-5)",
    hint: "Good match",
  },
  {
    id: "interview",
    label: "Interview",
    color: "var(--color-series-2)",
    hint: "Meeting planned or done",
  },
  {
    id: "offer",
    label: "Offer",
    color: "var(--color-series-3)",
    hint: "Offer sent",
  },
  {
    id: "hired",
    label: "Hired",
    color: "var(--color-series-6)",
    hint: "Joined the team",
  },
  {
    id: "rejected",
    label: "Not selected",
    color: "color-mix(in srgb, var(--color-fg) 35%, transparent)",
    hint: "Closed",
  },
];
const stage = (s: string) => STAGES.find((x) => x.id === s) ?? STAGES[0];

/* ------------------------------------------------------------------ helpers */

export function StatusPill({ status, className }: { status: string; className?: string }) {
  const s = stage(status);
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-fg/[0.06] px-2 py-0.5 text-[11px] font-semibold text-fg/70", className)}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.color }} />
      {trNode(s.label)}
    </span>
  );
}

function Stars({ value, onChange, size = "sm" }: { value: number; onChange?: (v: number) => void; size?: "sm" | "md" }) {
  const cls = size === "md" ? "h-5 w-5" : "h-3.5 w-3.5";
  return (
    <span className="inline-flex items-center gap-0.5" role={onChange ? "radiogroup" : undefined} aria-label={`Rating: ${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const star = (
          <svg viewBox="0 0 24 24" className={cn(cls, n <= value ? "text-[var(--color-series-4)]" : "text-fg/15")} aria-hidden="true">
            <path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8L12 2.8Z" fill="currentColor" />
          </svg>
        );
        return onChange ? (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            title={`${n}/5`}
            onClick={() => onChange(value === n ? 0 : n)}
            className="rounded p-0.5 transition-transform hover:scale-110"
          >
            {star}
          </button>
        ) : (
          <span key={n}>{star}</span>
        );
      })}
    </span>
  );
}

function ago(s: string) {
  const d = new Date(s.replace(" ", "T"));
  const diff = (Date.now() - d.getTime()) / 1000;
  if (Number.isNaN(diff)) return s;
  if (diff < 3600) return `${Math.max(1, Math.round(diff / 60))} min ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)} h ago`;
  if (diff < 86400 * 30) return `${Math.round(diff / 86400)} d ago`;
  return formatDate(s, false);
}

/** wa.me number: Moroccan local numbers (06…, 07…) get the 212 prefix. */
function whatsappNumber(phone: string) {
  let d = phone.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) return d.slice(1);
  if (d.startsWith("00")) return d.slice(2);
  if (/^0[5-7]\d{8}$/.test(d)) d = `212${d.slice(1)}`;
  return d;
}

const fileUrl = (f: AppFile, inline = false) => `/api/admin/applications/files/${f.id}${inline ? "?inline=1" : ""}`;
const jobLabel = (a: Pick<Application, "job_id" | "job_title">) => a.job_title || (a.job_id ? `Job #${a.job_id}` : "Spontaneous application");

/* ------------------------------------------------------------------ page */

export default function ApplicationsPage() {
  const fb = useFeedback();
  const { data, setData, loading, reload } = useLoad<ListResponse>("admin/applications");
  // A candidate applied while this page is open: refresh the board quietly.
  useOnNotification(["application"], () => {
    api<ListResponse>("admin/applications").then(setData, () => {});
  });
  const [params, setParams] = useSearchParams();
  const [view, setView] = useStoredState<"board" | "list">("psi_admin_applications_view", "board");
  const [q, setQ] = useState("");
  const [job, setJob] = useState(params.get("job") || "");
  const [status, setStatus] = useState<"" | AppStatus>("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const openId = Number(params.get("id") || 0) || null;
  const items = data?.items ?? [];

  const setOpen = (id: number | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set("id", String(id));
    else next.delete("id");
    setParams(next, { replace: true });
  };

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter((a) => {
      if (job === "spontaneous" ? a.job_id !== null : job && String(a.job_id) !== job) return false;
      if (view === "list" && status && a.status !== status) return false;
      if (!needle) return true;
      return [a.name, a.email, a.phone, a.city, a.job_title, a.notes || ""].some((s) => s.toLowerCase().includes(needle));
    });
  }, [items, q, job, status, view]);

  const counts = useMemo(() => {
    const c = Object.fromEntries(STAGES.map((s) => [s.id, 0])) as Record<AppStatus, number>;
    for (const a of items) {
      if (job === "spontaneous" ? a.job_id !== null : job && String(a.job_id) !== job) continue;
      c[a.status] = (c[a.status] ?? 0) + 1;
    }
    return c;
  }, [items, job]);

  const replace = useCallback((item: Application) => setData((d) => (d ? { ...d, items: d.items.map((x) => (x.id === item.id ? item : x)) } : d)), [setData]);

  const update = async (a: Application, patch: Partial<Pick<Application, "status" | "rating" | "notes">>, message?: string) => {
    replace({ ...a, ...patch } as Application); // optimistic
    try {
      const r = await api<{ item: Application }>(`admin/applications/${a.id}`, {
        method: "PUT",
        json: patch,
      });
      replace(r.item);
      if (message) fb.success(message);
    } catch (e) {
      replace(a);
      fb.error(e);
    }
  };

  const remove = async (a: Application) => {
    const ok = await fb.confirm({
      title: "Delete this application?",
      text: `${a.name}'s application and attached files will be permanently deleted. Do this when the candidate asks for it or when you no longer need the data.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`admin/applications/${a.id}`, { method: "DELETE" });
      setData((d) => (d ? { ...d, items: d.items.filter((x) => x.id !== a.id) } : d));
      setOpen(null);
      fb.success("Application deleted");
    } catch (e) {
      fb.error(e);
    }
  };

  const sel = useRowSelect({
    rows: filtered,
    path: (a) => `admin/applications/${a.id}`,
    text: "Les candidatures choisies et leurs fichiers seront supprimés définitivement.",
    onDeleted: (ids) => setData((d) => (d ? { ...d, items: d.items.filter((x) => !ids.has(x.id)) } : d)),
  });

  const open = items.find((a) => a.id === openId) ?? null;
  const index = open ? filtered.findIndex((a) => a.id === open.id) : -1;

  if (loading && !data) return <Loading />;

  const exportQs = new URLSearchParams({
    ...(job ? { job_id: job } : {}),
    ...(status && view === "list" ? { status } : {}),
    ...(q.trim() ? { q: q.trim() } : {}),
  }).toString();
  const openJobs = (data?.jobs ?? []).filter((j) => j.active && (!j.deadline || j.deadline >= new Date().toISOString().slice(0, 10))).length;
  const inProgress = counts.reviewing + counts.shortlisted + counts.interview + counts.offer;
  const total = Object.values(counts).reduce((s, n) => s + n, 0);

  return (
    <>
      {sel.bar}
      <PageHeader
        title={tr("Applications")}
        description={tr("CVs and cover letters sent from the Careers page. Drag candidates between stages, rate them and keep private notes.")}
        actions={
          <>
            <Button icon="settings" variant="ghost" onClick={() => setSettingsOpen(true)}>
              {tr("E-mails")}
            </Button>
            <a
              href={`/api/admin/applications/export${exportQs ? `?${exportQs}` : ""}`}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 bg-surface px-4 text-sm font-medium hover:bg-fg/[0.03]"
            >
              <Icon name="download" className="h-4 w-4" /> {tr("Export CSV")}
            </a>
            <Link to="/admin/jobs" className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-600">
              <Icon name="briefcase" className="h-4 w-4" /> {tr("Job openings")}
            </Link>
          </>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: "Applications",
            value: total,
            sub: job ? tr("for this position") : tr("{n} spontaneous", { n: data?.spontaneous ?? 0 }),
          },
          {
            label: "To review",
            value: counts.new,
            sub: "new candidates",
            accent: counts.new > 0,
          },
          {
            label: "In progress",
            value: inProgress,
            sub: tr("{n} in interview", { n: counts.interview }),
          },
          {
            label: "Open positions",
            value: openJobs,
            sub: tr("{n} hired so far", { n: counts.hired }),
          },
        ].map((k) => (
          <div key={trNode(k.label)} className="rounded-2xl border border-fg/[0.07] bg-surface p-4 sm:p-5">
            <p className="text-[13px] text-fg/55">{trNode(k.label)}</p>
            <p className={cn("mt-1 text-2xl font-bold tabular-nums sm:text-3xl", k.accent && "text-brand")}>{k.value}</p>
            <p className="mt-0.5 text-xs text-fg/40">{trNode(k.sub)}</p>
          </div>
        ))}
      </div>

      {items.length === 0 ? (
        <Empty
          icon="userCheck"
          title={tr("No application yet")}
          text={tr("Applications sent from the Careers page appear here, with the CV and cover letter. Publish a job opening to start receiving them; spontaneous applications are always open.")}
          action={
            <Link to="/admin/jobs/new" className="text-sm font-semibold text-brand">
              {tr("Create a job opening →")}
            </Link>
          }
        />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Icon name="search" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg/35" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search name, e-mail, phone, city, notes…")} className="ps-9" />
            </div>
            <div className="w-full sm:w-72">
              <Select value={job} onChange={(e) => setJob(e.target.value)} aria-label={tr("Position")}>
                <option value="">{tr("All positions (")}{data?.total ?? 0})</option>
                <option value="spontaneous">{tr("Spontaneous applications (")}{data?.spontaneous ?? 0})</option>
                {(data?.jobs ?? []).map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title_en || j.slug} ({j.applications}){j.active ? "" : tr(" — draft")}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex rounded-lg border border-fg/10 bg-surface p-0.5" role="tablist" aria-label={tr("View")}>
              {(["board", "list"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  role="tab"
                  aria-selected={view === v}
                  onClick={() => setView(v)}
                  className={cn("inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium", view === v ? "bg-ink text-white" : "text-fg/60 hover:text-fg")}
                >
                  <Icon name={v === "board" ? "columns" : "table"} className="h-4 w-4" />
                  {v === "board" ? tr("Board") : tr("List")}
                </button>
              ))}
            </div>
            <IconButton icon="refresh" label={tr("Refresh")} onClick={() => void reload()} />
          </div>

          {view === "board" ? (
            <Board items={filtered} row={sel.row} onOpen={(a) => setOpen(a.id)} onMove={(a, s) => void update(a, { status: s }, `${a.name} → ${stage(s).label}`)} />
          ) : (
            <ListView items={filtered} row={sel.row} counts={counts} status={status} setStatus={setStatus} onOpen={(a) => setOpen(a.id)} onStatus={(a, s) => void update(a, { status: s })} />
          )}
        </>
      )}

      <Drawer
        app={open}
        onClose={() => setOpen(null)}
        onPrev={index > 0 ? () => setOpen(filtered[index - 1].id) : undefined}
        onNext={index >= 0 && index < filtered.length - 1 ? () => setOpen(filtered[index + 1].id) : undefined}
        position={index >= 0 ? `${index + 1} / ${filtered.length}` : ""}
        onUpdate={update}
        onDelete={remove}
      />
      <MailSettings open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  );
}

/* ------------------------------------------------------------------ board */

function CandidateCard({ a, onOpen, draggable, rowProps }: { a: Application; onOpen: () => void; draggable?: boolean; rowProps?: RowProps }) {
  return (
    <button
      type="button"
      {...rowProps}
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", String(a.id));
        e.dataTransfer.effectAllowed = "move";
      }}
      onClick={onOpen}
      className="group block w-full cursor-pointer rounded-xl border border-fg/[0.08] bg-surface p-3 text-start shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-[border-color,box-shadow] hover:border-fg/20 hover:shadow-md active:cursor-grabbing"
    >
      <span className="flex items-start justify-between gap-2">
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{a.name}</span>
          <span className="mt-0.5 block truncate text-xs text-fg/50">{jobLabel(a)}</span>
        </span>
        {a.files.length > 0 && (
          <span
            className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-fg/[0.05] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-fg/55"
            title={a.files.map((f) => f.name).join(", ")}
          >
            <Icon name="file" className="h-3 w-3" />
            {a.files.length}
          </span>
        )}
      </span>
      <span className="mt-3 flex items-center justify-between gap-2 text-[11px] text-fg/45">
        <span className="truncate">{[a.city, ago(a.created_at)].filter(Boolean).join(" · ")}</span>
        {a.rating > 0 && <Stars value={a.rating} />}
      </span>
    </button>
  );
}

function Board({ items, row, onOpen, onMove }: { items: Application[]; row: (a: Application) => RowProps; onOpen: (a: Application) => void; onMove: (a: Application, s: AppStatus) => void }) {
  const [over, setOver] = useState<AppStatus | null>(null);
  // On touch screens a long press selects the card; Android would start dragging it.
  const touch = window.matchMedia("(pointer: coarse)").matches;
  const drop = (e: DragEvent, s: AppStatus) => {
    e.preventDefault();
    setOver(null);
    const id = Number(e.dataTransfer.getData("text/plain"));
    const a = items.find((x) => x.id === id);
    if (a && a.status !== s) onMove(a, s);
  };
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
      <div className="grid auto-cols-[minmax(230px,1fr)] grid-flow-col gap-3">
        {STAGES.map((s) => {
          const list = items.filter((a) => a.status === s.id);
          return (
            <section
              key={s.id}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(s.id);
              }}
              onDragLeave={() => setOver((o) => (o === s.id ? null : o))}
              onDrop={(e) => drop(e, s.id)}
              className={cn("flex min-h-[420px] flex-col rounded-2xl border bg-raised p-2 transition-colors", over === s.id ? "border-brand/50 bg-brand/[0.04]" : "border-fg/[0.06]")}
              aria-label={trNode(s.label)}
            >
              <header className="flex items-center justify-between px-1.5 pb-2 pt-1">
                <span className="flex items-center gap-2 text-[13px] font-semibold">
                  <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
                  {trNode(s.label)}
                </span>
                <span className="rounded-full bg-fg/[0.06] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-fg/55">{list.length}</span>
              </header>
              <div className="flex flex-1 flex-col gap-2">
                {list.map((a) => (
                  <CandidateCard key={a.id} a={a} onOpen={() => onOpen(a)} draggable={!touch} rowProps={row(a)} />
                ))}
                {list.length === 0 && <p className="px-2 py-6 text-center text-[11px] text-fg/30">{trNode(s.hint)}</p>}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ list */

function ListView({
  items,
  row,
  counts,
  status,
  setStatus,
  onOpen,
  onStatus,
}: {
  items: Application[];
  row: (a: Application) => RowProps;
  counts: Record<AppStatus, number>;
  status: "" | AppStatus;
  setStatus: (s: "" | AppStatus) => void;
  onOpen: (a: Application) => void;
  onStatus: (a: Application, s: AppStatus) => void;
}) {
  const total = Object.values(counts).reduce((s, n) => s + n, 0);
  return (
    <div className="overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
      <div className="flex gap-1 overflow-x-auto border-b border-fg/[0.06] p-2">
        {[{ id: "" as const, label: "All", n: total }, ...STAGES.map((s) => ({ id: s.id, label: s.label, n: counts[s.id] }))].map((tab) => (
          <button
            key={tab.id || "all"}
            type="button"
            onClick={() => setStatus(tab.id)}
            className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium", status === tab.id ? "bg-ink text-white" : "text-fg/55 hover:bg-fg/5")}
          >
            {trNode(tab.label)}
            <span className={cn("tabular-nums", status === tab.id ? "text-white/60" : "text-fg/35")}>{tab.n}</span>
          </button>
        ))}
      </div>
      {items.length === 0 ? (
        <p className="px-4 py-12 text-center text-sm text-fg/45">{tr("No application matches these filters.")}</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-raised text-start text-[12px] text-fg/50">
              <tr>
                <th className="px-4 py-2.5 text-start font-medium">{tr("Candidate")}</th>
                <th className="px-4 py-2.5 text-start font-medium">{tr("Position")}</th>
                <th className="px-4 py-2.5 text-start font-medium">{tr("City")}</th>
                <th className="px-4 py-2.5 text-start font-medium">{tr("Applied")}</th>
                <th className="px-4 py-2.5 text-start font-medium">{tr("Rating")}</th>
                <th className="px-4 py-2.5 text-start font-medium">{tr("Stage")}</th>
                <th className="px-4 py-2.5 text-end font-medium">{tr("Files")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id} {...row(a)} className="cursor-pointer border-t border-fg/[0.06] hover:bg-fg/[0.02]" onClick={() => onOpen(a)}>
                  <td className="px-4 py-3">
                    <span className="block font-medium">{a.name}</span>
                    <span className="block text-xs text-fg/45">{a.email}</span>
                  </td>
                  <td className="max-w-[240px] truncate px-4 py-3 text-fg/70">{jobLabel(a)}</td>
                  <td className="px-4 py-3 text-fg/60">{a.city || "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-fg/60" title={formatDate(a.created_at)}>
                    {ago(a.created_at)}
                  </td>
                  <td className="px-4 py-3">{a.rating > 0 ? <Stars value={a.rating} /> : <span className="text-fg/30">—</span>}</td>
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    <select
                      value={a.status}
                      onChange={(e) => onStatus(a, e.target.value as AppStatus)}
                      className="h-8 rounded-lg border border-fg/10 bg-surface px-2 text-[13px] text-fg outline-none focus:border-brand"
                      aria-label={`Stage of ${a.name}`}
                    >
                      {STAGES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {trNode(s.label)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 text-end" onClick={(e) => e.stopPropagation()}>
                    {a.files.map((f) => (
                      <a
                        key={f.id}
                        href={fileUrl(f)}
                        title={`Download ${f.name}`}
                        className="ms-1 inline-flex h-7 items-center gap-1 rounded-md bg-fg/[0.05] px-2 text-[11px] font-semibold uppercase text-fg/60 hover:bg-fg/10 hover:text-fg"
                      >
                        <Icon name="download" className="h-3 w-3" />
                        {f.kind === "cv" ? tr("CV") : tr("Letter")}
                      </a>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ detail drawer */

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-fg/45">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-medium">{children}</dd>
    </div>
  );
}

function Drawer({
  app,
  onClose,
  onPrev,
  onNext,
  position,
  onUpdate,
  onDelete,
}: {
  app: Application | null;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  position: string;
  onUpdate: (a: Application, patch: Partial<Pick<Application, "status" | "rating" | "notes">>, message?: string) => Promise<void>;
  onDelete: (a: Application) => void;
}) {
  const [notes, setNotes] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [preview, setPreview] = useState<number | null>(null);

  useEffect(() => {
    setNotes(app?.notes || "");
    setPreview(app?.files.find((f) => f.kind === "cv" && f.mime === "application/pdf")?.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app?.id]);

  useEffect(() => {
    if (!app) return;
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
      if (e.key === "Escape") onClose();
      else if (!typing && e.key === "ArrowLeft" && onPrev) onPrev();
      else if (!typing && e.key === "ArrowRight" && onNext) onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [app, onClose, onPrev, onNext]);

  const previewFile = app?.files.find((f) => f.id === preview) ?? null;
  const notesDirty = !!app && notes !== (app.notes || "");
  const subject = app ? encodeURIComponent(`Your application — ${jobLabel(app)} — PSIPROD`) : "";
  const greeting = app ? encodeURIComponent(`Hello ${app.name.split(" ")[0]},\n\n`) : "";

  return (
    <AnimatePresence>
      {app && (
        <motion.div className="fixed inset-0 z-[90] flex justify-end" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" onClick={onClose} />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label={`Application of ${app.name}`}
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="relative flex h-full w-full max-w-3xl flex-col bg-surface shadow-2xl"
          >
            <header className="flex items-start justify-between gap-4 border-b border-fg/[0.06] px-5 py-4 sm:px-6">
              <div className="min-w-0">
                <p className="text-[12px] text-fg/45">
                  {jobLabel(app)} {tr("· applied")} {formatDate(app.created_at)}
                </p>
                <h2 className="mt-1 truncate text-xl font-bold tracking-tight">{app.name}</h2>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <StatusPill status={app.status} />
                  <Stars value={app.rating} size="md" onChange={(v) => void onUpdate(app, { rating: v })} />
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {position && <span className="me-1 hidden text-xs tabular-nums text-fg/40 sm:inline">{position}</span>}
                <IconButton icon="back" label={tr("Previous (←)")} onClick={onPrev} disabled={!onPrev} />
                <IconButton icon="chevronRight" label={tr("Next (→)")} onClick={onNext} disabled={!onNext} />
                <IconButton icon="x" label={tr("Close (Esc)")} onClick={onClose} />
              </div>
            </header>

            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
              {/* Stage */}
              <div>
                <p className="mb-2 text-[12px] font-medium text-fg/55">{tr("Stage")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {STAGES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => app.status !== s.id && void onUpdate(app, { status: s.id }, `Moved to ${trNode(s.label)}`)}
                      aria-pressed={app.status === s.id}
                      className={cn(
                        "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-medium transition-colors",
                        app.status === s.id ? "border-transparent bg-ink text-white" : "border-fg/10 text-fg/65 hover:border-fg/25 hover:text-fg",
                      )}
                    >
                      <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.color }} />
                      {trNode(s.label)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Contact */}
              <div className="flex flex-wrap gap-2">
                <a
                  href={`mailto:${app.email}?subject=${subject}&body=${greeting}`}
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand px-3 text-[13px] font-medium text-white hover:bg-brand-600"
                >
                  <Icon name="mail" className="h-4 w-4" /> {tr("Reply by e-mail")}
                </a>
                {app.phone && (
                  <>
                    <a
                      href={`https://wa.me/${whatsappNumber(app.phone)}?text=${greeting}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-9 items-center gap-2 rounded-lg border border-fg/10 px-3 text-[13px] font-medium hover:bg-fg/[0.04]"
                    >
                      <Icon name="whatsapp" className="h-4 w-4" /> {tr("WhatsApp")}
                    </a>
                    <a href={`tel:${app.phone.replace(/[^\d+]/g, "")}`} className="inline-flex h-9 items-center gap-2 rounded-lg border border-fg/10 px-3 text-[13px] font-medium hover:bg-fg/[0.04]">
                      <Icon name="reply" className="h-4 w-4" /> {tr("Call")}
                    </a>
                  </>
                )}
              </div>

              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-xl border border-fg/[0.07] p-4 sm:grid-cols-3">
                <InfoRow label={tr("E-mail")}>
                  <a href={`mailto:${app.email}`} className="hover:text-brand">
                    {app.email}
                  </a>
                </InfoRow>
                <InfoRow label={tr("Phone")}>
                  <span dir="ltr">{app.phone || "—"}</span>
                </InfoRow>
                <InfoRow label={tr("City")}>{app.city || "—"}</InfoRow>
                <InfoRow label={tr("Experience")}>{app.experience || "—"}</InfoRow>
                <InfoRow label={tr("Availability")}>{app.availability || "—"}</InfoRow>
                <InfoRow label={tr("Salary expectation")}>{app.salary_expectation || "—"}</InfoRow>
                {app.linkedin && (
                  <InfoRow label={tr("LinkedIn")}>
                    <a href={app.linkedin} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-brand hover:underline">
                      {tr("Profile")} <Icon name="external" className="h-3 w-3" />
                    </a>
                  </InfoRow>
                )}
                {app.portfolio && (
                  <InfoRow label={tr("Portfolio")}>
                    <a href={app.portfolio} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-brand hover:underline">
                      {(() => {
                        try {
                          return new URL(app.portfolio).hostname.replace(/^www\./, "");
                        } catch {
                          return "Open";
                        }
                      })()}{" "}
                      <Icon name="external" className="h-3 w-3" />
                    </a>
                  </InfoRow>
                )}
                <InfoRow label={tr("Language")}>{app.lang.toUpperCase()}</InfoRow>
                {app.source && <InfoRow label={tr("Source")}>{app.source}</InfoRow>}
              </dl>

              {/* Files */}
              <div>
                <p className="mb-2 text-[12px] font-medium text-fg/55">{tr("Documents")}</p>
                {app.files.length === 0 ? (
                  <p className="text-sm text-fg/45">{tr("No file attached.")}</p>
                ) : (
                  <div className="space-y-2">
                    {app.files.map((f) => (
                      <div key={f.id} className={cn("flex items-center gap-3 rounded-xl border p-2.5", preview === f.id ? "border-brand/40 bg-brand/[0.03]" : "border-fg/[0.08]")}>
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-fg/[0.05] text-[10px] font-bold uppercase text-fg/60">{f.name.split(".").pop()}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{f.name}</span>
                          <span className="block text-xs text-fg/45">
                            {f.kind === "cv" ? tr("CV") : tr("Cover letter")} · {formatBytes(f.size)}
                          </span>
                        </span>
                        {f.mime === "application/pdf" && (
                          <Button size="sm" variant="ghost" icon={preview === f.id ? "eyeOff" : "eye"} onClick={() => setPreview(preview === f.id ? null : f.id)}>
                            {preview === f.id ? tr("Hide") : tr("Preview")}
                          </Button>
                        )}
                        <a href={fileUrl(f)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-fg/10 px-3 text-[13px] font-medium hover:bg-fg/[0.04]">
                          <Icon name="download" className="h-4 w-4" /> {tr("Download")}
                        </a>
                      </div>
                    ))}
                    {previewFile && (
                      <div className="overflow-hidden rounded-xl border border-fg/[0.08] bg-raised">
                        <iframe key={previewFile.id} title={`Preview of ${previewFile.name}`} src={fileUrl(previewFile, true)} className="h-[70vh] w-full" />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Cover letter */}
              {app.cover_letter && (
                <div>
                  <p className="mb-2 text-[12px] font-medium text-fg/55">{tr("Cover letter")}</p>
                  <div className="whitespace-pre-wrap rounded-xl bg-raised p-4 text-sm leading-relaxed text-fg/80" dir="auto">
                    {app.cover_letter}
                  </div>
                </div>
              )}

              {/* Notes */}
              <div>
                <p className="mb-2 text-[12px] font-medium text-fg/55">{tr("Internal notes")}</p>
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} placeholder={tr("Interview feedback, next steps… Only visible in the dashboard.")} />
                <div className="mt-2 flex justify-end">
                  <Button
                    size="sm"
                    variant="dark"
                    icon="check"
                    disabled={!notesDirty}
                    loading={savingNotes}
                    onClick={async () => {
                      setSavingNotes(true);
                      await onUpdate(app, { notes }, "Notes saved");
                      setSavingNotes(false);
                    }}
                  >
                    {tr("Save notes")}
                  </Button>
                </div>
              </div>
            </div>

            <footer className="flex items-center justify-between gap-3 border-t border-fg/[0.06] bg-raised px-5 py-3 sm:px-6">
              <span className="text-xs text-fg/40">{tr("Updated")} {formatDate(app.updated_at)}</span>
              <Button size="sm" variant="danger" icon="trash" onClick={() => onDelete(app)}>
                {tr("Delete")}
              </Button>
            </footer>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------ e-mail settings */

type MailSettingsData = {
  careers_email: string;
  careers_autoreply: boolean;
  fallback_email: string;
  mail_configured: boolean;
};

function MailSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const fb = useFeedback();
  const { data, setData } = useLoad<MailSettingsData>(open ? "admin/applications/settings" : null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!data) return;
    setSaving(true);
    try {
      setData(
        await api<MailSettingsData>("admin/applications/settings", {
          method: "PUT",
          json: {
            careers_email: data.careers_email,
            careers_autoreply: data.careers_autoreply,
          },
        }),
      );
      fb.success("E-mail settings saved");
      onClose();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tr("Recruitment e-mails")}
      footer={
        <>
          <Button onClick={onClose}>{tr("Cancel")}</Button>
          <Button variant="primary" icon="check" loading={saving} onClick={() => void save()} disabled={!data}>
            {tr("Save")}
          </Button>
        </>
      }
    >
      {!data ? (
        <Loading />
      ) : (
        <div className="space-y-5">
          {!data.mail_configured && (
            <p className="rounded-lg bg-amber-500/10 px-3 py-2.5 text-[13px] text-amber-700">
              {tr("E-mail sending is not set up on the server (SMTP_HOST, SMTP_USER and SMTP_PASS on Vercel). Applications are still saved here.")}
            </p>
          )}
          <Field label={tr("Send new applications to")} hint={`Leave empty to use the general notification address${data.fallback_email ? ` (${data.fallback_email})` : ""}.`}>
            <Input type="email" value={data.careers_email} onChange={(e) => setData({ ...data, careers_email: e.target.value })} placeholder="jobs@psiprod.com" />
          </Field>
          <Toggle
            checked={data.careers_autoreply}
            onChange={(v) => setData({ ...data, careers_autoreply: v })}
            label={tr("Confirm receipt to candidates")}
            hint={tr("Sends an automatic “we received your application” e-mail in the candidate's language. Edit the text in Website texts → Careers — e-mails.")}
          />
        </div>
      )}
    </Modal>
  );
}
