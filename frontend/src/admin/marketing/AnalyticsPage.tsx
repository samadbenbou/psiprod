import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { BarList, ChartCard, Donut, Legend, LineChart, SERIES, StatTile, compact, pctChange } from "../charts";
import { Card, Icon, Loading, PageHeader, useLoad } from "../ui";
import { tr, trNode, uiLocale } from "../i18n";

type Row = { label: string; visitors: number; pageviews?: number };
type Totals = {
  visitors: number;
  pageviews: number;
  pages_per_visit: number;
  bounce_rate: number;
  conversions: { contact: number; apply: number; newsletter: number; order: number };
  conversion_total: number;
  conversion_rate: number;
};
export type AnalyticsReport = {
  range: string;
  unit: "day" | "month";
  totals: Totals;
  previous: Totals;
  series: { date: string; visitors: number; pageviews: number; conversions: number }[];
  pages: Row[];
  entry_pages: Row[];
  referrers: Row[];
  sources: Row[];
  mediums: Row[];
  campaigns: Row[];
  countries: Row[];
  cities: Row[];
  devices: Row[];
  browsers: Row[];
  os: Row[];
  languages: Row[];
  conversions: { type: string; count: number }[];
  realtime: { visitors: number; pages: { label: string; visitors: number }[] };
};

const RANGES = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "12m", label: "12 months" },
];
const LANG_NAMES: Record<string, string> = { en: "English", fr: "Français", ar: "العربية" };
const DEVICE_NAMES: Record<string, string> = { desktop: "Desktop", mobile: "Mobile", tablet: "Tablet" };
const CONVERSION_NAMES: Record<string, string> = { contact: "Contact form", apply: "Job applications", newsletter: "Newsletter sign-ups", order: "Services booked online" };
const nf = new Intl.NumberFormat("en-GB");

let regionNames: Intl.DisplayNames | null = null;
function countryName(code: string) {
  try {
    regionNames ??= new Intl.DisplayNames(["en"], { type: "region" });
    return regionNames.of(code) || code;
  } catch {
    return code;
  }
}
const flag = (code: string) => (/^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0))) : "");

function bucketLabel(b: string, unit: "day" | "month", long = false) {
  const d = new Date(unit === "month" ? `${b}-01T12:00:00` : `${b}T12:00:00`);
  if (Number.isNaN(d.getTime())) return b;
  return unit === "month" ? d.toLocaleDateString(uiLocale(), { month: "short", year: long ? "numeric" : "2-digit" }) : d.toLocaleDateString(uiLocale(), { day: "numeric", month: "short", ...(long ? { weekday: "short" } : {}) });
}

/** Real-time visitors (last 5 minutes), refreshed every 30 s. */
export function RealtimeBadge({ initial }: { initial?: number }) {
  const [n, setN] = useState(initial ?? 0);
  useEffect(() => {
    if (initial !== undefined) setN(initial);
  }, [initial]);
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      api<{ visitors: number }>("admin/analytics/realtime")
        .then((r) => setN(r.visitors))
        .catch(() => {});
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <span className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 bg-surface px-3 text-sm" title={tr("Visitors in the last 5 minutes")}>
      <span className="relative flex h-2.5 w-2.5">
        {n > 0 && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-60" />}
        <span className={cn("relative inline-flex h-2.5 w-2.5 rounded-full", n > 0 ? "bg-emerald-500" : "bg-fg/25")} />
      </span>
      <span className="font-semibold tabular-nums">{n}</span>
      <span className="text-fg/55">{tr("online now")}</span>
    </span>
  );
}

export function RangeTabs({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div role="tablist" aria-label={tr("Period")} className="inline-flex h-10 items-center rounded-lg border border-fg/10 bg-surface p-1">
      {RANGES.map((r) => (
        <button
          key={r.value}
          type="button"
          role="tab"
          aria-selected={value === r.value}
          onClick={() => onChange(r.value)}
          className={cn("h-8 rounded-md px-3 text-sm font-medium transition-colors", value === r.value ? "bg-fg text-surface" : "text-fg/60 hover:text-fg")}
        >
          {trNode(r.label)}
        </button>
      ))}
    </div>
  );
}

function ListCard({ title, description, rows, label = (s) => s, empty = "No data for this period", color, metric = "Visitors" }: { title: string; description?: string; rows: Row[]; label?: (s: string) => string; empty?: string; color?: string; metric?: string }) {
  return (
    <ChartCard title={title} description={description} table={{ head: [title, metric, ...(rows.some((r) => r.pageviews !== undefined) ? ["Page views"] : [])], rows: rows.map((r) => [label(r.label), nf.format(r.visitors), ...(r.pageviews !== undefined ? [nf.format(r.pageviews)] : [])]) }}>
      <BarList items={rows.map((r) => ({ label: label(r.label), value: r.visitors }))} color={color} empty={empty} format={(n) => nf.format(n)} />
    </ChartCard>
  );
}

export default function AnalyticsPage() {
  const [range, setRange] = useState(() => localStorage.getItem("psi_admin_analytics_range") || "30d");
  const { data, loading } = useLoad<AnalyticsReport>(`admin/analytics?range=${range}`);
  useEffect(() => localStorage.setItem("psi_admin_analytics_range", range), [range]);

  const labels = useMemo(() => (data ? data.series.map((s) => bucketLabel(s.date, data.unit)) : []), [data]);
  const longLabels = useMemo(() => (data ? data.series.map((s) => bucketLabel(s.date, data.unit, true)) : []), [data]);

  const t = data?.totals;
  const p = data?.previous;
  const prevLabel = range === "12m" ? tr("previous 12 months") : tr("previous {n} days", { n: range.replace("d", "") });

  return (
    <>
      <PageHeader
        title={tr("Analytics")}
        description={tr("Privacy-friendly website statistics: no cookies, no personal data. Visitors are counted once per day.")}
        actions={
          <>
            <RealtimeBadge initial={data?.realtime.visitors} />
            <RangeTabs value={range} onChange={setRange} />
          </>
        }
      />
      {loading && !data ? (
        <Loading />
      ) : !data || !t || !p ? null : (
        <div className={cn("space-y-6 transition-opacity", loading && "opacity-60")}>
          {t.visitors === 0 && p.visitors === 0 && (
            <div className="flex items-start gap-3 rounded-2xl border border-sky-500/20 bg-sky-500/[0.06] px-5 py-4 text-sm">
              <Icon name="activity" className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
              <p className="text-fg/70">{tr("No visits recorded yet for this period. Statistics fill in automatically as soon as people visit the website (your own visits from the admin are not counted).")}</p>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <StatTile label={tr("Visitors")} value={nf.format(t.visitors)} icon="users" delta={pctChange(t.visitors, p.visitors)} trend={data.series.map((s) => s.visitors)} sub={tr("vs {n} · {period}", { n: nf.format(p.visitors), period: prevLabel })} />
            <StatTile label={tr("Page views")} value={nf.format(t.pageviews)} icon="eye" delta={pctChange(t.pageviews, p.pageviews)} trend={data.series.map((s) => s.pageviews)} sub={tr("vs {n}", { n: nf.format(p.pageviews) })} />
            <StatTile label={tr("Pages / visit")} value={t.pages_per_visit.toLocaleString("en-GB")} icon="layers" delta={pctChange(t.pages_per_visit, p.pages_per_visit)} />
            <StatTile label={tr("Bounce rate")} value={`${t.bounce_rate.toLocaleString("en-GB")} %`} icon="refresh" delta={pctChange(t.bounce_rate, p.bounce_rate)} upIsGood={false} sub={tr("Visits with a single page")} />
            <StatTile
              label={tr("Conversions")}
              value={nf.format(t.conversion_total)}
              icon="trendUp"
              tone="success"
              delta={pctChange(t.conversion_total, p.conversion_total)}
              sub={tr("{rate} % of visitors · {contact} contact · {order} bookings · {apply} applications · {newsletter} newsletter", { rate: t.conversion_rate.toLocaleString("en-GB"), contact: t.conversions.contact, apply: t.conversions.apply, newsletter: t.conversions.newsletter, order: t.conversions.order })}
            />
          </div>

          <ChartCard
            title={tr("Visitors & page views")}
            description={range === "12m" ? tr("Per month") : tr("Per day")}
            legend={
              <Legend
                shape="line"
                items={[
                  { name: "Visitors", color: SERIES[0], value: nf.format(t.visitors) },
                  { name: "Page views", color: SERIES[1], value: nf.format(t.pageviews) },
                ]}
              />
            }
            table={{ head: [range === "12m" ? "Month" : "Day", "Visitors", "Page views", "Conversions"], rows: data.series.map((s, i) => [longLabels[i], nf.format(s.visitors), nf.format(s.pageviews), nf.format(s.conversions)]) }}
          >
            <LineChart
              labels={labels}
              tooltipLabels={longLabels}
              series={[
                { name: "Visitors", values: data.series.map((s) => s.visitors), color: SERIES[0] },
                { name: "Page views", values: data.series.map((s) => s.pageviews), color: SERIES[1] },
              ]}
              format={compact}
            />
          </ChartCard>

          <div className="grid gap-6 lg:grid-cols-2">
            <ListCard title={tr("Top pages")} description={tr("Most visited pages")} rows={data.pages} metric="Visitors" />
            <ListCard title={tr("Entry pages")} description={tr("First page of each visit")} rows={data.entry_pages} color={SERIES[2]} />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <ListCard title={tr("Referrers")} description={tr("Websites that sent visitors")} rows={data.referrers} empty={tr("Direct visits only")} color={SERIES[1]} />
            <ListCard title={tr("Campaigns")} description={tr("utm_campaign")} rows={data.campaigns} empty={tr("No campaign links yet — build one in Marketing tools")} color={SERIES[3]} />
            <ListCard title={tr("Sources")} description={tr("utm_source (and Google / Meta ad clicks)")} rows={data.sources} empty={tr("No tagged links yet")} color={SERIES[4]} />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <ChartCard title={tr("Devices")} table={{ head: ["Device", "Visitors"], rows: data.devices.map((d) => [DEVICE_NAMES[d.label] || d.label, nf.format(d.visitors)]) }}>
              <Donut
                items={data.devices.map((d, i) => ({ label: DEVICE_NAMES[d.label] || d.label, value: d.visitors, color: SERIES[i % SERIES.length] }))}
                format={(n) => nf.format(n)}
                center={{ label: "Visitors", value: nf.format(data.devices.reduce((a, b) => a + b.visitors, 0)) }}
                size={160}
              />
            </ChartCard>
            <ListCard title={tr("Countries")} rows={data.countries} label={(c) => `${flag(c)} ${countryName(c)}`.trim()} empty={tr("Country is detected on the live website only")} color={SERIES[2]} />
            <ListCard title={tr("Website language")} rows={data.languages} label={(l) => LANG_NAMES[l] || l} color={SERIES[5]} />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <ListCard title={tr("Cities")} rows={data.cities} empty={tr("City is detected on the live website only")} color={SERIES[2]} />
            <ListCard title={tr("Browsers")} rows={data.browsers} color={SERIES[0]} />
            <ListCard title={tr("Operating systems")} rows={data.os} color={SERIES[1]} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <ChartCard title={tr("Conversions")} description={tr("Forms sent on the website")} table={{ head: ["Conversion", "Count"], rows: data.conversions.map((c) => [CONVERSION_NAMES[c.type] || c.type, nf.format(c.count)]) }}>
              <BarList items={data.conversions.map((c) => ({ label: CONVERSION_NAMES[c.type] || c.type, value: c.count }))} color={SERIES[2]} empty={tr("No conversion in this period")} format={(n) => nf.format(n)} />
            </ChartCard>
            <Card title={tr("Right now")} description={tr("Pages open in the last 5 minutes")}>
              {data.realtime.pages.length ? (
                <ul className="divide-y divide-fg/[0.06]">
                  {data.realtime.pages.map((r) => (
                    <li key={trNode(r.label)} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <a href={trNode(r.label)} target="_blank" rel="noreferrer" className="truncate text-fg/80 hover:text-brand">
                        {trNode(r.label)}
                      </a>
                      <span className="shrink-0 font-semibold tabular-nums">{r.visitors}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-8 text-center text-sm text-fg/40">{tr("Nobody on the website right now.")}</p>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
