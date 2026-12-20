import { memo, useMemo, useState } from "react";
import { cn } from "../../lib/utils";
import { tr, uiLocale } from "../i18n";
import { MediaPicker, MediaThumb } from "../media";
import { Button, Field, Input, Toggle } from "../ui";
import { ColorField, QrSvg, RangeField, Segmented, Tile, ltr } from "./components";
import { cmToPx, minPrintCm, pxToCm } from "./export";
import { QIcon } from "./icons";
import { PRESETS, PSIPROD_LOGO, applyPreset } from "./presets";
import { DEFAULT_STYLE, colorWarnings, maxLogoSize, type DotStyle, type EyeBallStyle, type EyeFrameStyle, type FrameStyle, type QrStyle, type RenderResult } from "./render";
import type { QrEcc } from "../qr";

const SAMPLE = "PSIPROD";

/** Small sample code drawn with a variant of the style (shape tiles). */
const Sample = memo(function Sample({ style, className }: { style: QrStyle; className?: string }) {
  return <QrSvg text={SAMPLE} style={style} className={cn("w-full", className)} />;
});

const TILE_BASE: QrStyle = { ...DEFAULT_STYLE, ecc: "L", margin: 1, logo: "", frame: "none", gradient: "none", transparent: true, eyeFrameColor: "", eyeBallColor: "" };

const DOTS: { id: DotStyle; label: string }[] = [
  { id: "square", label: "Carrés" },
  { id: "rounded", label: "Arrondis" },
  { id: "dots", label: "Points" },
  { id: "classy", label: "Classe" },
  { id: "fluid", label: "Fluide" },
  { id: "diamond", label: "Losanges" },
  { id: "vbars", label: "Barres verticales" },
  { id: "hbars", label: "Barres horizontales" },
];
const FRAMES: { id: EyeFrameStyle; label: string }[] = [
  { id: "square", label: "Carré" },
  { id: "rounded", label: "Arrondi" },
  { id: "circle", label: "Cercle" },
  { id: "leaf", label: "Feuille" },
];
const BALLS: { id: EyeBallStyle; label: string }[] = [
  { id: "square", label: "Carré" },
  { id: "rounded", label: "Arrondi" },
  { id: "circle", label: "Cercle" },
  { id: "leaf", label: "Feuille" },
  { id: "diamond", label: "Losange" },
];
const CAPTION_FRAMES: { id: FrameStyle; label: string }[] = [
  { id: "none", label: "Aucun" },
  { id: "box", label: "Encadré" },
  { id: "bottom", label: "Étiquette en bas" },
  { id: "top", label: "Étiquette en haut" },
  { id: "pill", label: "Pastille" },
  { id: "bubble", label: "Bulle" },
];
export const ECC_OPTIONS: { value: QrEcc; label: string; title: string }[] = [
  { value: "L", label: "Faible (L) 7%", title: "Code le moins dense : pour un affichage propre, sans logo" },
  { value: "M", label: "Moyenne (M) 15%", title: "Bon équilibre pour la plupart des usages" },
  { value: "Q", label: "Élevée (Q) 25%", title: "Résiste aux salissures et aux petits logos" },
  { value: "H", label: "Maximale (H) 30%", title: "Indispensable avec un logo au centre ou en extérieur" },
];
export const SIZE_PRESETS = [
  { px: 256, label: "Petit" },
  { px: 512, label: "Moyen" },
  { px: 1024, label: "Grand" },
  { px: 2048, label: "Impression" },
];
const CAPTIONS = ["Scannez-moi", "Scan me", "امسحني", "Billetterie", "Programme", "Menu"];

type Tab = "templates" | "dots" | "eyes" | "colors" | "logo" | "frame" | "size";
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "templates", label: "Modèles", icon: "sparkles" },
  { id: "dots", label: "Formes", icon: "dots" },
  { id: "eyes", label: "Yeux", icon: "eye" },
  { id: "colors", label: "Couleurs", icon: "palette" },
  { id: "logo", label: "Logo", icon: "logo" },
  { id: "frame", label: "Cadre", icon: "frame" },
  { id: "size", label: "Taille", icon: "ruler" },
];

export function DesignPanel({ style, onChange, result }: { style: QrStyle; onChange: (s: QrStyle) => void; result: RenderResult | null }) {
  const [tab, setTab] = useState<Tab>("templates");
  const set = (patch: Partial<QrStyle>) => onChange({ ...style, ...patch });
  return (
    <div>
      <div role="tablist" aria-label={tr("Design")} className="mb-5 flex flex-wrap gap-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`qr-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`qr-panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={cn("inline-flex h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors", tab === t.id ? "bg-fg text-surface" : "text-fg/60 hover:bg-fg/5 hover:text-fg")}
          >
            <QIcon name={t.icon} className="h-4 w-4" />
            {tr(t.label)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`qr-panel-${tab}`} aria-labelledby={`qr-tab-${tab}`}>
        {tab === "templates" && <Templates style={style} onChange={onChange} />}
        {tab === "dots" && <DotsTab style={style} set={set} />}
        {tab === "eyes" && <EyesTab style={style} set={set} />}
        {tab === "colors" && <ColorsTab style={style} set={set} />}
        {tab === "logo" && <LogoTab style={style} set={set} result={result} />}
        {tab === "frame" && <FrameTab style={style} set={set} />}
        {tab === "size" && <SizeTab style={style} set={set} result={result} />}
      </div>
    </div>
  );
}

function Templates({ style, onChange }: { style: QrStyle; onChange: (s: QrStyle) => void }) {
  const previews = useMemo(() => PRESETS.map((p) => ({ p, s: { ...applyPreset({ ...DEFAULT_STYLE, logo: "" }, p), margin: 2, frameText: tr(p.style.frameText || "Scannez-moi") } })), []);
  return (
    <div>
      <p className="mb-3 text-sm text-fg/55">{tr("Un point de départ : chaque modèle reste modifiable dans les autres onglets. Votre logo et votre taille d'export sont conservés.")}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {previews.map(({ p, s }) => (
          <Tile key={p.id} label={p.label} selected={false} onClick={() => onChange(applyPreset(style, p))}>
            <div className="grid aspect-square w-full place-items-center rounded-lg bg-[repeating-conic-gradient(#f1f1f1_0_25%,#fff_0_50%)] bg-[length:14px_14px] p-2">
              <QrSvg text={SAMPLE} style={s} className="w-full max-w-[120px]" />
            </div>
          </Tile>
        ))}
      </div>
    </div>
  );
}

function DotsTab({ style, set }: { style: QrStyle; set: (p: Partial<QrStyle>) => void }) {
  const base = { ...TILE_BASE, fg: "#1c1d20", eyeFrame: style.eyeFrame, eyeBall: style.eyeBall, eyeRadius: style.eyeRadius, dotRadius: style.dotRadius, dotScale: style.dotScale };
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
        {DOTS.map((d) => (
          <Tile key={d.id} label={d.label} selected={style.dots === d.id} onClick={() => set({ dots: d.id })}>
            <Sample style={{ ...base, dots: d.id }} />
          </Tile>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        {style.dots === "rounded" && <RangeField label="Arrondi des modules" value={style.dotRadius} min={0} max={50} unit=" %" onChange={(v) => set({ dotRadius: v })} hint="0 % = carré, 50 % = rond" />}
        {(style.dots === "dots" || style.dots === "diamond" || style.dots === "vbars" || style.dots === "hbars") && (
          <RangeField label="Taille des modules" value={style.dotScale} min={60} max={100} unit=" %" onChange={(v) => set({ dotScale: v })} hint="Plus petit = plus aéré, mais moins lisible de loin" />
        )}
      </div>
    </div>
  );
}

function EyesTab({ style, set }: { style: QrStyle; set: (p: Partial<QrStyle>) => void }) {
  const base = { ...TILE_BASE, fg: "#1c1d20", dots: style.dots, dotRadius: style.dotRadius, dotScale: style.dotScale, eyeRadius: style.eyeRadius };
  return (
    <div className="space-y-5">
      <div>
        <h3 className="mb-2 text-[13px] font-medium text-fg/75">{tr("Contour des yeux")}</h3>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {FRAMES.map((f) => (
            <Tile key={f.id} label={f.label} selected={style.eyeFrame === f.id} onClick={() => set({ eyeFrame: f.id })}>
              <EyeSample style={{ ...base, eyeFrame: f.id, eyeBall: style.eyeBall }} />
            </Tile>
          ))}
        </div>
      </div>
      {style.eyeFrame === "rounded" && <RangeField label="Arrondi des yeux" value={style.eyeRadius} min={0} max={50} unit=" %" onChange={(v) => set({ eyeRadius: v })} />}
      <div>
        <h3 className="mb-2 text-[13px] font-medium text-fg/75">{tr("Centre des yeux")}</h3>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {BALLS.map((b) => (
            <Tile key={b.id} label={b.label} selected={style.eyeBall === b.id} onClick={() => set({ eyeBall: b.id })}>
              <EyeSample style={{ ...base, eyeFrame: style.eyeFrame, eyeBall: b.id }} />
            </Tile>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <ColorField label="Couleur du contour" value={style.eyeFrameColor} onChange={(v) => set({ eyeFrameColor: v })} allowEmpty emptyLabel="Identique au motif" />
        <ColorField label="Couleur du centre" value={style.eyeBallColor} onChange={(v) => set({ eyeBallColor: v })} allowEmpty emptyLabel="Identique au motif" />
      </div>
    </div>
  );
}

/** Top-left eye of the sample, zoomed. */
const EyeSample = memo(function EyeSample({ style }: { style: QrStyle }) {
  return (
    <div className="aspect-square w-full overflow-hidden">
      <div className="w-[300%]">
        <QrSvg text={SAMPLE} style={style} />
      </div>
    </div>
  );
});

function ColorsTab({ style, set }: { style: QrStyle; set: (p: Partial<QrStyle>) => void }) {
  const warnings = colorWarnings(style);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <ColorField label={style.gradient === "none" ? "Couleur du code" : "Couleur 1 du dégradé"} value={style.fg} onChange={(v) => set({ fg: v })} />
        <div className="space-y-2">
          <ColorField label="Fond" value={style.bg} onChange={(v) => set({ bg: v })} />
          <Toggle checked={style.transparent} onChange={(v) => set({ transparent: v })} label="Fond transparent (PNG / SVG)" />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="ghost" onClick={() => set({ fg: style.bg, bg: style.fg })}>
          <QIcon name="swap" className="h-4 w-4" /> {tr("Inverser les couleurs")}
        </Button>
        {[
          ["#0b0b0c", "#ffffff"],
          ["#ed2123", "#ffffff"],
          ["#233c84", "#ffffff"],
          ["#1c1d20", "#f4f3ef"],
          ["#4a2c6b", "#fdf6ec"],
          ["#0f5132", "#eef7f1"],
        ].map(([fg, bg]) => (
          <button
            key={fg + bg}
            type="button"
            onClick={() => set({ fg, bg, gradient: "none" })}
            className="grid h-8 w-8 place-items-center rounded-lg border border-fg/10"
            style={{ background: bg }}
            title={`${fg} / ${bg}`}
            aria-label={tr("Couleurs {fg} sur {bg}", { fg, bg })}
          >
            <span className="h-4 w-4 rounded-[4px]" style={{ background: fg }} />
          </button>
        ))}
      </div>
      <Field label="Dégradé">
        <Segmented
          label="Dégradé"
          value={style.gradient}
          onChange={(v) => set({ gradient: v })}
          options={[
            { value: "none", label: "Aucun" },
            { value: "linear", label: "Linéaire" },
            { value: "radial", label: "Radial" },
          ]}
        />
      </Field>
      {style.gradient !== "none" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ColorField label="Couleur 2 du dégradé" value={style.fg2} onChange={(v) => set({ fg2: v })} />
          {style.gradient === "linear" && <RangeField label="Angle" value={style.angle} min={0} max={360} step={5} unit="°" onChange={(v) => set({ angle: v })} />}
        </div>
      )}
      {warnings.map((w) => (
        <p key={w.code} className={cn("flex items-start gap-2 rounded-xl px-3 py-2 text-sm", w.level === "error" ? "bg-brand/[0.07] text-brand-600" : "bg-amber-500/10 text-amber-800 dark:text-amber-300")}>
          <QIcon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
          {w.code === "contrast"
            ? tr("Contraste insuffisant entre le code et le fond.")
            : w.code === "low"
              ? tr("Contraste faible : préférez un code foncé sur un fond clair.")
              : tr("Code clair sur fond foncé (inversé) : certains lecteurs ne le reconnaissent pas.")}
        </p>
      ))}
    </div>
  );
}

function LogoTab({ style, set, result }: { style: QrStyle; set: (p: Partial<QrStyle>) => void; result: RenderResult | null }) {
  const [picker, setPicker] = useState(false);
  const limit = useMemo(() => (result && style.logo ? maxLogoSize(result.code, style.logoMargin) : 30), [result, style.logo, style.logoMargin]);
  const pick = (logo: string) => {
    if (!logo) return set({ logo: "" });
    // A centre logo hides modules: maximum error correction.
    set({ logo, ecc: "H", logoSize: Math.min(style.logoSize, 24) });
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" onClick={() => setPicker(true)} className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-xl border border-dashed border-fg/20 bg-[repeating-conic-gradient(#f1f1f1_0_25%,#fff_0_50%)] bg-[length:14px_14px] hover:border-brand" aria-label={tr("Choisir un logo")}>
          {style.logo ? <MediaThumb path={style.logo} className="h-full w-full object-contain p-2" /> : <QIcon name="plus" className="h-6 w-6 text-fg/40" />}
        </button>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon="media" onClick={() => setPicker(true)}>
              {style.logo ? tr("Remplacer") : tr("Choisir dans la médiathèque")}
            </Button>
            <Button size="sm" variant={style.logo === PSIPROD_LOGO ? "dark" : "secondary"} onClick={() => pick(PSIPROD_LOGO)}>
              <img src={PSIPROD_LOGO} alt="" className="h-4 w-4" /> {tr("Logo PSIPROD")}
            </Button>
            {style.logo && (
              <Button size="sm" variant="ghost" icon="x" onClick={() => pick("")}>
                {tr("Retirer")}
              </Button>
            )}
          </div>
          <p className="text-xs text-fg/45">{tr("PNG ou SVG carré, de préférence sur fond transparent. La correction passe automatiquement en Maximale (H).")}</p>
        </div>
      </div>
      {style.logo && (
        <>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <RangeField
              label="Taille du logo"
              value={Math.min(style.logoSize, Math.max(8, limit))}
              min={8}
              max={Math.max(8, limit)}
              unit=" %"
              onChange={(v) => set({ logoSize: v })}
              hint={tr("Maximum lisible avec ce contenu et cette correction : {n}", { n: `${limit}\u00a0%` })}
              disabled={limit < 8}
            />
            <RangeField label="Espace autour du logo" value={style.logoMargin} min={0} max={3} unit="" onChange={(v) => set({ logoMargin: v })} hint="En modules effacés autour du logo" />
          </div>
          <Toggle checked={style.logoPlate} onChange={(v) => set({ logoPlate: v })} label="Fond derrière le logo" hint="Une pastille de la couleur du fond, pour les logos transparents" />
          {style.ecc !== "H" && (
            <p className="flex items-start gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
              <QIcon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1">{tr("Avec un logo, utilisez la correction Maximale (H).")}</span>
              <button type="button" className="font-semibold underline" onClick={() => set({ ecc: "H" })}>
                {tr("Passer en H")}
              </button>
            </p>
          )}
          {limit < 8 && <p className="rounded-xl bg-brand/[0.07] px-3 py-2 text-sm text-brand-600">{tr("Ce contenu est trop dense pour accueillir un logo : raccourcissez-le, passez en correction H ou retirez le logo.")}</p>}
        </>
      )}
      <MediaPicker open={picker} onClose={() => setPicker(false)} kind="image" initial={style.logo && style.logo !== PSIPROD_LOGO ? [style.logo] : []} onPick={(p) => pick(p[0] || "")} />
    </div>
  );
}

function FrameTab({ style, set }: { style: QrStyle; set: (p: Partial<QrStyle>) => void }) {
  const base = { ...TILE_BASE, margin: 2, fg: "#1c1d20", frameColor: "#1c1d20", frameTextColor: "#ffffff", frameText: style.frameText || tr("Scannez-moi"), transparent: false };
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {CAPTION_FRAMES.map((f) => (
          <Tile key={f.id} label={f.label} selected={style.frame === f.id} onClick={() => set({ frame: f.id })}>
            <div className="grid aspect-[4/5] w-full place-items-center">
              {f.id === "none" ? <QIcon name="x" className="h-6 w-6 text-fg/30" /> : <Sample style={{ ...base, frame: f.id }} className="max-w-[72px]" />}
            </div>
          </Tile>
        ))}
      </div>
      {style.frame !== "none" && (
        <>
          <Field label="Texte du cadre" htmlFor="qr-frame-text" hint="Court et lisible : 2 à 3 mots.">
            <Input id="qr-frame-text" value={style.frameText} maxLength={40} onChange={(e) => set({ frameText: e.target.value })} dir="auto" />
          </Field>
          <div className="flex flex-wrap gap-1.5">
            {CAPTIONS.map((c) => (
              <button key={c} type="button" onClick={() => set({ frameText: c === "Scannez-moi" || c === "Scan me" || c === "امسحني" ? c : tr(c) })} className={cn("rounded-full border px-2.5 py-1 text-xs", style.frameText === c ? "border-brand bg-brand/[0.06]" : "border-fg/10 hover:border-fg/25")} dir="auto">
                {c === "Scannez-moi" || c === "Scan me" || c === "امسحني" ? c : tr(c)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <ColorField label="Couleur du cadre" value={style.frameColor} onChange={(v) => set({ frameColor: v })} />
            <ColorField label="Couleur du texte" value={style.frameTextColor} onChange={(v) => set({ frameTextColor: v })} />
          </div>
        </>
      )}
    </div>
  );
}

function SizeTab({ style, set, result }: { style: QrStyle; set: (p: Partial<QrStyle>) => void; result: RenderResult | null }) {
  const custom = !SIZE_PRESETS.some((p) => p.px === style.size);
  const modules = result ? result.code.size + style.margin * 2 : 0;
  const minCm = modules ? minPrintCm(modules) : 2;
  return (
    <div className="space-y-6">
      <Field label="Niveau de correction d'erreur" hint="Part du code qui peut être abîmée ou cachée (logo) tout en restant lisible. Plus elle est élevée, plus le code est dense.">
        <Segmented label="Niveau de correction d'erreur" value={style.ecc} onChange={(v) => set({ ecc: v })} options={ECC_OPTIONS} size="sm" />
      </Field>
      {result && (
        <p className="text-sm text-fg/55">
          {tr("Version {v} · {n} × {n} modules", { v: ltr(result.code.version), n: ltr(result.code.size) })}
        </p>
      )}
      <RangeField label="Marge (zone de silence)" value={style.margin} min={0} max={10} unit="" onChange={(v) => set({ margin: v })} hint="En modules. 4 est la norme ; 2 au minimum." />
      <div>
        <h3 className="mb-2 text-[13px] font-medium text-fg/75">{tr("Taille d'export (PNG)")}</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {SIZE_PRESETS.map((p) => (
            <button
              key={p.px}
              type="button"
              aria-pressed={style.size === p.px}
              onClick={() => set({ size: p.px })}
              className={cn("rounded-xl border px-3 py-2 text-start", style.size === p.px ? "border-brand bg-brand/[0.05] ring-2 ring-brand/20" : "border-fg/10 hover:border-fg/25")}
            >
              <span className="block text-sm font-semibold">{tr(p.label)}</span>
              <span className="block text-xs tabular-nums text-fg/50" dir="ltr">
                {p.px} px
              </span>
            </button>
          ))}
          <label className={cn("rounded-xl border px-3 py-2", custom ? "border-brand bg-brand/[0.05] ring-2 ring-brand/20" : "border-fg/10")}>
            <span className="block text-sm font-semibold">{tr("Personnalisée")}</span>
            <span className="flex items-center gap-1 text-xs text-fg/50" dir="ltr">
              <input
                type="number"
                min={128}
                max={4096}
                step={1}
                value={style.size}
                onChange={(e) => set({ size: Math.max(64, Math.min(4096, Math.round(Number(e.target.value) || 0))) })}
                onBlur={(e) => set({ size: Math.max(128, Math.min(4096, Math.round(Number(e.target.value) || 1024))) })}
                className="w-16 bg-transparent font-semibold text-fg outline-none"
                aria-label={tr("Largeur en pixels")}
              />
              px
            </span>
          </label>
        </div>
      </div>
      <div className="rounded-xl border border-fg/[0.08] bg-fg/[0.015] p-4 text-sm">
        <p className="mb-2 flex items-center gap-2 font-semibold">
          <QIcon name="ruler" className="h-4 w-4 text-fg/50" /> {tr("Aide à l'impression")}
        </p>
        <ul className="space-y-1 text-fg/65">
          <li>{tr("{px} px imprimés à 300 dpi = {cm} cm de large.", { px: ltr(style.size), cm: ltr(pxToCm(style.size).toLocaleString(uiLocale())) })}</li>
          <li>{tr("Taille minimale conseillée : {cm} cm (au moins 2 cm, et 1/10 de la distance de lecture).", { cm: ltr(minCm.toLocaleString(uiLocale())) })}</li>
          <li>{tr("Pour une affiche lue à 2 m : au moins 20 cm. Pour un grand format, exportez en SVG ou PDF (vectoriel ou haute définition).")}</li>
          {pxToCm(style.size) < minCm && <li className="font-medium text-amber-700 dark:text-amber-300">{tr("Pour imprimer {cm} cm à 300 dpi, exportez au moins en {px} px.", { cm: ltr(minCm.toLocaleString(uiLocale())), px: ltr(cmToPx(minCm)) })}</li>}
        </ul>
      </div>
    </div>
  );
}
