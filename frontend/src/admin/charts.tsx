/**
 * Small dependency-free SVG charts for the admin (statistics, dashboard, analytics).
 * Conventions: thin marks (2px lines, bars <= 24px with 4px rounded ends), recessive hairline grid,
 * legend for >= 2 series, hover tooltips, and a table view for every chart (values never gated).
 * Colours come from the validated --color-series-N tokens (light & dark).
 */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { cn } from "../lib/utils";
import { Icon } from "./ui";
import { tr, trNode, uiLocale } from "./i18n";

export const SERIES = ["var(--color-series-1)", "var(--color-series-2)", "var(--color-series-3)", "var(--color-series-4)", "var(--color-series-5)", "var(--color-series-6)"];

export type Series = { name: string; values: number[]; color?: string };

/** 1 234 / 12,9 k / 4,2 M — compact numbers for axes. */
export function compact(n: number) {
  const a = Math.abs(n);
  if (a >= 1e6) return `${(n / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, "")} M`;
  if (a >= 1e4) return `${(n / 1e3).toFixed(a >= 1e5 ? 0 : 1).replace(/\.0$/, "")} k`;
  return new Intl.NumberFormat("fr-FR").format(Math.round(n));
}

/** Round axis maximum and ticks. */
function niceScale(max: number, count = 4) {
  if (max <= 0) return { max: 1, ticks: [0, 1] };
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(v);
  return { max: top, ticks };
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((e) => setW(Math.max(220, Math.floor(e[0].contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/* ------------------------------------------------------------ chart card + legend + table */

export function Legend({ items, shape = "rect" }: { items: { name: string; color: string; value?: string }[]; shape?: "rect" | "line" }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-fg/60">
      {items.map((it) => (
        <li key={it.name} className="flex items-center gap-1.5">
          {shape === "line" ? <span className="h-0.5 w-3.5 rounded-full" style={{ background: it.color }} /> : <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: it.color }} />}
          <span>{tr(it.name)}</span>
          {it.value && <span className="font-semibold text-fg/80">{it.value}</span>}
        </li>
      ))}
    </ul>
  );
}

export function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="max-h-[320px] overflow-auto rounded-xl border border-fg/[0.07]">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-raised">
          <tr>
            {head.map((h, i) => (
              <th key={h + i} className={cn("px-3 py-2 text-xs font-medium text-fg/50", i === 0 ? "text-start" : "text-end")}>
                {tr(h)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-fg/[0.05]">
              {r.map((c, j) => (
                <td key={j} className={cn("px-3 py-1.5", j === 0 ? "text-start text-fg/75" : "text-end tabular-nums")}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Card with title, optional legend, and a chart/table switch. */
export function ChartCard({ title, description, actions, legend, table, children, className }: { title: string; description?: string; actions?: ReactNode; legend?: ReactNode; table?: { head: string[]; rows: (string | number)[][] }; children: ReactNode; className?: string }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={cn("rounded-2xl border border-fg/[0.07] bg-surface p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-6", className)}>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">{title}</h2>
          {description && <p className="mt-0.5 text-[13px] text-fg/50">{description}</p>}
        </div>
        <div className="flex items-center gap-2">
          {actions}
          {table && (
            <button type="button" onClick={() => setAsTable((v) => !v)} className={cn("grid h-8 w-8 place-items-center rounded-lg transition-colors", asTable ? "bg-fg/[0.08] text-fg" : "text-fg/45 hover:bg-fg/5 hover:text-fg")} title={asTable ? tr("Voir le graphique") : tr("Voir le tableau")} aria-label={asTable ? tr("Voir le graphique") : tr("Voir le tableau")} aria-pressed={asTable}>
              <Icon name={asTable ? "chart" : "table"} className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>
      {legend && !asTable && <div className="mb-3">{legend}</div>}
      {asTable && table ? <DataTable head={table.head} rows={table.rows} /> : children}
    </section>
  );
}

/* ------------------------------------------------------------ tooltip */

function Tooltip({ x, y, width, title, rows }: { x: number; y: number; width: number; title: string; rows: { name: string; value: string; color: string; line?: boolean }[] }) {
  const left = Math.min(Math.max(x + 14, 0), width - 190);
  return (
    <div className="pointer-events-none absolute z-10 min-w-[160px] rounded-xl border border-fg/10 bg-surface px-3 py-2.5 text-xs shadow-xl" style={{ left: x + 200 > width ? x - 190 : left, top: Math.max(0, y - 10) }}>
      <p className="mb-1.5 font-medium text-fg/55">{title}</p>
      {rows.map((r) => (
        <p key={r.name} className="flex items-center gap-2 py-0.5">
          <span className={cn("shrink-0 rounded-full", r.line ? "h-0.5 w-3" : "h-2 w-2")} style={{ background: r.color }} />
          <span className="font-semibold tabular-nums text-fg">{r.value}</span>
          <span className="ms-auto ps-3 text-fg/50">{tr(r.name)}</span>
        </p>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------ line / area */

export function LineChart({ labels, series, format = compact, height = 260, area = true, tooltipLabels }: { labels: string[]; series: Series[]; format?: (n: number) => string; height?: number; area?: boolean; tooltipLabels?: string[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const gid = useId().replace(/:/g, "");
  const pad = { t: 10, r: 12, b: 26, l: 48 };
  const max = Math.max(0, ...series.flatMap((s) => s.values));
  const { max: top, ticks } = niceScale(max);
  const iw = width - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const n = Math.max(1, labels.length - 1);
  const x = (i: number) => pad.l + (labels.length === 1 ? iw / 2 : (i / n) * iw);
  const y = (v: number) => pad.t + ih - (v / top) * ih;
  const every = Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor(iw / 70))));

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const rect = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
    const px = e.clientX - rect.left - pad.l;
    setHover(Math.max(0, Math.min(labels.length - 1, Math.round((px / iw) * n))));
  };

  return (
    <div ref={ref} className="relative w-full min-w-0" style={{ height }}>
      <svg width={width} height={height} direction="ltr" role="img" aria-label={series.map((s) => tr(s.name)).join(", ")} className="absolute left-0 top-0 block overflow-visible">
        <defs>
          {series.map((s, si) => (
            <linearGradient key={si} id={`${gid}-g${si}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={s.color ?? SERIES[si]} stopOpacity="0.16" />
              <stop offset="100%" stopColor={s.color ?? SERIES[si]} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--color-axis)" : "var(--color-grid)"} strokeWidth="1" />
            <text x={pad.l - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-fg/45 text-[11px] tabular-nums">
              {compact(t)}
            </text>
          </g>
        ))}
        {labels.map((l, i) =>
          (i % every === 0 && labels.length - 1 - i >= every / 2) || i === labels.length - 1 ? (
            <text key={i} x={x(i)} y={height - 6} textAnchor={i === 0 ? "start" : i === labels.length - 1 ? "end" : "middle"} className="fill-fg/45 text-[11px]">
              {l}
            </text>
          ) : null,
        )}
        {series.map((s, si) => {
          const color = s.color ?? SERIES[si];
          const pts = s.values.map((v, i) => `${x(i)},${y(v)}`);
          return (
            <g key={s.name}>
              {area && pts.length > 1 && <path d={`M${x(0)},${y(0)} L${pts.join(" L")} L${x(s.values.length - 1)},${y(0)} Z`} fill={`url(#${gid}-g${si})`} />}
              <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              {hover !== null && s.values[hover] !== undefined && <circle cx={x(hover)} cy={y(s.values[hover])} r="4.5" fill={color} stroke="var(--color-surface)" strokeWidth="2" />}
            </g>
          );
        })}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="var(--color-axis)" strokeWidth="1" />}
        <rect x={pad.l} y={pad.t} width={iw} height={ih} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
      </svg>
      {hover !== null && (
        <Tooltip
          x={x(hover)}
          y={pad.t}
          width={width}
          title={tooltipLabels?.[hover] ?? labels[hover]}
          rows={series.map((s, si) => ({ name: s.name, value: format(s.values[hover] ?? 0), color: s.color ?? SERIES[si], line: true }))}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------ grouped columns */

export function ColumnChart({ labels, series, format = compact, height = 260 }: { labels: string[]; series: Series[]; format?: (n: number) => string; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<{ i: number; s: number } | null>(null);
  const pad = { t: 10, r: 8, b: 26, l: 48 };
  const max = Math.max(0, ...series.flatMap((s) => s.values));
  const { max: top, ticks } = niceScale(max);
  const iw = width - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const band = iw / Math.max(1, labels.length);
  const gap = 2;
  const barW = Math.max(3, Math.min(24, (band * 0.7 - gap * (series.length - 1)) / series.length));
  const groupW = barW * series.length + gap * (series.length - 1);
  const y = (v: number) => pad.t + ih - (v / top) * ih;
  const every = Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor(iw / 46))));

  const bar = (x0: number, v: number) => {
    const h = Math.max(0, (v / top) * ih);
    const r = Math.min(4, h, barW / 2);
    const yb = pad.t + ih;
    return `M${x0},${yb} V${yb - h + r} Q${x0},${yb - h} ${x0 + r},${yb - h} H${x0 + barW - r} Q${x0 + barW},${yb - h} ${x0 + barW},${yb - h + r} V${yb} Z`;
  };

  return (
    <div ref={ref} className="relative w-full min-w-0" style={{ height }}>
      <svg width={width} height={height} direction="ltr" className="absolute left-0 top-0 block overflow-visible" role="img" aria-label={series.map((s) => tr(s.name)).join(", ")}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--color-axis)" : "var(--color-grid)"} strokeWidth="1" />
            <text x={pad.l - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-fg/45 text-[11px] tabular-nums">
              {compact(t)}
            </text>
          </g>
        ))}
        {labels.map((l, i) => {
          const gx = pad.l + band * i + (band - groupW) / 2;
          return (
            <g key={i}>
              {series.map((s, si) => {
                const v = s.values[i] ?? 0;
                const active = hover?.i === i && hover.s === si;
                return (
                  <path
                    key={si}
                    d={bar(gx + si * (barW + gap), v)}
                    fill={s.color ?? SERIES[si]}
                    opacity={hover && !active ? 0.55 : 1}
                    onPointerEnter={() => setHover({ i, s: si })}
                    onPointerLeave={() => setHover(null)}
                    tabIndex={0}
                    onFocus={() => setHover({ i, s: si })}
                    onBlur={() => setHover(null)}
                    aria-label={`${l} — ${tr(s.name)}: ${format(v)}`}
                    className="cursor-default outline-none transition-opacity"
                  />
                );
              })}
              <rect x={pad.l + band * i} y={pad.t} width={band} height={ih} fill="transparent" onPointerEnter={() => setHover({ i, s: 0 })} onPointerLeave={() => setHover(null)} style={{ pointerEvents: hover ? "none" : "auto" }} />
              {(i % every === 0 || i === labels.length - 1) && (
                <text x={pad.l + band * i + band / 2} y={height - 6} textAnchor="middle" className="fill-fg/45 text-[11px]">
                  {l}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {hover && (
        <Tooltip
          x={pad.l + band * hover.i + band / 2}
          y={pad.t}
          width={width}
          title={labels[hover.i]}
          rows={series.map((s, si) => ({ name: s.name, value: format(s.values[hover.i] ?? 0), color: s.color ?? SERIES[si] }))}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------ ranked horizontal bars */

export function BarList({ items, format = compact, color = SERIES[0], empty = "Aucune donnée", max: maxItems = 8 }: { items: { label: string; value: number; sub?: string; href?: string }[]; format?: (n: number) => string; color?: string; empty?: string; max?: number }) {
  const list = items.slice(0, maxItems);
  const max = Math.max(1, ...list.map((i) => i.value));
  if (!list.length) return <p className="py-8 text-center text-sm text-fg/40">{tr(empty)}</p>;
  return (
    <ul className="space-y-3">
      {list.map((it) => (
        <li key={trNode(it.label)} className="group" title={`${trNode(it.label)}: ${format(it.value)}`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-fg/80">
              {trNode(it.label)}
              {it.sub && <span className="ms-2 text-xs text-fg/40">{trNode(it.sub)}</span>}
            </span>
            <span className="shrink-0 font-semibold tabular-nums">{format(it.value)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-fg/[0.06]">
            <div className="h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${Math.max(2, (it.value / max) * 100)}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------ donut */

export function Donut({ items, format = compact, center, size = 180 }: { items: { label: string; value: number; color: string }[]; format?: (n: number) => string; center?: { label: string; value: string }; size?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = items.reduce((a, b) => a + b.value, 0);
  const r = size / 2;
  const stroke = 22;
  const rr = r - stroke / 2;
  const C = 2 * Math.PI * rr;
  const gapLen = items.filter((i) => i.value > 0).length > 1 ? 2 : 0;
  let offset = 0;
  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" role="img" aria-label={items.map((i) => `${trNode(i.label)} ${format(i.value)}`).join(", ")}>
          <circle cx={r} cy={r} r={rr} fill="none" stroke="var(--color-grid)" strokeWidth={stroke} />
          {total > 0 &&
            items.map((it, i) => {
              const len = (it.value / total) * C;
              const seg = (
                <circle
                  key={trNode(it.label)}
                  cx={r}
                  cy={r}
                  r={rr}
                  fill="none"
                  stroke={it.color}
                  strokeWidth={hover === i ? stroke + 4 : stroke}
                  strokeDasharray={`${Math.max(0, len - gapLen)} ${C}`}
                  strokeDashoffset={-offset}
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={() => setHover(null)}
                  className="transition-[stroke-width]"
                />
              );
              offset += len;
              return it.value > 0 ? seg : null;
            })}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="text-lg font-bold tabular-nums">{hover !== null ? format(items[hover].value) : center?.value ?? format(total)}</p>
            <p className="text-[11px] text-fg/50">{hover !== null ? trNode(items[hover].label) : center?.label ?? tr("Total")}</p>
          </div>
        </div>
      </div>
      <ul className="min-w-[160px] flex-1 space-y-2 text-sm">
        {items.map((it, i) => (
          <li key={trNode(it.label)} className={cn("flex items-center gap-2.5 rounded-lg px-2 py-1", hover === i && "bg-fg/[0.04]")} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: it.color }} />
            <span className="flex-1 text-fg/70">{trNode(it.label)}</span>
            <span className="font-semibold tabular-nums">{format(it.value)}</span>
            <span className="w-10 text-end text-xs tabular-nums text-fg/45">{total ? Math.round((it.value / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------ sparkline + stat tile */

export function Sparkline({ values, color = SERIES[0], width = 96, height = 28 }: { values: number[]; color?: string; width?: number; height?: number }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * width},${height - 2 - ((v - min) / (max - min || 1)) * (height - 4)}`);
  return (
    <svg width={width} height={height} direction="ltr" aria-hidden="true" className="overflow-visible">
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** KPI tile: label, value, optional delta vs previous period and sparkline. */
export function StatTile({ label, value, sub, icon, delta, upIsGood = true, trend, tone = "default", to, onClick }: { label: string; value: string; sub?: ReactNode; icon?: string; delta?: number | null; upIsGood?: boolean; trend?: number[]; tone?: "default" | "brand" | "danger" | "success" | "warning"; to?: string; onClick?: () => void }) {
  const good = delta == null ? null : delta === 0 ? null : (delta > 0) === upIsGood;
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", tone === "brand" ? "bg-white/15 text-white" : tone === "danger" ? "bg-brand/10 text-brand" : tone === "success" ? "bg-emerald-500/10 text-emerald-700" : tone === "warning" ? "bg-amber-500/15 text-amber-700" : "bg-fg/[0.05] text-fg/60")}>
          {icon && <Icon name={icon} />}
        </span>
        {trend && <Sparkline values={trend} color={tone === "brand" ? "#ffffff" : undefined} />}
      </div>
      <p className="mt-4 truncate text-[20px] font-bold sm:text-[26px] leading-tight tabular-nums">{value}</p>
      <div className={cn("mt-1 flex flex-wrap items-center gap-x-2 text-sm", tone === "brand" ? "text-white/80" : "text-fg/50")}>
        <span>{tr(label)}</span>
        {delta != null && Number.isFinite(delta) && (
          <span className={cn("inline-flex items-center gap-0.5 text-xs font-semibold", tone === "brand" ? "text-white" : good === null ? "text-fg/45" : good ? "text-emerald-700" : "text-brand-600")}>
            <Icon name={delta >= 0 ? "trendUp" : "trendDown"} className="h-3.5 w-3.5" />
            {delta > 0 ? "+" : ""}
            {Math.round(delta)}%
          </span>
        )}
      </div>
      {sub && <div className={cn("mt-2 text-xs", tone === "brand" ? "text-white/70" : "text-fg/45")}>{trNode(sub)}</div>}
    </>
  );
  const cls = cn("block rounded-2xl border p-5 text-start transition-shadow", tone === "brand" ? "border-brand bg-brand text-white" : "border-fg/[0.07] bg-surface", (to || onClick) && "hover:shadow-lg");
  if (to)
    return (
      <Link to={to} className={cls}>
        {body}
      </Link>
    );
  if (onClick) return <button type="button" onClick={onClick} className={cn(cls, "w-full")}>{body}</button>;
  return <div className={cls}>{body}</div>;
}

/** Percentage change, or null when there is no previous value. */
export const pctChange = (now: number, prev: number) => (prev ? ((now - prev) / Math.abs(prev)) * 100 : null);

/** Memo helper for month labels: "janv.", "févr."… */
export function useMonthLabels(year: number) {
  return useMemo(() => Array.from({ length: 12 }, (_, m) => new Date(year, m, 1).toLocaleDateString(uiLocale(), { month: "short" })), [year]);
}
