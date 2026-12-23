/**
 * "IA" button shown next to text fields across the admin: writes, rewrites, shortens, expands,
 * corrects or translates the field (POST /api/admin/ai), then shows the result for review before
 * it replaces anything. In SEO mode it proposes meta title + description + keywords.
 *
 * Website texts use the free AI of Vercel (no key); client messages (`personal`) need ANTHROPIC_API_KEY.
 * Without the key the button explains how to turn it on.
 */
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import { PART_CHARS, askAi, correctText, runInParts, type AiAnswer, type AiSeo } from "./ai-correct";
import type { Lang } from "../lib/types";
import { cn } from "../lib/utils";
import { useAdmin } from "./context";
import { useStoredState } from "./theme";
import { ADMIN_LANGS, Icon, Spinner, errorMessage } from "./ui";
import { tr, trNode } from "./i18n";

type Action = "generate" | "improve" | "shorten" | "expand" | "fix" | "translate" | "seo" | "custom";

type Status = { enabled: boolean; messages: boolean };
let status: Promise<Status> | null = null;
function aiStatus() {
  status ??= api<Status>("admin/ai").catch(() => ({ enabled: false, messages: false }));
  return status;
}

/** Is the AI available for website texts, or for client messages (`personal`)? null while loading. */
export function useAiEnabled(personal = false) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    void aiStatus().then((s) => alive && setEnabled(!!(personal ? s.messages : s.enabled)));
    return () => {
      alive = false;
    };
  }, [personal]);
  return enabled;
}

const TONES = [
  { value: "professional", label: "Professionnel" },
  { value: "warm", label: "Chaleureux" },
  { value: "bold", label: "Percutant" },
  { value: "formal", label: "Formel" },
  { value: "simple", label: "Simple" },
];

const LANG_LABEL: Record<Lang, string> = { en: "Anglais", fr: "Français", ar: "Arabe" };

type Props = {
  /** Field key as stored, e.g. "summary_fr" or "seo". */
  field: string;
  label: string;
  lang: Lang;
  value: string;
  /** Resource key (projects, posts, team…) so the writer knows the content type. */
  resource?: string;
  /** Other values of the item, read when the button is used. */
  context?: () => Record<string, unknown>;
  onApply?: (text: string) => void;
  /** Receives the other languages after "Traduire"; omit to hide the action. */
  onTranslate?: (t: Partial<Record<Lang, string>>) => void;
  onSeo?: (s: AiSeo) => void;
  multiline?: boolean;
  mode?: "text" | "seo";
  /** Icon-only button, for dense screens (website texts). */
  compact?: boolean;
  /** Open the panel above the button (composers at the bottom of the screen). */
  up?: boolean;
  /** Panel aligned on the button's start edge instead of its end edge. */
  alignStart?: boolean;
  /** The text is a client message (live chat, e-mail): never sent to the free AI service. */
  personal?: boolean;
  /** Button text instead of "IA". */
  buttonLabel?: string;
  className?: string;
};

type Result = { kind: "text"; text: string } | { kind: "translations"; t: Partial<Record<Lang, string>> } | { kind: "seo"; seo: AiSeo };

export function AiAssist({ field, label, lang, value, resource, context, onApply, onTranslate, onSeo, multiline, mode = "text", compact, up, alignStart, personal, buttonLabel, className }: Props) {
  const { has, can } = useAdmin();
  const enabled = useAiEnabled(personal);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<Action | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [waiting, setWaiting] = useState(0);
  const [kept, setKept] = useState(0);
  const work = useRef<AbortController | null>(null);
  const [note, setNote] = useState("");
  const [tone, setTone] = useStoredState("psi_admin_ai_tone", "professional");
  const last = useRef<{ action: Action; instructions?: string } | null>(null);
  const seq = useRef(0);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", h);
      document.removeEventListener("keydown", k);
    };
  }, [open]);

  if (!has("ai")) return null;

  const hasText = value.trim().length > 0;
  const others = ADMIN_LANGS.map((l) => l.code).filter((l) => l !== lang);

  const stop = () => {
    seq.current++;
    work.current?.abort();
    setBusy(null);
  };

  const run = async (action: Action, instructions?: string) => {
    const id = ++seq.current;
    work.current?.abort();
    const ctl = (work.current = new AbortController());
    last.current = { action, instructions };
    setBusy(action);
    setError("");
    setResult(null);
    setWaiting(0);
    setKept(0);
    const w = { signal: ctl.signal, onWait: (s: number) => id === seq.current && setWaiting(s) };
    try {
      const json = { action, field, label, lang, value, resource, tone, instructions, langs: action === "translate" ? others : undefined, context: context?.() ?? {} };
      let r: AiAnswer;
      if (action === "fix") {
        const c = await correctText(value, { field, label, lang, resource }, w);
        r = { text: c.text };
        if (id === seq.current) setKept(c.kept);
      } else if (value.length > PART_CHARS && (action === "improve" || action === "translate")) r = await runInParts(json, w);
      else r = await askAi(json, w);
      if (id !== seq.current) return;
      if (r.translations) setResult({ kind: "translations", t: r.translations });
      else if (r.seo) setResult({ kind: "seo", seo: r.seo });
      else setResult({ kind: "text", text: r.text ?? "" });
    } catch (e) {
      if (id === seq.current) setError(errorMessage(e));
    } finally {
      if (id === seq.current) setBusy(null);
    }
  };

  const sendNote = () => {
    if (note.trim()) void run(mode === "seo" ? "seo" : "custom", note.trim());
  };

  const close = () => {
    stop();
    setOpen(false);
    setResult(null);
    setError("");
  };

  const apply = (how: "replace" | "append") => {
    if (result?.kind === "text") onApply?.(how === "append" && hasText ? `${value.trimEnd()}\n\n${result.text}` : result.text);
    if (result?.kind === "translations") onTranslate?.(result.t);
    if (result?.kind === "seo") onSeo?.(result.seo);
    close();
  };

  const actions: { action: Action; label: string; icon: string; needs?: boolean; hidden?: boolean }[] =
    mode === "seo"
      ? [{ action: "seo", label: "Générer titre, description et mots-clés", icon: "sparkles" }]
      : [
          { action: "generate", label: field === "chat_reply" ? "Suggérer une réponse" : hasText ? "Réécrire à partir des infos" : "Rédiger ce champ", icon: "sparkles" },
          { action: "improve", label: "Améliorer le texte", icon: "wand", needs: true },
          { action: "shorten", label: "Raccourcir", icon: "collapse", needs: true, hidden: !multiline },
          { action: "expand", label: "Développer", icon: "expand", needs: true, hidden: !multiline },
          { action: "fix", label: "Corriger l'orthographe", icon: "check", needs: true },
          { action: "translate", label: `Traduire vers ${others.map((l) => LANG_LABEL[l].toLowerCase()).join(" et ")}`, icon: "languages", needs: true, hidden: !onTranslate },
        ];

  return (
    <div ref={ref} className={cn("relative shrink-0", className)}>
      <button
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        className={cn(
          "inline-flex items-center gap-1 rounded-full text-[11px] font-semibold transition-colors",
          compact ? "h-7 w-7 justify-center" : "h-7 px-2.5",
          open ? "bg-brand text-white" : compact ? "text-fg/35 hover:bg-brand/[0.08] hover:text-brand" : "bg-brand/[0.08] text-brand hover:bg-brand/[0.14]",
        )}
        aria-expanded={open}
        aria-label={tr("Assistant IA : {label}", { label: tr(label) })}
        title={tr("Assistant IA")}
      >
        <Icon name="sparkles" className="h-3.5 w-3.5" />
        {!compact && (buttonLabel ?? (mode === "seo" ? tr("Générer avec l'IA") : tr("IA")))}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            className={cn(
              "absolute z-40 w-[min(380px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-fg/10 bg-surface text-start text-fg shadow-2xl shadow-ink/10",
              up ? "bottom-full mb-1.5" : "top-full mt-1.5",
              alignStart ? "start-0" : "end-0",
            )}
            role="dialog"
            aria-label={tr("Assistant IA")}
          >
            <div className="flex items-center gap-2 border-b border-fg/[0.06] px-3.5 py-2.5">
              <span className="grid h-6 w-6 place-items-center rounded-lg bg-brand/10 text-brand">
                <Icon name="sparkles" className="h-3.5 w-3.5" />
              </span>
              <p className="min-w-0 flex-1 truncate text-[13px] font-semibold">
                {label} <span className="font-normal uppercase text-fg/40">· {lang}</span>
              </p>
              <button type="button" onClick={close} className="grid h-7 w-7 place-items-center rounded-lg text-fg/40 hover:bg-fg/[0.06] hover:text-fg" aria-label={tr("Fermer")}>
                <Icon name="x" className="h-3.5 w-3.5" />
              </button>
            </div>

            {enabled === false ? (
              <div className="space-y-2 p-4 text-[13px] leading-relaxed text-fg/65">
                <p className="font-medium text-fg">{tr("L'assistant IA n'est pas encore activé.")}</p>
                {can("users") ? (
                  personal ? (
                    <p>
                      {tr("Ajoutez la variable")} <code className="rounded bg-fg/[0.06] px-1 py-0.5 text-[12px]">ANTHROPIC_API_KEY</code> {tr("(clé de console.anthropic.com) dans Vercel → Settings → Environment Variables, puis redéployez.")}
                    </p>
                  ) : (
                    <p>{tr("Ajoutez la clé gratuite CLOUDFLARE_AI_TOKEN dans Vercel. Les étapes sont dans Mon compte → IA gratuite.")}</p>
                  )
                ) : (
                  <p>{tr("Demandez à un administrateur de l'activer.")}</p>
                )}
              </div>
            ) : busy ? (
              <div className="flex items-center gap-3 px-4 py-6 text-[13px] text-fg/60">
                <Spinner className="h-4 w-4 text-brand" />
                <span className="flex-1">{waiting > 0 ? tr("Limite gratuite par minute atteinte, reprise dans {n} s…", { n: waiting }) : busy === "translate" ? tr("Traduction en cours…") : tr("Rédaction en cours…")}</span>
                <button type="button" onClick={stop} className="text-xs font-semibold text-fg/50 hover:text-fg">
                  {tr("Annuler")}
                </button>
              </div>
            ) : result ? (
              <>
              {kept > 0 && <p className="mx-4 mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700">{tr("{n} partie(s) laissée(s) telle(s) quelle(s) : l'IA avait modifié un lien, un titre ou trop de texte.", { n: kept })}</p>}
              <ResultView
                result={result}
                lang={lang}
                multiline={multiline}
                hasText={hasText}
                onApply={apply}
                onRetry={() => last.current && void run(last.current.action, last.current.instructions)}
                onBack={() => setResult(null)}
              />
              </>
            ) : (
              <div className="p-1.5">
                {error && <p className="mx-2 mb-1.5 mt-1 rounded-lg bg-brand/[0.07] px-3 py-2 text-xs text-brand">{error}</p>}
                {actions
                  .filter((a) => !a.hidden)
                  .map((a) => (
                    <button
                      key={a.action}
                      type="button"
                      disabled={(a.needs && !hasText) || enabled === null}
                      onClick={() => void run(a.action)}
                      className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-[13px] text-fg/80 hover:bg-fg/[0.05] hover:text-fg disabled:pointer-events-none disabled:opacity-40"
                    >
                      <Icon name={a.icon} className="h-4 w-4 text-fg/45" /> {trNode(a.label)}
                    </button>
                  ))}
                {/* Not a <form>: editors are already inside one (Enter would save the page). */}
                <div className="mt-1 border-t border-fg/[0.06] px-1.5 pb-1 pt-2.5">
                  <div className="flex items-center gap-1.5 rounded-xl border border-fg/10 bg-canvas/60 p-1 ps-3 focus-within:border-brand">
                    <input
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder={mode === "seo" ? tr("Mot-clé principal, cible…") : tr("Consigne libre : « ton plus fun », « citer le drone »…")}
                      className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-fg/35"
                      maxLength={600}
                      dir="auto"
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          sendNote();
                        }
                      }}
                    />
                    <button type="button" onClick={sendNote} disabled={!note.trim()} className="grid h-7 w-7 place-items-center rounded-lg bg-brand text-white disabled:opacity-30" aria-label={tr("Envoyer la consigne")}>
                      <Icon name="up" className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {mode === "text" && (
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      <span className="me-1 text-[11px] text-fg/40">{tr("Ton")}</span>
                      {TONES.map((t) => (
                        <button
                          key={t.value}
                          type="button"
                          onClick={() => setTone(t.value)}
                          className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", tone === t.value ? "bg-fg text-canvas" : "bg-fg/[0.05] text-fg/60 hover:text-fg")}
                        >
                          {trNode(t.label)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ResultView({
  result,
  lang,
  multiline,
  hasText,
  onApply,
  onRetry,
  onBack,
}: {
  result: Result;
  lang: Lang;
  multiline?: boolean;
  hasText: boolean;
  onApply: (how: "replace" | "append") => void;
  onRetry: () => void;
  onBack: () => void;
}) {
  let body: ReactNode;
  if (result.kind === "text") {
    body = (
      <p className="max-h-64 overflow-y-auto whitespace-pre-wrap px-4 py-3 text-[13px] leading-relaxed" dir={lang === "ar" ? "rtl" : "auto"}>
        {result.text}
      </p>
    );
  } else if (result.kind === "translations") {
    body = (
      <div className="max-h-72 divide-y divide-fg/[0.06] overflow-y-auto">
        {(Object.entries(result.t) as [Lang, string][]).map(([l, t]) => (
          <div key={l} className="px-4 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-fg/40">{LANG_LABEL[l]}</p>
            <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed" dir={l === "ar" ? "rtl" : "ltr"}>
              {t}
            </p>
          </div>
        ))}
      </div>
    );
  } else {
    const s = result.seo;
    body = (
      <dl className="max-h-72 space-y-3 overflow-y-auto px-4 py-3 text-[13px]" dir={lang === "ar" ? "rtl" : "ltr"}>
        {(
          [
            ["Meta title", s.title, 60],
            ["Meta description", s.description, 160],
            ["Mots-clés", s.keywords, 0],
          ] as const
        ).map(([k, v, max]) => (
          <div key={k}>
            <dt className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-fg/40" dir="ltr">
              {k}
              {max > 0 && <span className={cn("tabular-nums", [...v].length > max ? "text-amber-700" : "text-emerald-700")}>{[...v].length} / {max}</span>}
            </dt>
            <dd className="mt-0.5 leading-relaxed">{v}</dd>
          </div>
        ))}
      </dl>
    );
  }
  return (
    <div>
      {body}
      {result.kind === "translations" && <p className="px-4 pb-1 text-[11px] text-fg/45">{tr("Remplace le texte actuel de ces langues. Relisez avant d'enregistrer.")}</p>}
      <div className="flex flex-wrap items-center gap-1.5 border-t border-fg/[0.06] p-2.5">
        <button type="button" onClick={() => onApply("replace")} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-semibold text-white hover:bg-brand-600">
          <Icon name="check" className="h-3.5 w-3.5" /> {result.kind === "text" ? (hasText ? tr("Remplacer") : tr("Insérer")) : tr("Appliquer")}
        </button>
        {result.kind === "text" && multiline && hasText && (
          <button type="button" onClick={() => onApply("append")} className="h-8 rounded-lg px-3 text-xs font-semibold text-fg/70 hover:bg-fg/[0.06] hover:text-fg">
            {tr("Ajouter à la suite")}
          </button>
        )}
        <span className="flex-1" />
        <button type="button" onClick={onRetry} className="grid h-8 w-8 place-items-center rounded-lg text-fg/50 hover:bg-fg/[0.06] hover:text-fg" title={tr("Autre proposition")} aria-label={tr("Autre proposition")}>
          <Icon name="refresh" className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={onBack} className="grid h-8 w-8 place-items-center rounded-lg text-fg/50 hover:bg-fg/[0.06] hover:text-fg" title={tr("Retour")} aria-label={tr("Retour")}>
          <Icon name="back" className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
