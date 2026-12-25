/** Building blocks shared by the commercial module pages. */
import { AnimatePresence, motion } from "motion/react";
import { Suspense, lazy, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { api } from "../../lib/api";
import { intlPhone } from "../../lib/phone";
import { cn } from "../../lib/utils";
import { Button, Field, Icon, IconButton, Input, PhoneField, Modal, Select, Textarea, Toggle, useFeedback } from "../ui";
import { CURRENCY_LABEL, DOC_META, METHODS, PAY_STATUS, STATUS_META, dateFr, money, round2, statusLabel, today, type Tone } from "./calc";
import { CountryOptions, checkId, countryCode, idFields, idHint, idLabel, isMoroccan, storedCountry } from "./company-ids";
import { useBiz } from "./store";
import type { BizDoc, DocType, Party } from "./types";
import { tr, trNode, uiLang } from "../i18n";

/* ------------------------------------------------------------------ pills & small bits */

const TONES: Record<Tone, string> = {
  neutral: "bg-fg/[0.06] text-fg/60",
  green: "bg-emerald-500/12 text-emerald-700",
  red: "bg-brand/10 text-brand-600",
  amber: "bg-amber-500/15 text-amber-700",
  blue: "bg-sky-500/12 text-sky-700",
  violet: "bg-violet-500/12 text-violet-700",
};
const DOTS: Record<Tone, string> = { neutral: "bg-fg/35", green: "bg-emerald-500", red: "bg-brand", amber: "bg-amber-500", blue: "bg-sky-500", violet: "bg-violet-500" };

export function Pill({ tone = "neutral", children, dot = true, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-semibold", TONES[tone], className)}>
      {dot && <span className={cn("h-1.5 w-1.5 rounded-full", DOTS[tone])} />}
      {trNode(children)}
    </span>
  );
}

export function StatusPill({ status, type }: { status: string; type?: DocType }) {
  const m = STATUS_META[status] || { label: status, tone: "neutral" as Tone };
  return <Pill tone={m.tone}>{statusLabel(status, type)}</Pill>;
}

export function PayPill({ status }: { status: string | null }) {
  if (!status) return <span className="text-fg/30">—</span>;
  const m = PAY_STATUS[status] || { label: status, tone: "neutral" as Tone };
  return <Pill tone={m.tone}>{trNode(m.label)}</Pill>;
}

export function Tabs<T extends string>({ tabs, value, onChange, className }: { tabs: { id: T; label: string; count?: number; icon?: string }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div role="tablist" className={cn("-mx-1 flex gap-1 overflow-x-auto px-1 pb-px", className)}>
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn(
            "relative inline-flex h-10 shrink-0 items-center gap-2 rounded-lg px-3.5 text-sm font-medium transition-colors",
            value === t.id ? "bg-fg text-surface" : "text-fg/60 hover:bg-fg/5 hover:text-fg",
          )}
        >
          {t.icon && <Icon name={t.icon} className="h-4 w-4" />}
          {trNode(t.label)}
          {t.count !== undefined && (
            <span className={cn("min-w-5 rounded-full px-1.5 text-[11px] font-semibold tabular-nums", value === t.id ? "bg-surface/20" : "bg-fg/[0.07]")}>{t.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder = "Rechercher…", className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={cn("relative", className)}>
      <Icon name="search" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg/35" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={tr(placeholder)} className="ps-9" type="search" />
    </div>
  );
}

/** Horizontal filter bar that wraps on small screens. */
export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mb-4 flex flex-wrap items-center gap-2 [&>*]:min-w-0", className)}>{children}</div>;
}

/** Alert banner (overdue debts, stock alerts…). */
export function Alert({ tone = "red", icon = "alert", title, children, action }: { tone?: "red" | "amber" | "blue" | "green"; icon?: string; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div
      role="status"
      className={cn(
        "mb-5 flex flex-wrap items-start gap-3 rounded-2xl border px-4 py-3",
        tone === "red" && "border-brand/20 bg-brand/[0.06]",
        tone === "amber" && "border-amber-500/25 bg-amber-500/[0.08]",
        tone === "blue" && "border-sky-500/25 bg-sky-500/[0.07]",
        tone === "green" && "border-emerald-500/25 bg-emerald-500/[0.07]",
      )}
    >
      <Icon name={icon} className={cn("mt-0.5 h-5 w-5 shrink-0", tone === "red" ? "text-brand-600" : tone === "amber" ? "text-amber-700" : tone === "blue" ? "text-sky-700" : "text-emerald-700")} />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">{trNode(title)}</p>
        {children && <div className="mt-0.5 text-fg/65">{trNode(children)}</div>}
      </div>
      {action}
    </div>
  );
}

/* ------------------------------------------------------------------ table */

export function TableWrap({ children, className, minWidth = 860 }: { children: ReactNode; className?: string; minWidth?: number }) {
  return (
    <div className={cn("overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface", className)}>
      <div className="relative overflow-x-auto">
        <table className="w-full border-collapse text-sm" style={{ minWidth }}>
          {children}
        </table>
      </div>
    </div>
  );
}

/** Singular name of a document type in the interface language ("Devis" is also the French plural). */
export const docLabel = (type: DocType) => (type === "quote" ? tr("Devis (singulier)") : tr(DOC_META[type].label));

export function Th({ children, className, align = "left", onClick, sorted }: { children?: ReactNode; className?: string; align?: "left" | "right" | "center"; onClick?: () => void; sorted?: "asc" | "desc" | null }) {
  return (
    <th
      scope="col"
      className={cn(
        "border-b border-fg/[0.07] bg-fg/[0.02] px-3 py-2.5 text-[11.5px] font-semibold uppercase tracking-wide text-fg/50 first:ps-5 last:pe-5",
        align === "right" && "text-end",
        align === "center" && "text-center",
        onClick && "cursor-pointer select-none hover:text-fg",
        className,
      )}
      onClick={onClick}
      aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}
    >
      <span className={cn("inline-flex items-center gap-1", align === "right" && "flex-row-reverse")}>
        {trNode(children)}
        {sorted && <Icon name="chevronDown" className={cn("h-3 w-3", sorted === "asc" && "rotate-180")} />}
      </span>
    </th>
  );
}

export function Td({ children, className, align = "left", colSpan }: { children?: ReactNode; className?: string; align?: "left" | "right" | "center"; colSpan?: number }) {
  return (
    <td colSpan={colSpan} className={cn("border-b border-fg/[0.05] px-3 py-3 align-middle first:ps-5 last:pe-5", align === "right" && "text-end tabular-nums", align === "center" && "text-center", className)}>
      {children}
    </td>
  );
}

/** Sorting helper for list tables. */
export function useSort<T>(rows: T[], initial: { key: string; dir: "asc" | "desc" }, get: (row: T, key: string) => string | number | null | undefined) {
  const [sort, setSort] = useState(initial);
  const sorted = useMemo(() => {
    const out = [...rows];
    out.sort((a, b) => {
      const va = get(a, sort.key);
      const vb = get(b, sort.key);
      const r = typeof va === "number" && typeof vb === "number" ? va - vb : String(va ?? "").localeCompare(String(vb ?? ""), "fr", { numeric: true });
      return sort.dir === "asc" ? r : -r;
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sort]);
  const by = (key: string) => ({
    onClick: () => setSort((s) => ({ key, dir: s.key === key && s.dir === "desc" ? "asc" : "desc" })),
    sorted: sort.key === key ? sort.dir : null,
  });
  return { sorted, by };
}

/* ------------------------------------------------------------------ dropdown menu */

export type MenuItem = { label: string; icon?: string; onClick?: () => void; to?: string; danger?: boolean; disabled?: boolean; divider?: boolean };

/** Room kept between an open menu and the sides of the screen. */
const EDGE = 8;

/**
 * Menu opened by a button. It is drawn on the page itself, above everything, so that a table or a card never cuts it:
 * under the button when it fits, above it otherwise, and always clear of the mobile app's status and tab bars.
 */
export function Menu({ items, label = "Plus d’actions", trigger, align = "end" }: { items: MenuItem[]; label?: string; trigger?: ReactNode; align?: "start" | "end" }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<CSSProperties>({ visibility: "hidden" });
  const ref = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !ref.current || !panel.current) return;
    const at = ref.current.getBoundingClientRect();
    const { offsetWidth: w, scrollHeight: h } = panel.current;
    const top = (document.querySelector(".app-status")?.getBoundingClientRect().bottom ?? 0) + EDGE;
    const tabs = document.querySelector(".app-tabs")?.getBoundingClientRect();
    const bottom = (tabs?.height ? tabs.top : window.innerHeight) - EDGE;
    const below = bottom - at.bottom - 4;
    const above = at.top - 4 - top;
    const height = Math.min(h + 2, bottom - top);
    const y = height <= below ? at.bottom + 4 : height <= above ? at.top - 4 - height : Math.max(top, bottom - height);
    const toRight = (align === "end") === (document.documentElement.dir === "rtl");
    const x = toRight ? at.left : at.right - w;
    setPos({ top: y, left: Math.max(EDGE, Math.min(x, document.documentElement.clientWidth - w - EDGE)), maxHeight: bottom - top });
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const inside = (t: EventTarget | null) => t instanceof Node && (ref.current?.contains(t) || panel.current?.contains(t));
    const onDown = (e: MouseEvent) => !inside(e.target) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    // The menu does not follow the page: it closes once its button has moved away.
    const from = ref.current?.getBoundingClientRect();
    const onScroll = () => {
      const now = ref.current?.getBoundingClientRect();
      if (!from || !now || Math.hypot(now.left - from.left, now.top - from.top) > 24) setOpen(false);
    };
    const onResize = () => setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  // React sends the menu's events to the row around the button too: a long press or a swipe there must not start from the menu.
  const own = (e: SyntheticEvent) => e.stopPropagation();

  return (
    <div ref={ref} className="relative inline-block">
      {trigger ? (
        <span onClick={() => setOpen((o) => !o)}>{trigger}</span>
      ) : (
        <IconButton icon="more" label={label} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" />
      )}
      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              ref={panel}
              role="menu"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              style={pos}
              onClick={own}
              onPointerDown={own}
              onPointerMove={own}
              onPointerUp={own}
              className="fixed z-[110] min-w-[220px] max-w-[calc(100vw-16px)] overflow-y-auto overscroll-contain rounded-xl border border-fg/10 bg-surface p-1 text-start text-fg shadow-xl"
            >
              {items.map((it, i) =>
                it.divider ? (
                  <div key={i} className="my-1 h-px bg-fg/[0.07]" />
                ) : it.to ? (
                  <Link key={i} role="menuitem" to={it.to} onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm hover:bg-fg/5">
                    {it.icon && <Icon name={it.icon} className="h-4 w-4 text-fg/50" />}
                    {trNode(it.label)}
                  </Link>
                ) : (
                  <button
                    key={i}
                    role="menuitem"
                    type="button"
                    disabled={it.disabled}
                    onClick={() => {
                      setOpen(false);
                      it.onClick?.();
                    }}
                    className={cn("flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-sm hover:bg-fg/5 disabled:opacity-40", it.danger && "text-brand-600")}
                  >
                    {it.icon && <Icon name={it.icon} className={cn("h-4 w-4", it.danger ? "text-brand-600" : "text-fg/50")} />}
                    {trNode(it.label)}
                  </button>
                ),
              )}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ period filter */

export type Period = { from: string; to: string; key: string };

export function periodOf(key: string): Period {
  const t = today();
  const y = Number(t.slice(0, 4));
  const m = t.slice(0, 7);
  const prevMonth = new Date(Date.UTC(y, Number(t.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
  const q = Math.floor((Number(t.slice(5, 7)) - 1) / 3);
  switch (key) {
    case "month":
      return { key, from: `${m}-01`, to: t };
    case "prev_month": {
      const last = new Date(Date.UTC(Number(prevMonth.slice(0, 4)), Number(prevMonth.slice(5, 7)), 0)).toISOString().slice(0, 10);
      return { key, from: `${prevMonth}-01`, to: last };
    }
    case "quarter":
      return { key, from: `${y}-${String(q * 3 + 1).padStart(2, "0")}-01`, to: t };
    case "year":
      return { key, from: `${y}-01-01`, to: t };
    case "prev_year":
      return { key, from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
    case "30d": {
      const d = new Date(`${t}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - 29);
      return { key, from: d.toISOString().slice(0, 10), to: t };
    }
    default:
      return { key: "all", from: "", to: "" };
  }
}

export const PERIODS = [
  { key: "all", label: "Toutes les dates" },
  { key: "month", label: "Ce mois-ci" },
  { key: "prev_month", label: "Mois dernier" },
  { key: "30d", label: "30 derniers jours" },
  { key: "quarter", label: "Ce trimestre" },
  { key: "year", label: "Cette année" },
  { key: "prev_year", label: "Année dernière" },
];

export function PeriodSelect({ value, onChange, className }: { value: string; onChange: (p: Period) => void; className?: string }) {
  return (
    <Select value={value} onChange={(e) => onChange(periodOf(e.target.value))} className={cn("w-auto min-w-[170px]", className)} aria-label={tr("Période")}>
      {PERIODS.map((p) => (
        <option key={p.key} value={p.key}>
          {trNode(p.label)}
        </option>
      ))}
    </Select>
  );
}

/* ------------------------------------------------------------------ party (client / supplier) */

export function usePartyList(kind: "clients" | "suppliers") {
  const [items, setItems] = useState<Party[] | null>(null);
  const reload = async () => {
    const r = await api<{ items: Party[] }>(`admin/biz/${kind}`);
    setItems(r.items);
    return r.items;
  };
  useEffect(() => {
    void reload().catch(() => setItems([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);
  return { items, setItems, reload };
}

/** Searchable client / supplier picker with quick creation. */
export function PartySelect({
  kind,
  value,
  onChange,
  required,
  invalid,
  allowEmpty,
  placeholder,
}: {
  kind: "clients" | "suppliers";
  value: number | null;
  onChange: (id: number | null, party: Party | null) => void;
  required?: boolean;
  invalid?: boolean;
  allowEmpty?: string;
  placeholder?: string;
}) {
  const { items, reload } = usePartyList(kind);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [creating, setCreating] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = items?.find((p) => p.id === value) || null;
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (items || []).filter((p) => (p.active || p.id === value) && (!s || `${p.name} ${p.code} ${p.email} ${p.city} ${p.ice}`.toLowerCase().includes(s))).slice(0, 50);
  }, [items, q, value]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const pick = (p: Party | null) => {
    onChange(p?.id ?? null, p);
    setOpen(false);
    setQ("");
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-required={required}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex h-10 w-full items-center justify-between gap-2 rounded-lg border bg-surface px-3 text-start text-sm outline-none transition-[border-color,box-shadow] focus-visible:border-brand focus-visible:shadow-[0_0_0_3px_rgba(237,33,35,0.12)]",
          invalid ? "border-brand" : "border-fg/[0.12]",
        )}
      >
        <span className={cn("min-w-0 truncate", !selected && "text-fg/35")}>
          {selected ? (
            <>
              {selected.name}
              {selected.code && <span className="ms-2 text-xs text-fg/40">{selected.code}</span>}
            </>
          ) : (
            placeholder || (kind === "clients" ? tr("Choisir un client…") : tr("Choisir un fournisseur…"))
          )}
        </span>
        <Icon name="chevronDown" className="h-4 w-4 shrink-0 text-fg/40" />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full min-w-[280px] overflow-hidden rounded-xl border border-fg/10 bg-surface shadow-xl">
          <div className="border-b border-fg/[0.07] p-2">
            <Input
              autoFocus
              value={q}
              placeholder={tr("Rechercher par nom, code, ICE…")}
              onChange={(e) => {
                setQ(e.target.value);
                setActive(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((a) => Math.min(a + 1, list.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((a) => Math.max(a - 1, 0));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  if (list[active]) pick(list[active]);
                  else if (q.trim()) setCreating(q.trim());
                } else if (e.key === "Escape") setOpen(false);
              }}
              className="h-9"
            />
          </div>
          <ul id={listId} role="listbox" className="max-h-64 overflow-y-auto p-1">
            {allowEmpty && (
              <li role="option" aria-selected={value === null}>
                <button type="button" onClick={() => pick(null)} className="w-full rounded-lg px-3 py-2 text-start text-sm text-fg/55 hover:bg-fg/5">
                  {allowEmpty}
                </button>
              </li>
            )}
            {items === null && <li className="px-3 py-2 text-sm text-fg/45">{tr("Chargement…")}</li>}
            {list.map((p, i) => (
              <li key={p.id} role="option" aria-selected={p.id === value}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(p)}
                  className={cn("flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-start text-sm", i === active ? "bg-fg/5" : "", p.id === value && "font-semibold")}
                >
                  <span className="min-w-0 truncate">{p.name}</span>
                  <span className="shrink-0 text-xs text-fg/40">{[p.code, p.city].filter(Boolean).join(" · ")}</span>
                </button>
              </li>
            ))}
            {items !== null && !list.length && <li className="px-3 py-2 text-sm text-fg/45">{tr("Aucun résultat.")}</li>}
          </ul>
          <div className="border-t border-fg/[0.07] p-1">
            <button type="button" onClick={() => setCreating(q.trim() || "")} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-brand-600 hover:bg-brand/5">
              <Icon name="plus" className="h-4 w-4" />
              {q.trim() ? `Créer « ${q.trim()} »` : kind === "clients" ? tr("Nouveau client") : tr("Nouveau fournisseur")}
            </button>
          </div>
        </div>
      )}
      <PartyModal
        kind={kind}
        open={creating !== null}
        initial={creating !== null ? { name: creating } : null}
        onClose={() => setCreating(null)}
        onSaved={async (p) => {
          setCreating(null);
          await reload();
          pick(p);
        }}
      />
    </div>
  );
}

const RcScanBox = lazy(() => import("./RcScan").then((m) => ({ default: m.RcScanBox })));

/** Data opened in the form. `_review`: fields to check, highlighted (sent by the client). `form_id`: the client form they come from. */
export type PartyDraft = Partial<Party> & { _review?: string[]; form_id?: number };

const emptyParty = (kind: "clients" | "suppliers"): Partial<Party> => ({
  type: "company",
  name: "",
  code: "",
  contact_name: "",
  email: "",
  phone: "",
  address: "",
  city: "",
  country: "Maroc",
  ice: "",
  rc: "",
  if_number: "",
  category: "",
  currency: "MAD",
  payment_terms: kind === "clients" ? 30 : 30,
  opening_balance: 0,
  notes: "",
  active: true,
});

/** Create / edit a client or supplier. */
export function PartyModal({
  kind,
  open,
  initial,
  onClose,
  onSaved,
}: {
  kind: "clients" | "suppliers";
  open: boolean;
  initial: PartyDraft | null;
  onClose: () => void;
  onSaved: (p: Party) => void;
}) {
  const fb = useFeedback();
  const [f, setF] = useState<PartyDraft>(emptyParty(kind));
  const [scan, setScan] = useState(false);
  const [read, setRead] = useState<{ existing: { id: number; name: string } | null } | null>(null);
  const [review, setReview] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (open) {
      const { _review = [], ...data } = initial || {};
      setF({ ...emptyParty(kind), ...data });
      setReview(_review);
      setScan(false);
      setRead(null);
      setTried(false);
    }
  }, [open, initial, kind]);
  const set = <K extends keyof Party>(k: K, v: Party[K]) => setF((x) => ({ ...x, [k]: v }));
  const isClient = kind === "clients";
  const company = f.type === "company";
  const lang = uiLang();
  // Suppliers only have an ICE column.
  const ids = isClient ? idFields(f).filter((k) => company || f[k] || !["rc_court", "tp_number", "cnss_number"].includes(k)) : isMoroccan(f.country) || f.ice ? (["ice"] as const) : [];
  /** Main numbers of the country that the document does not show. */
  const missing = read ? idFields(f).filter((k) => !f[k] && !["rc_court", "tp_number", "cnss_number"].includes(k)) : [];
  /** Amber border on a field to check. */
  const mark = (k: keyof Party) => (review.includes(k) ? "border-amber-500/80! bg-amber-400/[0.08]!" : "");
  const save = async () => {
    setTried(true);
    if (!f.name?.trim()) return;
    setSaving(true);
    try {
      const body = { ...f, phone: intlPhone(f.phone, countryCode(f.country)) };
      const r = f.id
        ? await api<{ item: Party }>(`admin/biz/${kind}/${f.id}`, { method: "PUT", json: body })
        : await api<{ item: Party }>(`admin/biz/${kind}`, { method: "POST", json: body });
      fb.success(f.id ? "Fiche mise à jour." : isClient ? "Client créé." : "Fournisseur créé.");
      onSaved(r.item);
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
      size="lg"
      title={f.id ? f.name : isClient ? tr("Nouveau client") : tr("Nouveau fournisseur")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tr("Annuler")}
          </Button>
          <Button variant="primary" loading={saving} onClick={save} icon="check">
            {tr("Enregistrer")}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {isClient &&
          (scan ? (
            <Suspense fallback={<div className="h-40 sm:col-span-2" />}>
              <RcScanBox
                onCancel={() => setScan(false)}
                onDone={(r) => {
                  const country = storedCountry(countryCode(r.country));
                  setF((x) => ({ ...x, ...r.fields, ...(country && { country }), type: "company" }));
                  setReview([...Object.keys(r.fields), ...(country ? ["country"] : [])]);
                  setRead(r);
                  setScan(false);
                }}
              />
            </Suspense>
          ) : (
            <button type="button" onClick={() => setScan(true)} className="flex items-center gap-3 rounded-xl border border-dashed border-brand/40 bg-brand/[0.03] px-4 py-3 text-start hover:bg-brand/[0.06] sm:col-span-2">
              <Icon name="upload" className="h-5 w-5 shrink-0 text-brand-600" />
              <span>
                <span className="block text-sm font-semibold">{tr("Remplir avec le RC, Kbis, RCS… (PDF ou photo)")}</span>
                <span className="block text-xs text-fg/55">{tr("L’IA reconnaît le pays, lit les numéros et l’adresse, et vous vérifiez.")}</span>
              </span>
            </button>
          ))}
        {review.length > 0 && (
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.08] px-4 py-3 text-sm sm:col-span-2" role="status">
            <p className="font-semibold">{read ? tr("Champs remplis depuis le document : vérifiez ceux en orange, puis enregistrez.") : tr("Champs changés par le client : vérifiez ceux en orange, puis enregistrez.")}</p>
            {missing.length > 0 && <p className="mt-1 text-fg/70">{tr("Pas trouvé dans le document : {list}.", { list: missing.map((k) => idLabel(f.country, k, lang)).join(", ") })}</p>}
          </div>
        )}
        {read?.existing && read.existing.id !== f.id && (
          <p className="rounded-xl border border-brand/20 bg-brand/[0.06] px-4 py-3 text-sm sm:col-span-2" role="alert">
            {tr("Ce client existe déjà :")}{" "}
            <Link to={`/admin/sales/clients/${read.existing.id}`} onClick={onClose} className="font-semibold underline">
              {read.existing.name}
            </Link>
          </p>
        )}
        <Field label={tr("Type")}>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-fg/[0.05] p-1">
            {(["company", "individual"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => set("type", t)}
                className={cn("h-8 rounded-md text-sm font-medium", f.type === t ? "bg-surface shadow-sm" : "text-fg/55 hover:text-fg")}
              >
                {t === "company" ? tr("Entreprise") : tr("Particulier")}
              </button>
            ))}
          </div>
        </Field>
        <Field label={tr("Code")} hint={tr("Laisser vide pour une numérotation automatique.")}>
          <Input value={f.code || ""} onChange={(e) => set("code", e.target.value)} placeholder={isClient ? tr("CLT-001") : tr("FRS-001")} />
        </Field>
        <Field label={tr("Pays")} hint={tr("Les identifiants demandés changent selon le pays.")} className="sm:col-span-2">
          <Select value={countryCode(f.country)} className={mark("country")} onChange={(e) => set("country", storedCountry(e.target.value))}>
            <CountryOptions value={f.country} lang={lang} />
          </Select>
        </Field>
        <Field label={f.type === "company" ? tr("Raison sociale") : tr("Nom complet")} required className="sm:col-span-2">
          <Input value={f.name || ""} onChange={(e) => set("name", e.target.value)} aria-invalid={tried && !f.name?.trim()} className={tried && !f.name?.trim() ? "border-brand" : mark("name")} autoFocus />
        </Field>
        {f.type === "company" && (
          <Field label={tr("Contact")}>
            <Input value={f.contact_name || ""} className={mark("contact_name")} onChange={(e) => set("contact_name", e.target.value)} placeholder={tr("Nom de l’interlocuteur")} />
          </Field>
        )}
        <Field label={tr("E-mail")}>
          <Input type="email" value={f.email || ""} className={mark("email")} onChange={(e) => set("email", e.target.value)} />
        </Field>
        <Field label={tr("Téléphone / WhatsApp")} htmlFor="party-phone">
          <PhoneField id="party-phone" value={f.phone || ""} country={countryCode(f.country)} className={mark("phone")} onChange={(v) => set("phone", v)} />
        </Field>
        {isClient && (
          <Field label={tr("Site web")}>
            <Input value={f.website || ""} dir="ltr" inputMode="url" autoCapitalize="none" autoCorrect="off" className={mark("website")} onChange={(e) => set("website", e.target.value)} placeholder="www.exemple.com" />
          </Field>
        )}
        {!isClient && (
          <Field label={tr("Catégorie")}>
            <Input value={f.category || ""} onChange={(e) => set("category", e.target.value)} placeholder={tr("Impression, location matériel, freelance…")} />
          </Field>
        )}
        <Field label={tr("Adresse")} className="sm:col-span-2">
          <Textarea rows={2} value={f.address || ""} className={mark("address")} onChange={(e) => set("address", e.target.value)} />
        </Field>
        <Field label={tr("Ville")}>
          <Input value={f.city || ""} className={mark("city")} onChange={(e) => set("city", e.target.value)} />
        </Field>
        {ids.map((k) => {
          const doubt = ["format", "key"].includes(checkId(f.country, k, f[k]));
          const hint = idHint(f.country, k, lang);
          return (
            <Field key={k} label={idLabel(f.country, k, lang)} hint={doubt ? <span className="text-brand-600">{tr("Ce numéro semble faux : vérifiez-le.")} {hint}</span> : hint}>
              <Input value={f[k] || ""} dir="ltr" className={mark(k)} onChange={(e) => set(k, e.target.value)} />
            </Field>
          );
        })}
        {!isClient && isMoroccan(f.country) && (
          <Field label={tr("Identifiant fiscal (IF)")} hint={tr("Demandé dans le relevé de déductions de TVA.")}>
            <Input value={f.if_number || ""} dir="ltr" onChange={(e) => set("if_number", e.target.value)} />
          </Field>
        )}
        {isClient && (
          <>
            {company &&
              (
                [
                  ["legal_form", "Forme juridique"],
                  ["capital", "Capital social"],
                  ["activity", "Activité"],
                ] as const
              ).map(([k, label]) => (
                <Field key={k} label={tr(label)}>
                  <Input value={f[k] || ""} className={mark(k)} onChange={(e) => set(k, e.target.value)} />
                </Field>
              ))}
            <Field label={tr("Devise de facturation")}>
              <Select value={f.currency || "MAD"} onChange={(e) => set("currency", e.target.value as Party["currency"])}>
                {Object.entries(CURRENCY_LABEL).map(([k, v0]) => [k, tr(v0)] as const).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}
        <Field label={tr("Délai de paiement (jours)")}>
          <Input type="number" min={0} max={365} value={f.payment_terms ?? 30} onChange={(e) => set("payment_terms", Number(e.target.value))} />
        </Field>
        {!isClient && (
          <Field label={tr("Solde d’ouverture (dette, MAD)")} hint={tr("Montant déjà dû à ce fournisseur avant l’utilisation du module.")}>
            <Input type="number" step="0.01" value={f.opening_balance ?? 0} onChange={(e) => set("opening_balance", Number(e.target.value))} />
          </Field>
        )}
        <Field label={tr("Notes internes")} className="sm:col-span-2">
          <Textarea rows={2} value={f.notes || ""} onChange={(e) => set("notes", e.target.value)} />
        </Field>
        {f.id && (
          <div className="sm:col-span-2">
            <Toggle checked={!!f.active} onChange={(v) => set("active", v)} label={tr("Fiche active")} hint={tr("Les fiches archivées n’apparaissent plus dans les sélecteurs.")} />
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ payments */

/** Record a full or partial payment on an invoice (or a purchase order). */
export function PaymentModal({
  open,
  onClose,
  doc,
  kind = "in",
  clientId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  doc?: BizDoc | null;
  kind?: "in" | "out";
  clientId?: number | null;
  onSaved: (d: BizDoc) => void;
}) {
  const fb = useFeedback();
  const [docs, setDocs] = useState<BizDoc[] | null>(null);
  const [docId, setDocId] = useState<number | null>(null);
  const [full, setFull] = useState(true);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today());
  const [method, setMethod] = useState("transfer");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDate(today());
    setReference("");
    setNotes("");
    setDueDate("");
    setFull(true);
    if (doc) {
      setDocs([doc]);
      setDocId(doc.id);
      setMethod(doc.payment_method || "transfer");
      setAmount(String(doc.remaining));
    } else {
      setDocs(null);
      setDocId(null);
      setAmount("");
      const type = kind === "out" ? "purchase" : "invoice";
      api<{ items: BizDoc[] }>(`admin/biz/documents?type=${type}&balance=open${clientId ? `&client_id=${clientId}` : ""}`)
        .then((r) => setDocs(r.items))
        .catch((e) => {
          setDocs([]);
          fb.error(e);
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, doc, kind, clientId]);

  const current = docs?.find((d) => d.id === docId) || null;
  useEffect(() => {
    if (current && full) setAmount(String(current.remaining));
  }, [current, full]);

  const value = round2(Number(String(amount).replace(",", ".")) || 0);
  const tooMuch = current ? value > current.remaining + 0.005 : false;
  const left = current ? round2(Math.max(0, current.remaining - value)) : 0;

  const save = async () => {
    if (!current || value <= 0 || tooMuch) return;
    setSaving(true);
    try {
      const r = await api<{ document: BizDoc }>("admin/biz/payments", {
        method: "POST",
        json: { document_id: current.id, amount: value, date, method, reference, notes, due_date: left > 0 ? dueDate || null : null },
      });
      fb.success(left > 0 ? `Paiement partiel enregistré — reste ${money(left, current.currency)}.` : "Paiement enregistré — document soldé.");
      onSaved(r.document);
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
      title={kind === "out" ? tr("Enregistrer un règlement fournisseur") : tr("Enregistrer un paiement")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tr("Annuler")}
          </Button>
          <Button variant="primary" icon="check" loading={saving} disabled={!current || value <= 0 || tooMuch} onClick={save}>
            {tr("Enregistrer")}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={kind === "out" ? tr("Bon de commande") : tr("Facture")} required className="sm:col-span-2">
          {doc ? (
            <div className="flex h-10 items-center rounded-lg bg-fg/[0.04] px-3 text-sm">
              <span className="font-semibold">{doc.number}</span>
              <span className="ms-2 truncate text-fg/55">— {doc.party_name}</span>
            </div>
          ) : (
            <Select value={docId ?? ""} onChange={(e) => setDocId(Number(e.target.value) || null)}>
              <option value="">{docs === null ? tr("Chargement…") : docs.length ? tr("Choisir…") : tr("Aucun document en attente de paiement")}</option>
              {docs?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.number} — {d.party_name} {tr("— reste")} {money(d.remaining, d.currency)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {current && (
          <div className="grid grid-cols-3 gap-2 rounded-xl bg-fg/[0.03] p-3 text-center text-xs sm:col-span-2">
            <div>
              <p className="text-fg/45">{tr("Montant")}</p>
              <p className="mt-0.5 font-semibold tabular-nums">{money(current.total, current.currency)}</p>
            </div>
            <div>
              <p className="text-fg/45">{tr("Déjà réglé")}</p>
              <p className="mt-0.5 font-semibold tabular-nums">{money(current.paid + current.credited, current.currency)}</p>
            </div>
            <div>
              <p className="text-fg/45">{tr("Reste à payer")}</p>
              <p className="mt-0.5 font-semibold tabular-nums text-brand-600">{money(current.remaining, current.currency)}</p>
            </div>
          </div>
        )}
        <Field label={tr("Type de paiement")} className="sm:col-span-2">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-fg/[0.05] p-1">
            {[
              { v: true, l: "Paiement total" },
              { v: false, l: "Paiement partiel" },
            ].map((o) => (
              <button key={o.l} type="button" onClick={() => setFull(o.v)} className={cn("h-8 rounded-md text-sm font-medium", full === o.v ? "bg-surface shadow-sm" : "text-fg/55 hover:text-fg")}>
                {o.l}
              </button>
            ))}
          </div>
        </Field>
        <Field label={`Montant (${current?.currency || "MAD"})`} required hint={tooMuch ? <span className="text-brand-600">{tr("Le montant dépasse le reste à payer.")}</span> : undefined}>
          <Input type="number" step="0.01" min={0} value={amount} disabled={full} onChange={(e) => setAmount(e.target.value)} className="tabular-nums" />
        </Field>
        <Field label={tr("Date du paiement")} required>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={tr("Mode de paiement")}>
          <Select value={method} onChange={(e) => setMethod(e.target.value)}>
            {Object.entries(METHODS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={tr("Référence")} hint={tr("N° de chèque, de virement…")}>
          <Input value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
        {!full && current && left > 0 && (
          <Field label={tr("Prochaine échéance (reste)")} hint={`Reste après ce paiement : ${money(left, current.currency)}`} className="sm:col-span-2">
            <Input type="date" value={dueDate} min={date} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
        )}
        <Field label={tr("Note")} className="sm:col-span-2">
          <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ misc */

export function DocLink({ d }: { d: Pick<BizDoc, "id" | "type" | "number"> }) {
  return (
    <Link to={`${DOC_META[d.type].path}/${d.id}`} className="whitespace-nowrap font-semibold hover:text-brand-600 hover:underline">
      {d.number}
    </Link>
  );
}

export function DueCell({ d }: { d: Pick<BizDoc, "due_date" | "days_overdue" | "remaining"> }) {
  if (!d.due_date) return <span className="text-fg/30">—</span>;
  return (
    <span className={cn("whitespace-nowrap", d.days_overdue > 0 && "font-medium text-brand-600")}>
      {dateFr(d.due_date)}
      {d.days_overdue > 0 && <span className="block text-[11px] font-normal">+{d.days_overdue} {tr("j de retard")}</span>}
    </span>
  );
}

/** Loading skeleton rows for tables. */
export function SkeletonRows({ cols, rows = 6 }: { cols: number; rows?: number }) {
  return (
    <tbody>
      {Array.from({ length: rows }, (_, i) => (
        <tr key={i}>
          {Array.from({ length: cols }, (_, j) => (
            <td key={j} className="border-b border-fg/[0.05] px-3 py-3.5 first:ps-5 last:pe-5">
              <div className="h-3.5 animate-pulse rounded bg-fg/[0.07]" style={{ width: `${40 + ((i * 7 + j * 13) % 50)}%` }} />
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  );
}

/** Bottom-anchored action bar for multi-selection. */
export function SelectionBar({ count, children, onClear }: { count: number; children: ReactNode; onClear: () => void }) {
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          initial={{ y: 60, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 60, opacity: 0 }}
          className="sticky bottom-4 z-40 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-3 text-white shadow-2xl"
        >
          <span className="text-sm">
            <b>{count}</b> {count > 1 ? tr("sélectionnés") : tr("sélectionné")}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {children}
            <button type="button" onClick={onClear} className="h-9 rounded-lg px-3 text-sm text-white/70 hover:bg-white/10 hover:text-white">
              {tr("Annuler")}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Shows a warning when commercial settings could not be loaded. */
export function useBizReady() {
  const { biz, meta, error } = useBiz();
  return { biz, meta, error, ready: !!biz && !!meta };
}
