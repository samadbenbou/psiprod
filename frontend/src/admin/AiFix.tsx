/**
 * "Tout corriger avec l'IA": runs the jobs of ai-complete.ts, shows every change already selected, and saves them all
 * with one button. On an edit page and on the SEO page it starts at once; on a list the articles are chosen first.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "../lib/utils";
import { type Change, type Fields, type Job, type Row, chars, fullJob, textFields } from "./ai-complete";
import { Slots, sameShape } from "./ai-correct";
import { useAdmin } from "./context";
import { ADMIN_LANGS, Badge, Button, Icon, Modal, Spinner, errorMessage, useFeedback } from "./ui";
import { useAiEnabled } from "./ai";
import { tr } from "./i18n";

export type Patch = Record<string, string>;

/** Requests sent at the same time: quick, and far below the limit of the free service. */
const PARALLEL = 4;
const flat = (s: string) => s.replace(/\s+\n/g, "\n").replace(/\n+/g, "\n").trim();

/* ---- items already done, so that the next run on a list goes on with the others */

const DONE_KEY = "psi_admin_ai_done";
const readDone = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(DONE_KEY) || "{}");
  } catch {
    return {};
  }
};
/** Changes as soon as a text of the item changes. */
function mark(fields: Fields, row: Row) {
  let h = 5381;
  for (const n of textFields(fields)) for (const l of ADMIN_LANGS) for (const c of `${String(row[`${n}_${l.code}`] ?? "").trim()}|`) h = (h * 33 + c.charCodeAt(0)) >>> 0;
  return h.toString(36);
}

type ItemProps = { resource: string; fields: Fields; titleOf: (r: Row) => string; onApply: (id: number, patch: Patch) => Promise<void> | void };

/** The button of an edit page: the whole item, in the three languages. */
export function FixItemButton({ row, saves, ...p }: ItemProps & { row: Row; saves: boolean }) {
  const { has } = useAdmin();
  const [job, setJob] = useState<Job | null>(null);
  if (!has("ai") || !textFields(p.fields).length) return null;
  const id = Number(row.id) || 0;
  return (
    <>
      <Button icon="sparkles" onClick={() => setJob(fullJob(String(id), p.titleOf(row), p.resource, p.fields, row))}>
        {tr("Tout corriger avec l'IA")}
      </Button>
      {job && <AiFix jobs={[job]} saves={saves} onApply={(_, patch) => p.onApply(id, patch)} onClose={() => setJob(null)} />}
    </>
  );
}

/** The button of a list. */
export function FixListButton({ rows, ...p }: ItemProps & { rows: Row[] }) {
  const { has } = useAdmin();
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [skip, setSkip] = useState<string[]>([]);
  if (!has("ai") || !rows.length || !textFields(p.fields).length) return null;
  const open = () => {
    const done = readDone();
    setSkip(rows.filter((r) => done[`${p.resource}:${r.id}`] === mark(p.fields, r)).map((r) => String(r.id)));
    setJobs(rows.map((r) => fullJob(String(r.id), p.titleOf(r), p.resource, p.fields, r)));
  };
  const finished = (ids: string[], patches: Map<string, Patch>) => {
    const done = readDone();
    for (const r of rows) if (ids.includes(String(r.id))) done[`${p.resource}:${r.id}`] = mark(p.fields, { ...r, ...patches.get(String(r.id)) });
    try {
      localStorage.setItem(DONE_KEY, JSON.stringify(done));
    } catch {
      /* private window: the next run starts from the first item again */
    }
  };
  return (
    <>
      <Button icon="sparkles" onClick={open}>
        {tr("Tout corriger avec l'IA")}
      </Button>
      {jobs && <AiFix jobs={jobs} pick={skip} saves onApply={(id, patch) => p.onApply(Number(id), patch)} onFinished={finished} onClose={() => setJobs(null)} />}
    </>
  );
}

type Props = {
  jobs: Job[];
  /** Asks which items first; the ids are those left out at the start. Without it the work starts at once. */
  pick?: string[];
  /** The changes are saved on the website; otherwise they only go into the form. */
  saves?: boolean;
  onApply: (job: string, patch: Patch) => Promise<void> | void;
  /** Items worked through to the end and applied without leaving anything out. */
  onFinished?: (ids: string[], patches: Map<string, Patch>) => void;
  onClose: () => void;
};

export function AiFix({ jobs, pick, saves, onApply, onFinished, onClose }: Props) {
  const fb = useFeedback();
  const enabled = useAiEnabled();
  const usable = useMemo(() => jobs.filter((j) => j.steps > 0), [jobs]);
  const [picked, setPicked] = useState<string[]>(() => usable.map((j) => j.id).filter((id) => !pick?.includes(id)));
  const [phase, setPhase] = useState<"pick" | "work" | "review">(pick ? "pick" : "work");
  const [now, setNow] = useState("");
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(1);
  const [waiting, setWaiting] = useState(0);
  const [changes, setChanges] = useState<Change[]>([]);
  const [complete, setComplete] = useState<string[]>([]);
  const [off, setOff] = useState<string[]>([]);
  const [kept, setKept] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const work = useRef<AbortController | null>(null);

  const start = async () => {
    const list = usable.filter((j) => picked.includes(j.id));
    const ctl = (work.current = new AbortController());
    const w = { signal: ctl.signal, onWait: setWaiting, slots: new Slots(PARALLEL) };
    const found: Change[] = [];
    const ended: string[] = [];
    let problem: unknown = null;
    setPhase("work");
    setDone(0);
    setTotal(Math.max(1, list.reduce((n, j) => n + j.steps, 0)));
    setError("");
    setKept(0);
    // Whole items one by one, so that those before the free limit is reached are complete; small fixes three at a time.
    const queue = [...list];
    const lane = async () => {
      for (let j = queue.shift(); j && !ctl.signal.aborted; j = queue.shift()) {
        const job = j;
        setNow(job.title);
        try {
          await job.run({ w, push: (c) => found.push({ ...c, job: job.id }), step: () => setDone((n) => n + 1), kept: (n) => setKept((k) => k + n) });
          ended.push(job.id);
        } catch (e) {
          // One reason (limit, connection…) stops everything; a stop asked for by the person is not a problem.
          if (!ctl.signal.aborted) {
            problem = e;
            ctl.abort();
          }
        }
      }
    };
    await Promise.all(Array.from({ length: pick ? 1 : 3 }, lane));
    if (work.current !== ctl) return;
    if (problem) setError(errorMessage(problem));
    setWaiting(0);
    setChanges(list.flatMap((j) => found.filter((c) => c.job === j.id)));
    setComplete(ended);
    setOff([]);
    setPhase("review");
  };

  useEffect(() => {
    if (!pick) void start();
    return () => {
      work.current?.abort();
      work.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const idOf = (c: Change) => `${c.job}:${c.key}:${c.lang}`;
  const chosen = changes.filter((c) => !off.includes(idOf(c)));
  const manual = jobs.filter((j) => j.manual.length && (!pick || picked.includes(j.id)));

  const apply = async () => {
    setSaving(true);
    const patches = new Map<string, Patch>();
    for (const c of chosen) patches.set(c.job, { ...patches.get(c.job), [c.key.startsWith("meta.") ? `${c.key}:${c.lang}` : c.key]: c.after });
    const saved: string[] = [];
    const finish = () => onFinished?.(complete.filter((id) => (saved.includes(id) || !patches.has(id)) && !changes.some((c) => c.job === id && off.includes(idOf(c)))), patches);
    try {
      for (const [id, patch] of patches) {
        await onApply(id, patch);
        saved.push(id);
      }
      finish();
      fb.success(saves ? "Corrections enregistrées" : "Corrections ajoutées. Relisez puis enregistrez.");
      onClose();
    } catch (e) {
      finish();
      setChanges((list) => list.filter((c) => !saved.includes(c.job)));
      fb.error(e);
      setSaving(false);
    }
  };

  const close = async () => {
    if (phase === "work" || (phase === "review" && changes.length)) {
      const ok = await fb.confirm({ title: tr("Abandonner les corrections ?"), text: tr("Les propositions de l'IA qui ne sont pas appliquées seront perdues."), confirmLabel: tr("Abandonner"), danger: true });
      if (!ok) return;
    }
    onClose();
  };

  const footer =
    phase === "pick" ? (
      <>
        <Button onClick={() => void close()}>{tr("Annuler")}</Button>
        <Button variant="primary" icon="sparkles" disabled={!enabled || !picked.length} onClick={() => void start()}>
          {tr("Tout corriger ({n})", { n: picked.length })}
        </Button>
      </>
    ) : phase === "work" ? (
      <Button onClick={() => work.current?.abort()}>{tr("Arrêter et voir les corrections")}</Button>
    ) : (
      <>
        <Button onClick={() => void close()}>{tr(changes.length ? "Ne rien changer" : "Fermer")}</Button>
        {changes.length > 0 && (
          <Button variant="primary" icon="check" loading={saving} disabled={!chosen.length} onClick={() => void apply()}>
            {saves ? tr("Tout enregistrer ({n})", { n: chosen.length }) : tr("Tout appliquer ({n})", { n: chosen.length })}
          </Button>
        )}
      </>
    );

  return (
    <Modal open onClose={() => void close()} title={tr("Tout corriger avec l'IA")} size="lg" footer={footer}>
      {phase === "pick" && (
        <div className="space-y-4 text-sm">
          <p className="text-fg/65">{tr("En arabe, français et anglais à la fois : l'IA corrige les textes, remplit les champs vides et rédige le titre, la description et les mots-clés Google. Vous validez tout en un clic à la fin.")}</p>
          {enabled === false && <p className="rounded-xl bg-amber-500/10 p-3 text-amber-700">{tr("L'IA gratuite n'est disponible que sur le site en ligne.")}</p>}
          <p className="rounded-xl bg-fg/[0.04] p-3 text-[13px] text-fg/60">{tr("La limite gratuite est d'environ 5 longs articles par jour. Quand elle est atteinte, ce qui est fait est gardé et la prochaine fois l'IA continue avec les autres. Gardez cette page ouverte.")}</p>
          <div className="divide-y divide-fg/[0.06] rounded-xl border border-fg/[0.08]">
            <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5 font-medium">
              <input type="checkbox" className="accent-brand" checked={picked.length === usable.length} onChange={(e) => setPicked(e.target.checked ? usable.map((j) => j.id) : [])} />
              {tr("Tout sélectionner")} ({usable.length})
            </label>
            {usable.map((j) => (
              <label key={j.id} className="flex cursor-pointer items-center gap-3 px-4 py-2.5">
                <input type="checkbox" className="accent-brand" checked={picked.includes(j.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, j.id] : p.filter((x) => x !== j.id)))} />
                <span className="min-w-0 flex-1 truncate">{j.title}</span>
                {pick?.includes(j.id) && <Badge tone="green">{tr("Déjà fait")}</Badge>}
              </label>
            ))}
          </div>
        </div>
      )}
      {phase === "work" && (
        <div className="space-y-4 py-6 text-center">
          <Spinner className="mx-auto h-6 w-6 text-brand" />
          <p className="truncate text-sm font-medium">{now}</p>
          <div className="mx-auto h-2 max-w-md overflow-hidden rounded-full bg-fg/[0.08]" role="progressbar" aria-valuenow={Math.min(100, Math.round((done / total) * 100))} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full bg-brand transition-[width] duration-500" style={{ width: `${Math.min(100, (done / total) * 100)}%` }} />
          </div>
          <p className="text-xs text-fg/50">{waiting > 0 ? tr("Limite gratuite par minute atteinte, reprise dans {n} s…", { n: waiting }) : tr("Correction en cours…")}</p>
        </div>
      )}
      {phase === "review" && (
        <div className="space-y-5">
          {error && <p className="rounded-xl bg-brand/[0.07] p-3 text-sm text-brand">{error} {changes.length > 0 && tr("Les corrections déjà faites sont ci-dessous.")}</p>}
          {changes.length > 0 && <p className="text-[13px] text-fg/60">{tr("Tout est sélectionné. Décochez ce que vous ne voulez pas, puis validez en un clic.")}</p>}
          {changes.some((c) => c.written) && <p className="rounded-xl bg-amber-500/10 p-3 text-[13px] text-amber-700">{tr("Les textes marqués « Nouveau » sont écrits par l'IA à partir des autres champs. Vérifiez les faits avant de valider.")}</p>}
          {kept > 0 && <p className="rounded-xl bg-amber-500/10 p-3 text-[13px] text-amber-700">{tr("{n} partie(s) laissée(s) telle(s) quelle(s) : l'IA avait modifié un lien, un titre ou trop de texte.", { n: kept })}</p>}
          {!changes.length && !error && <p className="py-8 text-center text-sm text-fg/55">{tr("Aucune correction à proposer.")}</p>}
          {manual.length > 0 && (
            <div className="rounded-xl border border-fg/[0.08] p-3 text-[13px]">
              <p className="font-medium">{tr("À faire à la main : l'IA ne peut pas l'inventer")}</p>
              <ul className="mt-1.5 max-h-40 space-y-1 overflow-y-auto text-fg/65">
                {manual.map((j) => (
                  <li key={j.id}>
                    {jobs.length > 1 && <span className="font-medium text-fg/80">{j.title} : </span>}
                    {j.manual.map((m) => tr(m)).join(", ")}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {jobs
            .filter((j) => changes.some((c) => c.job === j.id))
            .map((j) => (
              <section key={j.id} className="space-y-2">
                {jobs.length > 1 && <h4 className="text-sm font-semibold">{j.title}</h4>}
                {changes
                  .filter((c) => c.job === j.id)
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
  // Short texts are replaced as a whole; new ones have nothing to compare with.
  const whole = !!c.max || !c.before || /^seo_/.test(c.key);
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
        {c.written && <Badge tone="amber">{tr("Nouveau")}</Badge>}
        {c.max && <span className={cn("text-[11px] tabular-nums", n > c.max ? "text-amber-700" : "text-emerald-700")}>{n} / {c.max}</span>}
        <Badge>{c.lang.toUpperCase()}</Badge>
      </label>
      <div className="max-h-72 space-y-3 overflow-y-auto px-4 py-3 text-[13px] leading-relaxed" dir={c.lang === "ar" ? "rtl" : "ltr"}>
        {whole ? (
          <>
            {c.before && <p className="text-fg/45 line-through">{c.before}</p>}
            <p className="whitespace-pre-wrap">{c.after}</p>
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
