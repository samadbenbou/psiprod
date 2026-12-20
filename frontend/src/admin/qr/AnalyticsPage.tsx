import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { PaperStage } from "../biz/paper";
import { printStage } from "../biz/pdf";
import { ChartCard, Donut, Legend, LineChart, SERIES, StatTile, compact, pctChange } from "../charts";
import { tr, trn, uiLocale, useUiLang } from "../i18n";
import { Empty, Input, Loading, PageHeader, Select, formatDate, useFeedback } from "../ui";
import { Segmented, TypeBadge, countryName, flag, ltr } from "./components";
import { QIcon } from "./icons";
import { typeDef, type QrItem } from "./types";

type Row = { label: string; scans: number; unique?: number };
type Report = {
  from: string;
  to: string;
  tz: string;
  unit: "day" | "week" | "month";
  days: number;
  qr: QrItem | null;
  folder: string;
  totals: { scans: number; unique: number; first_scan_at: string | null; last_scan_at: string | null };
  previous: { from: string; to: string; scans: number; unique: number };
  now: { total: number; today: number; d7: number; d30: number; last_scan_at: string | null };
  series: { date: string; scans: number; unique: number }[];
  countries: Row[];
  regions: { label: string; country: string; scans: number }[];
  cities: { label: string; country: string; scans: number; unique: number }[];
  devices: Row[];
  os: Row[];
  os_versions: Row[];
  browsers: Row[];
  brands: Row[];
  languages: Row[];
  heat: number[][];
  codes: { id: number; name: string; type: string; code: string; folder: string; scans: number; unique: number }[];
  types: Row[];
};

const RANGES = [
  { value: "7d", label: "7 jours" },
  { value: "30d", label: "30 jours" },
  { value: "90d", label: "90 jours" },
  { value: "365d", label: "12 mois" },
  { value: "custom", label: "Personnalisée" },
];
const DEVICES: Record<string, string> = { mobile: "Mobile", tablet: "Tablette", desktop: "Ordinateur" };
const DEVICE_COLORS: Record<string, string> = { mobile: SERIES[0], tablet: SERIES[2], desktop: SERIES[1] };

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
const browserTz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Casablanca";
  } catch {
    return "Africa/Casablanca";
  }
};
const nf = () => new Intl.NumberFormat(uiLocale());
const pct = (n: number, total: number) => (total ? Math.round((n / total) * 1000) / 10 : 0);

function bucketLabel(b: string, unit: Report["unit"], long = false) {
  const d = new Date(`${b}T12:00:00`);
  if (Number.isNaN(d.getTime())) return b;
  const loc = uiLocale();
  if (unit === "month") return d.toLocaleDateString(loc, { month: long ? "long" : "short", year: long ? "numeric" : "2-digit" });
  const day = d.toLocaleDateString(loc, { day: "numeric", month: "short", ...(long && unit === "day" ? { weekday: "short", year: "numeric" } : {}) });
  return unit === "week" ? (long ? tr("Semaine du {d}", { d: day }) : day) : day;
}

let langNames: Intl.DisplayNames | null = null;
let langLoc = "";
function languageName(code: string) {
  try {
    if (!langNames || langLoc !== uiLocale()) {
      langNames = new Intl.DisplayNames([uiLocale()], { type: "language" });
      langLoc = uiLocale();
    }
    return langNames.of(code) || code;
  } catch {
    return code;
  }
}
const deviceName = (d: string) => tr(DEVICES[d] || d);
const osLabel = (s: string) => (s === "Other" ? tr("Autre") : s);
const country = (c: string) => `${flag(c)} ${countryName(c, uiLocale())}`.trim();

/** Weekday names, Monday first. */
const weekdays = (style: "short" | "long" = "short") => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i, 12).toLocaleDateString(uiLocale(), { weekday: style }));

export default function AnalyticsPage() {
  useUiLang();
  const { id } = useParams();
  const qrId = id && /^\d+$/.test(id) ? id : "";
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const fb = useFeedback();
  const range = sp.get("range") || "30d";
  const today = ymd(new Date());
  const days = Number(range.replace("d", "")) || 30;
  const from = range === "custom" ? sp.get("from") || addDays(today, -29) : addDays(today, -(days - 1));
  const to = range === "custom" ? sp.get("to") || today : today;
  const unit = sp.get("unit") || "";
  const folder = qrId ? "" : sp.get("folder") || "";

  const [codes, setCodes] = useState<QrItem[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [data, setData] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [printing, setPrinting] = useState(false);

  const query = useMemo(() => {
    const q = new URLSearchParams({ from, to, tz: browserTz() });
    if (qrId) q.set("qr", qrId);
    if (folder) q.set("folder", folder);
    if (unit) q.set("unit", unit);
    return q.toString();
  }, [from, to, qrId, folder, unit]);

  useEffect(() => {
    api<{ items: QrItem[]; folders: string[] }>("admin/qr")
      .then((r) => {
        setCodes(r.items.filter((i) => i.dynamic));
        setFolders(r.folders);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api<Report>(`admin/qr/analytics?${query}`)
      .then((r) => alive && setData(r))
      .catch((e) => {
        fb.error(e);
        if (qrId) nav("/admin/qr/analytics", { replace: true });
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  useEffect(() => {
    if (!printing) return;
    let cancelled = false;
    const t = window.setTimeout(async () => {
      if (cancelled) return;
      await printStage("a4", "@page { size: A4; margin: 12mm; }");
      setPrinting(false);
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [printing]);

  const setParam = (patch: Record<string, string>) => {
    const next = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k);
    setSp(next, { replace: true });
  };
  const pickCode = (v: string) => {
    const q = new URLSearchParams(sp);
    q.delete("folder");
    nav(`/admin/qr/${v ? `${v}/` : ""}analytics${q.toString() ? `?${q}` : ""}`);
  };

  const labels = useMemo(() => (data ? data.series.map((s) => bucketLabel(s.date, data.unit)) : []), [data]);
  const longLabels = useMemo(() => (data ? data.series.map((s) => bucketLabel(s.date, data.unit, true)) : []), [data]);

  if (!data && loading) return <Loading />;

  const t = data?.totals;
  const total = t?.scans || 0;
  const topCountry = data?.countries[0];
  const topDevice = data?.devices[0];
  const topOs = data?.os[0];
  const title = data?.qr ? data.qr.name : folder ? tr("Dossier « {f} »", { f: folder }) : tr("Statistiques des scans");
  const n = nf();

  return (
    <div>
      <PageHeader
        title={title}
        back={qrId ? `/admin/qr/${qrId}` : "/admin/qr"}
        description={qrId ? undefined : "Scans des QR codes dynamiques : quand, où et avec quels téléphones. Les robots et les aperçus de liens ne sont pas comptés."}
        actions={
          <>
            <a
              href={`/api/admin/qr/analytics/export?${query}`}
              download
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 bg-surface px-4 text-sm font-medium hover:bg-fg/[0.03]"
            >
              <QIcon name="download" className="h-[18px] w-[18px]" /> {tr("Exporter (CSV)")}
            </a>
            <button type="button" onClick={() => setPrinting(true)} disabled={!data || printing} className="inline-flex h-10 items-center gap-2 rounded-lg bg-ink px-4 text-sm font-medium text-white hover:bg-ink-4 disabled:opacity-50">
              <QIcon name="printer" className="h-[18px] w-[18px]" /> {tr("Rapport imprimable")}
            </button>
          </>
        }
      />

      {data?.qr && (
        <div className="mb-5 flex flex-wrap items-center gap-2 text-sm">
          <TypeBadge type={data.qr.type} />
          <span className="font-mono text-xs text-fg/50" dir="ltr">
            /q/{data.qr.code}
          </span>
          {!data.qr.active && <span className="rounded-full bg-fg/[0.06] px-2 py-0.5 text-[11px] font-semibold text-fg/55">{tr("Désactivé")}</span>}
          <Link to={`/admin/qr/${data.qr.id}`} className="ms-auto text-sm font-medium text-fg/60 hover:text-brand">
            {tr("Modifier le QR code")}
          </Link>
        </div>
      )}

      <div className="mb-6 flex flex-wrap items-end gap-3">
        <div role="tablist" aria-label={tr("Période")} className="inline-flex max-w-full flex-wrap items-center rounded-lg border border-fg/10 bg-surface p-1">
          {RANGES.map((r) => (
            <button
              key={r.value}
              type="button"
              role="tab"
              aria-selected={range === r.value}
              onClick={() => setParam(r.value === "custom" ? { range: "custom", from, to } : { range: r.value === "30d" ? "" : r.value, from: "", to: "" })}
              className={cn("h-8 rounded-md px-3 text-sm font-medium transition-colors", range === r.value ? "bg-fg text-surface" : "text-fg/60 hover:text-fg")}
            >
              {tr(r.label)}
            </button>
          ))}
        </div>
        {range === "custom" && (
          <div className="flex flex-wrap items-center gap-2">
            <Input type="date" dir="ltr" value={from} max={to} onChange={(e) => e.target.value && setParam({ from: e.target.value })} className="w-40" aria-label={tr("Du")} />
            <span className="text-fg/40">→</span>
            <Input type="date" dir="ltr" value={to} min={from} max={today} onChange={(e) => e.target.value && setParam({ to: e.target.value })} className="w-40" aria-label={tr("Au")} />
          </div>
        )}
        <Select value={qrId} onChange={(e) => pickCode(e.target.value)} className="w-full sm:w-56" aria-label={tr("QR code")}>
          <option value="">{tr("Tous les QR codes")}</option>
          {codes.map((c) => (
            <option key={c.id} value={String(c.id)}>
              {c.name}
            </option>
          ))}
        </Select>
        {!qrId && folders.length > 0 && (
          <Select value={folder} onChange={(e) => setParam({ folder: e.target.value })} className="w-full sm:w-48" aria-label={tr("Dossier")}>
            <option value="">{tr("Tous les dossiers")}</option>
            {folders.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </Select>
        )}
        {loading && <span className="text-xs text-fg/45">{tr("Chargement…")}</span>}
      </div>

      {data && (
        <div className={cn("space-y-6 transition-opacity", loading && "opacity-60")}>
          {total === 0 && (
            <div className="flex items-start gap-3 rounded-2xl border border-sky-500/25 bg-sky-500/[0.07] px-4 py-3 text-sm">
              <QIcon name="scan" className="mt-0.5 h-5 w-5 shrink-0 text-sky-700 dark:text-sky-300" />
              <div>
                <p className="font-semibold">{tr("Aucun scan sur cette période")}</p>
                <p className="mt-0.5 text-fg/60">{tr("Un scan est compté quand quelqu'un ouvre le lien court d'un QR code dynamique. Les codes statiques ne peuvent pas être suivis.")}</p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 xl:grid-cols-4">
            <StatTile
              label="Scans"
              value={n.format(total)}
              icon="scan"
              tone="brand"
              delta={pctChange(total, data.previous.scans)}
              trend={data.series.map((s) => s.scans)}
              sub={tr("Période précédente : {n}", { n: n.format(data.previous.scans) })}
            />
            <StatTile label="Scanners uniques" value={n.format(t?.unique || 0)} icon="users" delta={pctChange(t?.unique || 0, data.previous.unique)} trend={data.series.map((s) => s.unique)} sub="Une personne est comptée une fois par jour et par code" />
            <StatTile label="Aujourd'hui" value={n.format(data.now.today)} icon="clock" sub={data.now.last_scan_at ? tr("Dernier scan : {d}", { d: formatDate(data.now.last_scan_at) }) : tr("Aucun scan pour l'instant")} />
            <StatTile label="Depuis la création" value={n.format(data.now.total)} icon="history" sub={tr("7 derniers jours : {a} · 30 derniers jours : {b}", { a: n.format(data.now.d7), b: n.format(data.now.d30) })} />
            <StatTile label="7 derniers jours" value={n.format(data.now.d7)} icon="calendar" />
            <StatTile label="30 derniers jours" value={n.format(data.now.d30)} icon="calendar" />
            <StatTile label="Pays principal" value={topCountry ? country(topCountry.label) : "—"} icon="globe" sub={topCountry ? tr("{p} % des scans", { p: pct(topCountry.scans, total).toLocaleString(uiLocale()) }) : undefined} />
            <StatTile
              label="Appareil principal"
              value={topDevice ? deviceName(topDevice.label) : "—"}
              icon="devices"
              sub={topDevice ? tr("{p} % des scans", { p: pct(topDevice.scans, total).toLocaleString(uiLocale()) }) + (topOs ? ` · ${osLabel(topOs.label)} ${pct(topOs.scans, total).toLocaleString(uiLocale())} %` : "") : undefined}
            />
          </div>

          <ChartCard
            title={tr("Évolution des scans")}
            description={tr("Du {a} au {b}", { a: bucketLabel(data.from, "day", true), b: bucketLabel(data.to, "day", true) })}
            actions={
              <Segmented
                label="Regrouper par"
                size="sm"
                value={data.unit}
                onChange={(v) => setParam({ unit: v })}
                options={[
                  { value: "day", label: "Jour" },
                  { value: "week", label: "Semaine" },
                  { value: "month", label: "Mois" },
                ]}
              />
            }
            legend={<Legend shape="line" items={[{ name: "Scans", color: SERIES[0] }, { name: "Scanners uniques", color: SERIES[1] }]} />}
            table={{ head: ["Période", "Scans", "Scanners uniques"], rows: data.series.map((s, i) => [longLabels[i], n.format(s.scans), n.format(s.unique)]) }}
          >
            <LineChart
              labels={labels}
              tooltipLabels={longLabels}
              series={[
                { name: "Scans", values: data.series.map((s) => s.scans), color: SERIES[0] },
                { name: "Scanners uniques", values: data.series.map((s) => s.unique), color: SERIES[1] },
              ]}
            />
          </ChartCard>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <RankCard title="Pays" rows={data.countries.map((r) => ({ key: r.label, label: country(r.label), value: r.scans }))} total={total} color={SERIES[2]} empty="Le pays est détecté sur le site en ligne uniquement" max={10} />
            <RankCard
              title="Villes"
              rows={data.cities.map((r) => ({ key: `${r.label}-${r.country}`, label: r.label, sub: country(r.country), value: r.scans }))}
              total={total}
              color={SERIES[2]}
              empty="La ville est détectée sur le site en ligne uniquement"
              max={10}
            />
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <ChartCard title={tr("Appareils")} table={{ head: ["Appareil", "Scans", "%"], rows: data.devices.map((r) => [deviceName(r.label), n.format(r.scans), `${pct(r.scans, total)} %`]) }}>
              {data.devices.length ? (
                <Donut items={data.devices.map((r) => ({ label: deviceName(r.label), value: r.scans, color: DEVICE_COLORS[r.label] || SERIES[3] }))} center={{ label: tr("Scans"), value: compact(total) }} size={160} />
              ) : (
                <p className="py-8 text-center text-sm text-fg/40">{tr("Aucune donnée")}</p>
              )}
            </ChartCard>
            <RankCard title="Systèmes" rows={data.os.map((r) => ({ key: r.label, label: osLabel(r.label), value: r.scans }))} total={total} color={SERIES[0]} />
            <RankCard title="Versions des systèmes" rows={data.os_versions.map((r) => ({ key: r.label, label: r.label, value: r.scans }))} total={total} color={SERIES[0]} />
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <RankCard title="Marques de téléphones" rows={data.brands.map((r) => ({ key: r.label, label: r.label === "Android" ? tr("Android (marque inconnue)") : r.label, value: r.scans }))} total={total} color={SERIES[4]} description="Selon le navigateur : certaines marques Android ne sont pas identifiables." />
            <RankCard title="Navigateurs et applications" rows={data.browsers.map((r) => ({ key: r.label, label: osLabel(r.label), value: r.scans }))} total={total} color={SERIES[3]} description="Instagram, Facebook… = scan ouvert dans l'application." />
            <RankCard title="Langues des téléphones" rows={data.languages.map((r) => ({ key: r.label, label: languageName(r.label), value: r.scans }))} total={total} color={SERIES[5]} />
          </div>

          <HeatCard heat={data.heat} tz={data.tz} />

          {!qrId && (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <ChartCard title={tr("QR codes les plus scannés")}>
                {data.codes.length ? (
                  <div className="-mx-1 overflow-x-auto">
                    <table className="w-full min-w-[480px] text-sm">
                      <thead>
                        <tr className="text-xs text-fg/50">
                          <th className="px-2 py-2 text-start font-medium">{tr("QR code")}</th>
                          <th className="px-2 py-2 text-start font-medium">{tr("Type")}</th>
                          <th className="px-2 py-2 text-end font-medium">{tr("Scans")}</th>
                          <th className="px-2 py-2 text-end font-medium">{tr("Uniques")}</th>
                          <th className="px-2 py-2 text-end font-medium">%</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.codes.map((c) => (
                          <tr key={c.id} className="border-t border-fg/[0.05]">
                            <td className="max-w-[240px] px-2 py-2">
                              <Link to={`/admin/qr/${c.id}/analytics?${sp.toString()}`} className="block truncate font-medium hover:text-brand">
                                {c.name}
                              </Link>
                              {c.folder && <span className="block truncate text-xs text-fg/45">{c.folder}</span>}
                            </td>
                            <td className="px-2 py-2">
                              <TypeBadge type={c.type} />
                            </td>
                            <td className="px-2 py-2 text-end font-semibold tabular-nums">{n.format(c.scans)}</td>
                            <td className="px-2 py-2 text-end tabular-nums text-fg/60">{n.format(c.unique)}</td>
                            <td className="px-2 py-2 text-end tabular-nums text-fg/60">{pct(c.scans, total)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="py-8 text-center text-sm text-fg/40">{tr("Aucune donnée")}</p>
                )}
              </ChartCard>
              <ChartCard title={tr("Scans par type")}>
                {data.types.length ? (
                  <Donut items={data.types.map((r, i) => ({ label: tr(typeDef(r.label).label), value: r.scans, color: SERIES[i % SERIES.length] }))} size={150} />
                ) : (
                  <p className="py-8 text-center text-sm text-fg/40">{tr("Aucune donnée")}</p>
                )}
              </ChartCard>
            </div>
          )}

          <p className="text-xs text-fg/40">
            {tr("Fuseau horaire : {tz}. Données anonymisées : aucune adresse IP n'est conservée (empreinte quotidienne non réversible).", { tz: data.tz })}
          </p>
        </div>
      )}
      {!data && !loading && <Empty icon="chart" title="Statistiques indisponibles" />}

      {printing && data && (
        <PaperStage>
          <PrintReport data={data} title={title} />
        </PaperStage>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ cards */

function RankCard({ title, description, rows, total, color, empty = "Aucune donnée", max = 8 }: { title: string; description?: string; rows: { key: string; label: string; sub?: string; value: number }[]; total: number; color: string; empty?: string; max?: number }) {
  const [all, setAll] = useState(false);
  const n = nf();
  const list = all ? rows : rows.slice(0, max);
  const top = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ChartCard title={tr(title)} table={{ head: [title, "Scans", "%"], rows: rows.map((r) => [r.sub ? `${r.label} (${r.sub})` : r.label, n.format(r.value), `${pct(r.value, total)} %`]) }}>
      {!list.length ? (
        <p className="py-8 text-center text-sm text-fg/40">{tr(empty)}</p>
      ) : (
        <>
          <ul className="space-y-3">
            {list.map((r) => (
              <li key={r.key} title={`${r.label}: ${n.format(r.value)}`}>
                <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate text-fg/80">
                    {r.label}
                    {r.sub && <span className="ms-2 text-xs text-fg/40">{r.sub}</span>}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    <span className="font-semibold">{n.format(r.value)}</span>
                    <span className="ms-2 inline-block w-12 text-end text-xs text-fg/45">{pct(r.value, total).toLocaleString(uiLocale())} %</span>
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-fg/[0.06]">
                  <div className="h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${Math.max(2, (r.value / top) * 100)}%`, background: color }} />
                </div>
              </li>
            ))}
          </ul>
          {rows.length > max && (
            <button type="button" onClick={() => setAll((v) => !v)} className="mt-4 text-sm font-medium text-fg/60 hover:text-fg">
              {all ? tr("Voir moins") : trn(rows.length - max, "Voir {n} de plus", "Voir {n} de plus")}
            </button>
          )}
        </>
      )}
      {description && <p className="mt-4 text-xs text-fg/45">{tr(description)}</p>}
    </ChartCard>
  );
}

function HeatCard({ heat, tz }: { heat: number[][]; tz: string }) {
  const max = Math.max(1, ...heat.flat());
  const names = weekdays("short");
  const long = weekdays("long");
  const n = nf();
  const byDay = heat.map((r) => r.reduce((a, b) => a + b, 0));
  const byHour = Array.from({ length: 24 }, (_, h) => heat.reduce((a, r) => a + r[h], 0));
  const bestH = byHour.indexOf(Math.max(...byHour));
  const bestD = byDay.indexOf(Math.max(...byDay));
  const any = heat.flat().some((v) => v > 0);
  return (
    <ChartCard
      title={tr("Jours et heures de scan")}
      description={any ? tr("Pic : le {d} vers {h} h ({tz})", { d: long[bestD], h: ltr(bestH), tz }) : tr("Heure locale ({tz})", { tz })}
      table={{ head: ["Jour", ...Array.from({ length: 24 }, (_, h) => `${h} h`)], rows: heat.map((r, i) => [long[i], ...r.map((v) => n.format(v))]) }}
    >
      <div className="overflow-x-auto">
        <div dir="ltr" className="grid min-w-[620px] grid-cols-[48px_repeat(24,minmax(0,1fr))] gap-[3px] text-[10px] text-fg/45">
          <span />
          {Array.from({ length: 24 }, (_, h) => (
            <span key={h} className="text-center tabular-nums">
              {h % 3 === 0 ? h : ""}
            </span>
          ))}
          {heat.map((row, d) => (
            <HeatRow key={d} label={names[d]}>
              {row.map((v, h) => (
                <span
                  key={h}
                  className="aspect-square rounded-[3px]"
                  style={{ background: v ? `color-mix(in srgb, var(--color-brand) ${Math.round(15 + (v / max) * 85)}%, transparent)` : "var(--color-grid)" }}
                  title={`${long[d]} ${h}:00–${h}:59 · ${n.format(v)} ${trn(v, "scan", "scans")}`}
                />
              ))}
            </HeatRow>
          ))}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-end gap-2 text-[11px] text-fg/45">
        {tr("Moins")}
        {[0.15, 0.4, 0.65, 1].map((k) => (
          <span key={k} className="h-3 w-3 rounded-[3px]" style={{ background: `color-mix(in srgb, var(--color-brand) ${Math.round(k * 100)}%, transparent)` }} />
        ))}
        {tr("Plus")}
      </div>
    </ChartCard>
  );
}

function HeatRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <span className="flex items-center pe-1 text-[11px]">{label}</span>
      {children}
    </>
  );
}

/* ------------------------------------------------------------ printable report (A4, always light) */

const P_INK = "#111114";
const P_MUTED = "#6b6b73";
const P_LINE = "#e6e6ea";
const P_RED = "#ed2123";

function PrintReport({ data, title }: { data: Report; title: string }) {
  const n = nf();
  const total = data.totals.scans;
  const rtl = document.documentElement.dir === "rtl";
  const max = Math.max(1, ...data.series.map((s) => s.scans));
  const W = 680;
  const H = 150;
  const bw = W / Math.max(1, data.series.length);
  const heatMax = Math.max(1, ...data.heat.flat());
  const names = weekdays("short");
  const delta = pctChange(total, data.previous.scans);
  const section = { breakInside: "avoid" as const, marginTop: "7mm" };
  const h2 = { fontSize: "11pt", fontWeight: 700, margin: "0 0 2.5mm", color: P_INK };
  const table = (head: string[], rows: (string | number)[][]) => (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "8.6pt" }}>
      <thead>
        <tr>
          {head.map((h, i) => (
            <th key={i} style={{ textAlign: i === 0 ? "start" : "end", color: P_MUTED, fontWeight: 600, padding: "1.2mm 1.5mm", borderBottom: `1px solid ${P_LINE}` }}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.length ? (
          rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} style={{ textAlign: j === 0 ? "start" : "end", padding: "1mm 1.5mm", borderBottom: `1px solid ${P_LINE}`, fontVariantNumeric: "tabular-nums" }}>
                  {c}
                </td>
              ))}
            </tr>
          ))
        ) : (
          <tr>
            <td colSpan={head.length} style={{ padding: "2mm 1.5mm", color: P_MUTED }}>
              {tr("Aucune donnée")}
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
  const rank = (rows: { label: string; value: number }[], limit = 10) => rows.slice(0, limit).map((r) => [r.label, n.format(r.value), `${pct(r.value, total)} %`]);
  const kpi = (label: string, value: string, sub?: string) => (
    <div style={{ border: `1px solid ${P_LINE}`, borderRadius: "3mm", padding: "3mm 3.5mm" }}>
      <div style={{ fontSize: "16pt", fontWeight: 800, lineHeight: 1.1 }}>{value}</div>
      <div style={{ color: P_MUTED, fontSize: "8.4pt", marginTop: "1mm" }}>{label}</div>
      {sub && <div style={{ color: P_MUTED, fontSize: "7.6pt", marginTop: "0.6mm" }}>{sub}</div>}
    </div>
  );
  return (
    <div dir={rtl ? "rtl" : "ltr"} style={{ width: "186mm", background: "#fff", color: P_INK, fontFamily: '"IBM Plex Sans", "IBM Plex Sans Arabic", system-ui, sans-serif', fontSize: "9.4pt", lineHeight: 1.45 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8mm", borderBottom: `2px solid ${P_INK}`, paddingBottom: "4mm" }}>
        <div>
          <img src="/media/brand/logo-dark.svg" alt="PSIPROD" style={{ height: "11mm", width: "auto", display: "block" }} />
          <div style={{ color: P_MUTED, fontSize: "8pt", marginTop: "2mm" }} dir="ltr">
            www.psiprod.com
          </div>
        </div>
        <div style={{ textAlign: "end" }}>
          <div style={{ fontSize: "8pt", fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", color: P_RED }}>{tr("Rapport des scans QR")}</div>
          <div style={{ fontSize: "14pt", fontWeight: 800, marginTop: "1mm" }}>{title}</div>
          <div style={{ color: P_MUTED, fontSize: "8.4pt", marginTop: "1mm" }}>
            {tr("Du {a} au {b}", { a: bucketLabel(data.from, "day", true), b: bucketLabel(data.to, "day", true) })} · {data.tz}
          </div>
          <div style={{ color: P_MUTED, fontSize: "8pt" }}>{tr("Généré le {d}", { d: formatDate(new Date().toISOString()) })}</div>
        </div>
      </div>
      {data.qr && (
        <div style={{ marginTop: "3mm", fontSize: "8.6pt", color: P_MUTED }}>
          {tr(typeDef(data.qr.type).label)} · <span dir="ltr">{`${window.location.origin}/q/${data.qr.code}`}</span>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "3mm", marginTop: "6mm" }}>
        {kpi(tr("Scans"), n.format(total), delta == null ? undefined : `${delta >= 0 ? "+" : ""}${Math.round(delta)} % ${tr("vs période précédente")}`)}
        {kpi(tr("Scanners uniques"), n.format(data.totals.unique))}
        {kpi(tr("Pays principal"), data.countries[0] ? countryName(data.countries[0].label, uiLocale()) : "—", data.countries[0] ? `${pct(data.countries[0].scans, total)} %` : undefined)}
        {kpi(tr("Appareil principal"), data.devices[0] ? deviceName(data.devices[0].label) : "—", data.devices[0] ? `${pct(data.devices[0].scans, total)} %` : undefined)}
      </div>

      <div style={section}>
        <h2 style={h2}>{tr("Évolution des scans")}</h2>
        <svg viewBox={`0 0 ${W} ${H + 18}`} style={{ width: "100%", height: "auto", display: "block" }} direction="ltr">
          <line x1="0" y1={H} x2={W} y2={H} stroke={P_LINE} />
          {data.series.map((s, i) => {
            const h = (s.scans / max) * (H - 14);
            return (
              <g key={s.date}>
                <rect x={i * bw + bw * 0.15} y={H - h} width={Math.max(1, bw * 0.7)} height={h} fill={P_RED} rx={Math.min(3, bw * 0.2)} />
                {s.scans > 0 && bw >= 18 && (
                  <text x={i * bw + bw / 2} y={H - h - 3} textAnchor="middle" fontSize="9" fill={P_INK}>
                    {s.scans}
                  </text>
                )}
                {(data.series.length <= 16 || i % Math.ceil(data.series.length / 12) === 0) && (
                  <text x={i * bw + bw / 2} y={H + 13} textAnchor="middle" fontSize="9" fill={P_MUTED}>
                    {bucketLabel(s.date, data.unit)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        <div style={{ color: P_MUTED, fontSize: "8pt", marginTop: "1mm" }}>
          {tr("Maximum : {n} scans", { n: n.format(max === 1 && !data.series.some((s) => s.scans) ? 0 : max) })} · {tr("Période précédente : {n}", { n: n.format(data.previous.scans) })}
        </div>
      </div>

      <div style={{ ...section, display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6mm" }}>
        <div>
          <h2 style={h2}>{tr("Pays")}</h2>
          {table([tr("Pays"), tr("Scans"), "%"], rank(data.countries.map((r) => ({ label: country(r.label), value: r.scans })), 12))}
        </div>
        <div>
          <h2 style={h2}>{tr("Villes")}</h2>
          {table([tr("Ville"), tr("Scans"), "%"], rank(data.cities.map((r) => ({ label: `${r.label} (${r.country})`, value: r.scans })), 12))}
        </div>
      </div>

      <div style={{ ...section, display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "5mm" }}>
        <div>
          <h2 style={h2}>{tr("Appareils")}</h2>
          {table([tr("Appareil"), tr("Scans"), "%"], rank(data.devices.map((r) => ({ label: deviceName(r.label), value: r.scans }))))}
        </div>
        <div>
          <h2 style={h2}>{tr("Systèmes")}</h2>
          {table([tr("Système"), tr("Scans"), "%"], rank(data.os_versions.map((r) => ({ label: r.label, value: r.scans })), 8))}
        </div>
        <div>
          <h2 style={h2}>{tr("Marques de téléphones")}</h2>
          {table([tr("Marque"), tr("Scans"), "%"], rank(data.brands.map((r) => ({ label: r.label === "Android" ? tr("Android (marque inconnue)") : r.label, value: r.scans })), 8))}
        </div>
      </div>

      <div style={{ ...section, display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6mm" }}>
        <div>
          <h2 style={h2}>{tr("Navigateurs et applications")}</h2>
          {table([tr("Navigateur"), tr("Scans"), "%"], rank(data.browsers.map((r) => ({ label: osLabel(r.label), value: r.scans })), 8))}
        </div>
        <div>
          <h2 style={h2}>{tr("Langues des téléphones")}</h2>
          {table([tr("Langue"), tr("Scans"), "%"], rank(data.languages.map((r) => ({ label: languageName(r.label), value: r.scans })), 8))}
        </div>
      </div>

      <div style={section}>
        <h2 style={h2}>{tr("Jours et heures de scan")}</h2>
        <table dir="ltr" style={{ width: "100%", borderCollapse: "separate", borderSpacing: "1.5px", fontSize: "6.8pt", color: P_MUTED }}>
          <thead>
            <tr>
              <th />
              {Array.from({ length: 24 }, (_, h) => (
                <th key={h} style={{ fontWeight: 500 }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.heat.map((row, d) => (
              <tr key={d}>
                <td style={{ paddingInlineEnd: "1.5mm", whiteSpace: "nowrap" }}>{names[d]}</td>
                {row.map((v, h) => (
                  <td key={h} style={{ height: "4.2mm", borderRadius: "1px", textAlign: "center", color: v / heatMax > 0.55 ? "#fff" : P_INK, background: v ? `rgba(237,33,35,${(0.12 + (v / heatMax) * 0.88).toFixed(2)})` : "#f3f3f5" }}>
                    {v || ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!data.qr && data.codes.length > 0 && (
        <div style={section}>
          <h2 style={h2}>{tr("QR codes les plus scannés")}</h2>
          {table(
            [tr("QR code"), tr("Type"), tr("Scans"), tr("Uniques"), "%"],
            data.codes.slice(0, 15).map((c) => [c.name, tr(typeDef(c.type).label), n.format(c.scans), n.format(c.unique), `${pct(c.scans, total)} %`]),
          )}
        </div>
      )}

      <div style={{ marginTop: "8mm", borderTop: `1px solid ${P_LINE}`, paddingTop: "2.5mm", color: P_MUTED, fontSize: "7.6pt" }}>
        {tr("Données anonymisées : aucune adresse IP n'est conservée. Les robots et les aperçus de liens (WhatsApp, Facebook…) ne sont pas comptés. Un scanner unique est compté une fois par jour et par code.")}
      </div>
    </div>
  );
}

