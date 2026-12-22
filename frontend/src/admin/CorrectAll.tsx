/**
 * "Corriger tout avec l'IA" for blog articles: corrects the title, excerpt and text and refreshes the SEO title,
 * description and keywords, in every language that has text. Nothing changes until the editor has reviewed the
 * proposals. In the editor they go into the form; from the list they are saved on each article.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { Lang } from "../lib/types";
import { cn } from "../lib/utils";
import { askAi, correctText, sameShape, splitText } from "./ai-correct";
import { useAdmin } from "./context";
import { ADMIN_LANGS, Badge, Button, Icon, Modal, Spinner, errorMessage, useFeedback } from "./ui";
import { useAiEnabled } from "./ai";
import { tr } from "./i18n";

type Row = Record<string, unknown>;
type Patch = Record<string, string>;
type Change = { id: number; key: string; label: string; lang: Lang; before: string; after: string };

const TEXTS = [
  { name: "title", label: "Titre" },
  { name: "excerpt", label: "Extrait" },
  { name: "body", label: "Article" },
];
const SEO = [
  { name: "seo_title", label: "Meta title", from: "title", max: 60, limit: 190 },
  { name: "seo_description", label: "Meta description", from: "description", max: 160, limit: 300 },
  { name: "seo_keywords", label: "Mots-clés", from: "keywords", max: 0, limit: 255 },
] as const;

const val = (r: Row, k: string) => String(r[k] ?? "");
const titleOf = (r: Row) => val(r, "title_fr") || val(r, "title_en") || val(r, "title_ar") || "—";
const chars = (s: string) => [...s].length;
const flat = (s: string) => s.replace(/\s+\n/g, "\n").replace(/\n+/g, "\n").trim();
const langsOf = (r: Row) => ADMIN_LANGS.map((l) => l.code).filter((l) => val(r, `title_${l}`).trim() && val(r, `body_${l}`).trim());
/** Requests needed for an article (progress bar). */
const stepsOf = (r: Row) => langsOf(r).reduce((n, l) => n + 1 + TEXTS.reduce((m, t) => m + (val(r, `${t.name}_${l}`).trim() ? splitText(val(r, `${t.name}_${l}`)).length : 0), 0), 0);

/** Keywords cut at the last whole keyword that fits in the column. */
const fit = (s: string, limit: number) => (s.length <= limit ? s : s.slice(0, limit).replace(/,[^,]*$/, ""));

export function CorrectAllButton({ rows, onApply, single }: { rows: Row[]; onApply: (id: number, patch: Patch) => Promise<void> | void; single?: boolean }) {
  const { has } = useAdmin();
  const [open, setOpen] = useState(false);
  if (!has("ai") || !rows.length) return null;
  return (
    <>
      <Button icon="sparkles" onClick={() => setOpen(true)}>
        {tr("Corriger tout avec l'IA")}
      </Button>
      {open && <CorrectAll rows={rows} single={single} onApply={onApply} onClose={() => setOpen(false)} />}
    </>
  );
}

function CorrectAll({ rows, single, onApply, onClose }: { rows: Row[]; single?: boolean; onApply: (id: number, patch: Patch) => Promise<void> | void; onClose: () => void }) {
  const fb = useFeedback();
  const enabled = useAiEnabled();
  const usable = useMemo(() => rows.filter((r) => langsOf(r).length > 0), [rows]);
  const [picked, setPicked] = useState<number[]>(() => (single ? usable : usable.slice(0, 5)).map((r) => Number(r.id) || 0));
  const [phase, setPhase] = useState<"pick" | "work" | "review">("pick");
  const [now, setNow] = useState("");
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(1);
  const [waiting, setWaiting] = useState(0);
  const [changes, setChanges] = useState<Change[]>([]);
  const [off, setOff] = useState<string[]>([]);
  const [kept, setKept] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const work = useRef<AbortController | null>(null);

  useEffect(() => () => work.current?.abort(), []);

  const start = async () => {
    const list = usable.filter((r) => picked.includes(Number(r.id) || 0));
    const ctl = (work.current = new AbortController());
    const w = { signal: ctl.signal, onWait: setWaiting };
    const step = () => setDone((n) => n + 1);
    const found: Change[] = [];
    setPhase("work");
    setDone(0);
    setTotal(Math.max(1, list.reduce((n, r) => n + stepsOf(r), 0)));
    setError("");
    setKept(0);
    try {
      for (const r of list) {
        const id = Number(r.id) || 0;
        for (const lang of langsOf(r)) {
          setNow(`${titleOf(r)} · ${lang.toUpperCase()}`);
          const push = (key: string, label: string, after: string) => {
            if (after && flat(after) !== flat(val(r, key))) found.push({ id, key, label, lang, before: val(r, key), after });
          };
          const text: Record<string, string> = {};
          for (const t of TEXTS) {
            const key = `${t.name}_${lang}`;
            const value = val(r, key);
            if (!value.trim()) continue;
            const c = await correctText(value, { field: key, label: t.label, lang, resource: "posts" }, { ...w, onPart: step });
            text[t.name] = c.text;
            if (c.kept) setKept((n) => n + c.kept);
            push(key, t.label, c.text);
          }
          const seo = (instructions?: string) =>
            askAi({ action: "seo", field: "seo", label: "SEO", lang, resource: "posts", instructions, value: [val(r, `seo_title_${lang}`), val(r, `seo_description_${lang}`)].filter(Boolean).join("\n"), context: { ...text, tags: val(r, "tags"), current_keywords: val(r, `seo_keywords_${lang}`) } }, w).then((a) => a.seo);
          let s = await seo();
          // Models count characters badly: ask once more when a text is too long for Google.
          if (s && (chars(s.title) > 60 || chars(s.description) > 160)) s = (await seo(`The previous proposal was too long (title ${chars(s.title)} characters, description ${chars(s.description)}). Stay under 60 and 160 characters.`)) ?? s;
          if (s) for (const f of SEO) push(`${f.name}_${lang}`, f.label, f.name === "seo_keywords" ? fit(s[f.from], f.limit) : chars(s[f.from]) > f.limit ? "" : s[f.from]);
          step();
        }
      }
    } catch (e) {
      if (!ctl.signal.aborted) setError(errorMessage(e));
    }
    if (work.current !== ctl) return;
    setWaiting(0);
    setChanges(found);
    setOff([]);
    setPhase("review");
  };

  const idOf = (c: Change) => `${c.id}:${c.key}`;
  const chosen = changes.filter((c) => !off.includes(idOf(c)));

  const apply = async () => {
    setSaving(true);
    const byRow = new Map<number, Patch>();
    for (const c of chosen) byRow.set(c.id, { ...byRow.get(c.id), [c.key]: c.after });
    const saved: number[] = [];
    try {
      for (const [id, patch] of byRow) {
        await onApply(id, patch);
        saved.push(id);
      }
      fb.success(single ? "Corrections ajoutées. Relisez puis enregistrez." : "Corrections enregistrées");
      onClose();
    } catch (e) {
      setChanges((list) => list.filter((c) => !saved.includes(c.id)));
      fb.error(e);
      setSaving(false);
    }
  };

  const close = async () => {
    if (phase === "work" || (phase === "review" && changes.length)) {
      const ok = await fb.confirm({ title: tr("Abandonner les corrections ?"), text: tr("Les propositions de l'IA qui ne sont pas appliquées seront perdues."), confirmLabel: tr("Abandonner"), danger: true });
      if (!ok) return;
    }
    work.current?.abort();
    work.current = null;
    onClose();
  };

  const footer =
    phase === "pick" ? (
      <>
        <Button onClick={() => void close()}>{tr("Annuler")}</Button>
        <Button variant="primary" icon="sparkles" disabled={!enabled || !picked.length} onClick={() => void start()}>
          {tr("Lancer la correction")}
        </Button>
      </>
    ) : phase === "work" ? (
      <Button onClick={() => work.current?.abort()}>{tr("Arrêter et voir les corrections")}</Button>
    ) : (
      <>
        <Button onClick={() => void close()}>{tr(changes.length ? "Ne rien changer" : "Fermer")}</Button>
        {changes.length > 0 && (
          <Button variant="primary" icon="check" loading={saving} disabled={!chosen.length} onClick={() => void apply()}>
            {single ? tr("Appliquer ({n})", { n: chosen.length }) : tr("Enregistrer sur le site ({n})", { n: chosen.length })}
          </Button>
        )}
      </>
    );

  return (
    <Modal open onClose={() => void close()} title={tr("Corriger tout avec l'IA")} size="lg" footer={footer}>
      {phase === "pick" && (
        <div className="space-y-4 text-sm">
          <p className="text-fg/65">{tr("L'IA corrige l'orthographe, la grammaire et la typographie du titre, de l'extrait et de l'article, puis propose le titre, la description et les mots-clés Google, dans chaque langue remplie. Vous relisez tout avant d'appliquer.")}</p>
          {enabled === false && <p className="rounded-xl bg-amber-500/10 p-3 text-amber-700">{tr("Ajoutez la clé gratuite GROQ_API_KEY (console.groq.com) dans Vercel → Settings → Environment Variables, puis redéployez.")}</p>}
          <p className="rounded-xl bg-fg/[0.04] p-3 text-[13px] text-fg/60">{tr("Service gratuit : comptez quelques minutes par long article en trois langues, et environ 7 articles de ce type par jour. Gardez cette page ouverte.")}</p>
          {usable.length === 0 && <p>{tr("Aucun article avec un titre et un texte dans la même langue.")}</p>}
          {!single && usable.length > 0 && (
            <div className="divide-y divide-fg/[0.06] rounded-xl border border-fg/[0.08]">
              <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5 font-medium">
                <input type="checkbox" className="accent-brand" checked={picked.length === usable.length} onChange={(e) => setPicked(e.target.checked ? usable.map((r) => Number(r.id)) : [])} />
                {tr("Tous les articles")} ({usable.length})
              </label>
              {usable.map((r) => {
                const id = Number(r.id);
                return (
                  <label key={id} className="flex cursor-pointer items-center gap-3 px-4 py-2.5">
                    <input type="checkbox" className="accent-brand" checked={picked.includes(id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, id] : p.filter((x) => x !== id)))} />
                    <span className="min-w-0 flex-1 truncate">{titleOf(r)}</span>
                    <span className="text-[11px] font-semibold uppercase text-fg/40">{langsOf(r).join(" · ")}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}
      {phase === "work" && (
        <div className="space-y-4 py-6 text-center">
          <Spinner className="mx-auto h-6 w-6 text-brand" />
          <p className="truncate text-sm font-medium">{now}</p>
          <div className="mx-auto h-2 max-w-md overflow-hidden rounded-full bg-fg/[0.08]" role="progressbar" aria-valuenow={Math.round((done / total) * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full bg-brand transition-[width] duration-500" style={{ width: `${Math.min(100, (done / total) * 100)}%` }} />
          </div>
          <p className="text-xs text-fg/50">{waiting > 0 ? tr("Limite gratuite par minute atteinte, reprise dans {n} s…", { n: waiting }) : tr("Correction en cours…")}</p>
        </div>
      )}
      {phase === "review" && (
        <div className="space-y-5">
          {error && <p className="rounded-xl bg-brand/[0.07] p-3 text-sm text-brand">{error} {changes.length > 0 && tr("Les corrections déjà faites sont ci-dessous.")}</p>}
          {kept > 0 && <p className="rounded-xl bg-amber-500/10 p-3 text-[13px] text-amber-700">{tr("{n} partie(s) laissée(s) telle(s) quelle(s) : l'IA avait modifié un lien, un titre ou trop de texte.", { n: kept })}</p>}
          {!changes.length && !error && <p className="py-8 text-center text-sm text-fg/55">{tr("Aucune correction à proposer.")}</p>}
          {usable
            .filter((r) => changes.some((c) => c.id === (Number(r.id) || 0)))
            .map((r) => (
              <section key={String(r.id)} className="space-y-2">
                {!single && <h4 className="text-sm font-semibold">{titleOf(r)}</h4>}
                {changes
                  .filter((c) => c.id === (Number(r.id) || 0))
                  .map((c) => (
                    <ChangeView key={idOf(c)} c={c} on={!off.includes(idOf(c))} onToggle={() => setOff((o) => (o.includes(idOf(c)) ? o.filter((x) => x !== idOf(c)) : [...o, idOf(c)]))} />
                  ))}
              </section>
            ))}
        </div>
      )}
    </Modal>
  );
}

function ChangeView({ c, on, onToggle }: { c: Change; on: boolean; onToggle: () => void }) {
  const seo = SEO.find((s) => c.key.startsWith(s.name));
  const n = chars(c.after);
  // Long texts: only the paragraphs that change.
  const pairs = useMemo(() => {
    const a = flat(c.before).split("\n");
    const b = flat(c.after).split("\n");
    if (a.length !== b.length || !sameShape(c.before, c.after)) return [[c.before, c.after]];
    return a.map((x, i) => [x, b[i]]).filter(([x, y]) => x !== y);
  }, [c.before, c.after]);
  return (
    <div className={cn("rounded-xl border border-fg/[0.08]", !on && "opacity-50")}>
      <label className="flex cursor-pointer items-center gap-3 border-b border-fg/[0.06] px-4 py-2.5 text-[13px] font-medium">
        <input type="checkbox" className="accent-brand" checked={on} onChange={onToggle} />
        <span className="flex-1">{tr(c.label)}</span>
        {seo && seo.max > 0 && <span className={cn("text-[11px] tabular-nums", n > seo.max ? "text-amber-700" : "text-emerald-700")}>{n} / {seo.max}</span>}
        <Badge>{c.lang.toUpperCase()}</Badge>
      </label>
      <div className="max-h-72 space-y-3 overflow-y-auto px-4 py-3 text-[13px] leading-relaxed" dir={c.lang === "ar" ? "rtl" : "ltr"}>
        {seo ? (
          <>
            {c.before && <p className="text-fg/45 line-through">{c.before}</p>}
            <p>{c.after}</p>
          </>
        ) : (
          pairs.map(([a, b], i) => (
            <p key={i} className="whitespace-pre-wrap">
              {diffWords(a, b).map((d, k) => (d.t === "=" ? <span key={k}>{d.s}</span> : d.t === "-" ? <del key={k} className="rounded bg-brand/10 text-brand-600">{d.s}</del> : <ins key={k} className="rounded bg-emerald-500/15 text-emerald-700 no-underline">{d.s}</ins>))}
            </p>
          ))
        )}
      </div>
      {!on && <p className="flex items-center gap-1.5 border-t border-fg/[0.06] px-4 py-2 text-xs text-fg/50"><Icon name="x" className="h-3 w-3" /> {tr("Non appliqué")}</p>}
    </div>
  );
}

/** Word-by-word difference (longest common subsequence). */
export function diffWords(a: string, b: string): { t: "=" | "-" | "+"; s: string }[] {
  const x = a.split(/(\s+)/).filter(Boolean);
  const y = b.split(/(\s+)/).filter(Boolean);
  const w = y.length + 1;
  if (x.length * w > 6_000_000) return [{ t: "-", s: a }, { t: "+", s: b }];
  const m = new Uint16Array((x.length + 1) * w);
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) m[i * w + j] = x[i] === y[j] ? m[(i + 1) * w + j + 1] + 1 : Math.max(m[(i + 1) * w + j], m[i * w + j + 1]);
  const out: { t: "=" | "-" | "+"; s: string }[] = [];
  const push = (t: "=" | "-" | "+", s: string) => {
    const last = out[out.length - 1];
    if (last?.t === t) last.s += s;
    else out.push({ t, s });
  };
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) push("=", x[i++]), j++;
    else if (i < x.length && (j >= y.length || m[(i + 1) * w + j] >= m[i * w + j + 1])) push("-", x[i++]);
    else push("+", y[j++]);
  }
  return out;
}
