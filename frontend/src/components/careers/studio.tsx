import { Link } from "react-router";
import { useI18n } from "../../lib/i18n";
import { useSiteData } from "../../lib/site";
import type { Credential, Job, Tool } from "../../lib/types";
import { DEFAULT_CCM, DEFAULT_TOOLS, toolMonogram } from "./data";

export { DEFAULT_CCM, DEFAULT_TOOLS, toolMonogram };
export type StudioTool = Tool;
import { cn, formatDate } from "../../lib/utils";
import { ArrowUpRight } from "../Icons";

/* ------------------------------------------------------------------ team departments */

/** Values stored in team.department / jobs.department (labels: texts team.dept.<id>). */
export const DEPARTMENTS = ["direction", "design", "development", "film", "3d", "content", "sound", "marketing", "sales", "events", "production"] as const;

/** Disciplines shown on the Team page, and the departments each one groups. */
export const DISCIPLINES: { id: string; departments: string[]; icon: string }[] = [
  { id: "direction", departments: ["direction"], icon: "M12 3l2.4 5.6L20 11l-5.6 2.4L12 19l-2.4-5.6L4 11l5.6-2.4L12 3Z" },
  { id: "design", departments: ["design"], icon: "M4 20l4-1 11-11-3-3L5 16l-1 4ZM14 6l3 3" },
  { id: "development", departments: ["development"], icon: "M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14" },
  { id: "film", departments: ["film"], icon: "M3 7h13v10H3zM16 10.5l5-3v9l-5-3M3 7l2.5-3.5M8.5 7 11 3.5" },
  { id: "3d", departments: ["3d"], icon: "M12 2 3 7v10l9 5 9-5V7l-9-5ZM3 7l9 5 9-5M12 12v10" },
  { id: "content", departments: ["content", "marketing"], icon: "M5 4h14v16H5zM8 8h8M8 12h8M8 16h5" },
  { id: "sound", departments: ["sound"], icon: "M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" },
  { id: "events", departments: ["events", "production"], icon: "M4 20V9l8-5 8 5v11M9 20v-6h6v6M2 20h20" },
];

export function DisciplineIcon({ path, className = "" }: { path: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d={path} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ------------------------------------------------------------------ tools & credentials */

/** Tools and the CCM credential from the site settings, with the defaults above as fallback. */
export function useStudio() {
  const { settings } = useSiteData();
  const tools = (Array.isArray(settings.tools) ? (settings.tools as Tool[]) : DEFAULT_TOOLS).filter((x) => x && x.name);
  const ccm: Credential = { ...DEFAULT_CCM, ...(settings.credentials?.ccm || {}) };
  return { tools, ccm };
}

export function ToolTile({ tool, size = "md" }: { tool: StudioTool; size?: "sm" | "md" }) {
  return (
    <div className={cn("group flex items-center gap-4", size === "sm" && "gap-3")}>
      <span
        className={cn(
          "grid shrink-0 place-items-center overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] font-semibold tracking-tight text-white transition-colors duration-500 group-hover:border-brand/60",
          size === "md" ? "h-14 w-14 text-lg" : "h-10 w-10 rounded-xl text-sm",
        )}
        dir="ltr"
      >
        {tool.logo ? <img src={tool.logo} alt="" className="h-3/5 w-3/5 object-contain" loading="lazy" /> : toolMonogram(tool)}
      </span>
      <span className="min-w-0">
        <span className={cn("block truncate font-medium text-white", size === "md" ? "text-lg" : "text-[15px]")} dir="ltr">
          {tool.name}
        </span>
        {tool.category && size === "md" && <span className="block text-sm text-white/45">{tool.category}</span>}
      </span>
    </div>
  );
}

/** Official filming authorization (CCM, Rabat). Shows the number / year / document only when they are filled in. */
export function CcmCard({ compact = false, className = "" }: { compact?: boolean; className?: string }) {
  const { t, tf } = useI18n();
  const { ccm } = useStudio();
  if (ccm.enabled === false) return null;
  const title = tf(ccm, "title") || t("team.ccm.title");
  const text = tf(ccm, "text") || t("team.ccm.text");
  const details = [
    { label: t("team.ccm.authority"), value: ccm.authority },
    { label: t("team.ccm.city"), value: ccm.city },
    { label: t("team.ccm.number"), value: ccm.number },
    { label: t("team.ccm.year"), value: ccm.year },
  ].filter((d) => d.value);
  return (
    <div className={cn("relative overflow-hidden rounded-[28px] border border-white/10 bg-ink-2", compact ? "p-6 sm:p-8" : "p-8 sm:p-12", className)}>
      <div className="pointer-events-none absolute -end-24 -top-24 h-72 w-72 rounded-full bg-brand/20 blur-[100px]" />
      <div className={cn("relative grid gap-8", !compact && "lg:grid-cols-[auto_1fr] lg:gap-12")}>
        <CcmSeal className={compact ? "h-16 w-16" : "h-24 w-24 sm:h-28 sm:w-28"} />
        <div>
          <p className="eyebrow">{t("team.ccm.label")}</p>
          <h3 className={cn("mt-3 font-semibold tracking-tight", compact ? "text-2xl" : "text-3xl sm:text-4xl")}>{title}</h3>
          <p className={cn("mt-4 max-w-2xl leading-relaxed text-white/65", compact ? "text-base" : "text-lg")}>{text}</p>
          {details.length > 0 && (
            <dl className={cn("mt-8 grid gap-x-10 gap-y-5", compact ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-4")}>
              {details.map((d) => (
                <div key={d.label} className="border-t border-white/10 pt-4">
                  <dt className="text-xs uppercase tracking-[0.18em] text-white/40">{d.label}</dt>
                  <dd className="mt-1.5 font-medium text-white" dir="auto">
                    {d.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {ccm.document && (
            <a href={ccm.document} target="_blank" rel="noreferrer" className="group mt-8 inline-flex items-center gap-2 font-semibold text-white">
              <span className="link-underline">{t("team.ccm.document")}</span>
              <ArrowUpRight className="h-4 w-4 text-brand transition-transform group-hover:rotate-45" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

/** Generic seal (camera + check), not the authority's logo. */
export function CcmSeal({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" className={cn("shrink-0 text-brand", className)} aria-hidden="true">
      <circle cx="48" cy="48" r="46" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="48" cy="48" r="38" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" strokeDasharray="3 4" />
      <path d="M28 38h28v22H28zM56 44l12-7v24l-12-7" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx="62" cy="62" r="11" fill="currentColor" />
      <path d="m57 62 3.5 3.5L67 59" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Small pill: "Filming authorized by the CCM". */
export function CcmBadge({ className = "" }: { className?: string }) {
  const { t } = useI18n();
  const { ccm } = useStudio();
  if (ccm.enabled === false) return null;
  return (
    <span className={cn("inline-flex items-center gap-3 rounded-full border border-white/12 bg-white/[0.04] py-2 pe-5 ps-2 text-sm text-white/80", className)}>
      <CcmSeal className="h-8 w-8" />
      {t("team.ccm.badge")}
    </span>
  );
}

/* ------------------------------------------------------------------ jobs */

export function useJobLabels() {
  const { t, lang } = useI18n();
  const label = (prefix: string, v: string) => (v ? t(`${prefix}.${v}`) || v : "");
  return {
    dept: (v: string) => label("team.dept", v),
    contract: (v: string) => label("careers.contract", v),
    location: (v: string) => label("careers.location", v),
    date: (v: string | null | undefined) => formatDate(v, lang),
  };
}

/** Days left before the deadline (null without a deadline). */
export function daysLeft(job: Pick<Job, "deadline">) {
  if (!job.deadline) return null;
  const end = new Date(`${job.deadline.slice(0, 10)}T23:59:59`).getTime();
  return Math.ceil((end - Date.now()) / 86_400_000);
}

/** Row in the openings list. */
export function JobRow({ job, index }: { job: Job; index: number }) {
  const { t, tf, path } = useI18n();
  const L = useJobLabels();
  const left = daysLeft(job);
  const meta = [job.city, L.contract(job.contract), L.location(job.location_type)].filter(Boolean);
  return (
    <Link to={path(`/careers/${job.slug}`)} className="group relative grid gap-4 border-t border-white/10 py-8 transition-colors last:border-b sm:grid-cols-[4rem_1fr_auto] sm:items-center sm:gap-8 sm:py-10" data-cursor={t("careers.job.view")}>
      <span className="hidden text-sm font-semibold tabular-nums text-white/35 sm:block" dir="ltr">
        {String(index + 1).padStart(2, "0")}
      </span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          {job.department && <span className="rounded-full bg-white/[0.06] px-3 py-1 text-xs font-medium text-white/70">{L.dept(job.department)}</span>}
          {job.featured && <span className="rounded-full bg-brand px-3 py-1 text-xs font-semibold text-white">{t("careers.featured")}</span>}
          {left !== null && left <= 7 && left >= 0 && <span className="rounded-full border border-brand/50 px-3 py-1 text-xs font-medium text-brand-300">{t("careers.closing_soon")}</span>}
        </div>
        <h3 className="mt-3 text-2xl font-semibold leading-tight tracking-tight transition-colors duration-300 group-hover:text-brand sm:text-[2rem]">{tf(job, "title")}</h3>
        {tf(job, "summary") && <p className="mt-2 max-w-3xl text-white/55">{tf(job, "summary")}</p>}
        <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-white/60">
          {meta.map((m) => (
            <span key={m} className="inline-flex items-center gap-2">
              <span className="h-1 w-1 rounded-full bg-brand" />
              {m}
            </span>
          ))}
          {job.deadline && (
            <span className="inline-flex items-center gap-2">
              <span className="h-1 w-1 rounded-full bg-brand" />
              {t("careers.deadline")} {L.date(job.deadline)}
            </span>
          )}
        </p>
      </div>
      <span className="grid h-14 w-14 place-items-center justify-self-start rounded-full border border-white/15 transition-all duration-500 group-hover:border-brand group-hover:bg-brand sm:justify-self-end">
        <ArrowUpRight className="h-5 w-5 transition-transform duration-500 group-hover:rotate-45" />
      </span>
    </Link>
  );
}
