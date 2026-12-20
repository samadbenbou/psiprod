import { memo, useId, useMemo, type ReactNode } from "react";
import { cn } from "../../lib/utils";
import { tr } from "../i18n";
import { QIcon } from "./icons";
import { renderQrSvg, type QrStyle } from "./render";
import { typeDef, type QrType } from "./types";

/** Numbers, codes and URLs inside Arabic text: isolated left-to-right run. */
export const ltr = (s: string | number) => (document.documentElement.dir === "rtl" ? `\u2066${s}\u2069` : String(s));

/** Styled code as inline SVG (the same markup as the exports). */
export const QrSvg = memo(function QrSvg({ text, style, className, title }: { text: string; style: QrStyle; className?: string; title?: string }) {
  const id = useId().replace(/[^a-z0-9]/gi, "");
  const out = useMemo(() => {
    try {
      return { svg: renderQrSvg(text, style, { idPrefix: `q${id}`, title }).svg, error: "" };
    } catch (e) {
      return { svg: "", error: e instanceof Error ? e.message : "error" };
    }
  }, [text, style, id, title]);
  if (out.error)
    return (
      <div className={cn("grid aspect-square place-items-center rounded-xl border border-dashed border-brand/30 bg-brand/[0.04] p-4 text-center text-xs text-brand-600", className)}>
        {out.error.includes("too long") ? tr("Contenu trop long pour un QR code : raccourcissez-le ou utilisez un QR code dynamique.") : tr("Aperçu indisponible")}
      </div>
    );
  return <div className={cn("[&>svg]:block [&>svg]:h-auto [&>svg]:w-full", className)} dangerouslySetInnerHTML={{ __html: out.svg }} />;
});

export function TypeBadge({ type, className }: { type: QrType | string; className?: string }) {
  const def = typeDef(type);
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full bg-fg/[0.06] px-2 py-0.5 text-[11px] font-semibold text-fg/70", className)}>
      <QIcon name={def.icon} className="h-3.5 w-3.5" />
      {tr(def.label)}
    </span>
  );
}

export function ModePill({ dynamic }: { dynamic: boolean }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", dynamic ? "bg-sky-500/10 text-sky-700 dark:text-sky-300" : "bg-fg/[0.06] text-fg/55")}
      title={dynamic ? tr("Lien court modifiable, scans comptés") : tr("Contenu encodé dans le code : ni modifiable ni suivi")}
    >
      {dynamic ? tr("Dynamique") : tr("Statique")}
    </span>
  );
}

/** Segmented control (radio group). */
export function Segmented<T extends string>({ value, onChange, options, label, size = "md" }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; title?: string }[]; label: string; size?: "sm" | "md" }) {
  return (
    <div role="radiogroup" aria-label={tr(label)} className="inline-flex max-w-full flex-wrap rounded-lg border border-fg/10 bg-surface p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title ? tr(o.title) : undefined}
          onClick={() => onChange(o.value)}
          className={cn("rounded-md font-medium transition-colors", size === "sm" ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-sm", value === o.value ? "bg-fg text-surface" : "text-fg/60 hover:text-fg")}
        >
          {typeof o.label === "string" ? tr(o.label) : o.label}
        </button>
      ))}
    </div>
  );
}

/** Colour picker + hex input. */
export function ColorField({ label, value, onChange, allowEmpty, emptyLabel }: { label: string; value: string; onChange: (v: string) => void; allowEmpty?: boolean; emptyLabel?: string }) {
  const id = useId();
  const valid = /^#[0-9a-f]{6}$/i.test(value);
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-fg/75">
        {tr(label)}
      </label>
      <div className="flex h-10 items-center gap-2 rounded-lg border border-fg/[0.12] bg-surface px-1.5 focus-within:border-brand">
        <input
          type="color"
          aria-label={tr(label)}
          value={valid ? value : "#000000"}
          onChange={(e) => onChange(e.target.value)}
          className={cn("h-7 w-8 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0", !valid && allowEmpty && "opacity-40")}
        />
        <input
          id={id}
          dir="ltr"
          value={value}
          placeholder={allowEmpty ? tr(emptyLabel || "Identique") : "#000000"}
          onChange={(e) => {
            const v = e.target.value.trim();
            onChange(v && !v.startsWith("#") ? `#${v}` : v);
          }}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v && !/^#[0-9a-f]{6}$/i.test(v) && !(allowEmpty && v === "")) onChange(/^#[0-9a-f]{3}$/i.test(v) ? `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}` : "#000000");
          }}
          className="h-8 min-w-0 flex-1 bg-transparent font-mono text-sm uppercase outline-none placeholder:normal-case placeholder:text-fg/35"
          maxLength={7}
        />
        {allowEmpty && value && (
          <button type="button" onClick={() => onChange("")} className="grid h-7 w-7 shrink-0 place-items-center rounded text-fg/40 hover:bg-fg/5 hover:text-fg" aria-label={tr("Réinitialiser")} title={tr("Réinitialiser")}>
            <QIcon name="x" className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

/** Slider with its value. */
export function RangeField({ label, value, onChange, min, max, step = 1, unit = "", hint, disabled }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; unit?: string; hint?: ReactNode; disabled?: boolean }) {
  const id = useId();
  return (
    <div className={cn("min-w-0", disabled && "opacity-50")}>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-[13px] font-medium text-fg/75">
          {tr(label)}
        </label>
        <span className="text-xs font-semibold tabular-nums text-fg/60" dir="ltr">
          {value}
          {unit}
        </span>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--color-brand)]" />
      {hint && <p className="mt-1 text-xs text-fg/45">{typeof hint === "string" ? tr(hint) : hint}</p>}
    </div>
  );
}

/** Choice tile with a small visual (shapes, frames, presets). */
export function Tile({ selected, onClick, label, children, className }: { selected: boolean; onClick: () => void; label: string; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      title={tr(label)}
      className={cn(
        "group flex flex-col items-center gap-1.5 rounded-xl border p-2 text-center transition-colors",
        selected ? "border-brand bg-brand/[0.05] ring-2 ring-brand/20" : "border-fg/10 bg-surface hover:border-fg/25",
        className,
      )}
    >
      {children}
      <span className={cn("w-full truncate text-[11px] font-medium", selected ? "text-fg" : "text-fg/60")}>{tr(label)}</span>
    </button>
  );
}

/** Two-letter flag emoji of an ISO country code. */
export const flag = (code: string) => (/^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0))) : "");

let regionNames: Intl.DisplayNames | null = null;
let regionLang = "";
export function countryName(code: string, locale: string) {
  try {
    if (!regionNames || regionLang !== locale) {
      regionNames = new Intl.DisplayNames([locale], { type: "region" });
      regionLang = locale;
    }
    return regionNames.of(code) || code;
  } catch {
    return code;
  }
}
