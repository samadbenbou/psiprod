/**
 * "Fix everything with the AI": works through a whole page of content in one go.
 *   fullJob   one item of a content type: corrects its texts, fills the empty ones in the three languages, writes its SEO
 *   issueJob  one line of the SEO health check: only what clears its warnings
 *   pageJob   the same for the titles and descriptions of the main pages (Marketing → SEO)
 * A job only collects changes; AiFix.tsx runs the jobs, shows the changes and saves them.
 */
import { api } from "../lib/api";
import type { Lang } from "../lib/types";
import { type Waiter, askAi, correctText, runInParts, splitText } from "./ai-correct";
import { ADMIN_LANGS } from "./ui";

export type Row = Record<string, unknown>;
export type Change = {
  job: string;
  key: string;
  label: string;
  lang: Lang;
  before: string;
  after: string;
  /** Characters Google shows, for SEO texts. */
  max?: number;
  /** Written by the AI from the other fields: worth a closer look than a correction or a translation. */
  written?: boolean;
};
export type Tools = { w: Waiter; push: (c: Omit<Change, "job">) => void; step: () => void; kept: (n: number) => void };
export type Job = {
  id: string;
  title: string;
  /** Requests expected, for the progress bar. */
  steps: number;
  /** What the AI cannot do here, as labels to translate. */
  manual: string[];
  run: (t: Tools) => Promise<void>;
};
export type FieldInfo = { label: string; type: string; tr?: boolean };
export type Fields = Record<string, FieldInfo>;
export type Issue = { level: string; code: string; lang?: string };

const LANGS = ADMIN_LANGS.map((l) => l.code);
/** Language to translate from, and to write in first. */
const SOURCES: Lang[] = ["fr", "en", "ar"];
/**
 * Texts the AI may write when no language has them. The others hold facts only the team knows
 * (a client's words, a biography, the benefits of a job…), so they are never made up.
 */
const WRITABLE = ["title", "summary", "excerpt", "body", "deliverables"];
const TITLE_MAX = 60;
const DESC_MIN = 50;
const DESC_MAX = 160;
const KEYWORDS_LIMIT = 255;

export const chars = (s: string) => [...s].length;
const text = (r: Row, k: string) => String(r[k] ?? "").trim();
const flat = (s: string) => s.replace(/\s+\n/g, "\n").replace(/\n+/g, "\n").trim();

/** Translated texts of a content type, without the SEO ones ("trtext" fields such as the scope of work included). */
export const textFields = (fields: Fields) => Object.keys(fields).filter((n) => !n.startsWith("seo") && ((fields[n].tr && ["text", "textarea"].includes(fields[n].type)) || fields[n].type === "trtext"));
const hasSeo = (fields: Fields) => "seo" in fields;

/** Cut at the last whole word that fits. */
function cut(s: string, max: number) {
  if (chars(s) <= max) return s;
  const short = [...s].slice(0, max + 1).join("").replace(/\s+\S*$/, "");
  return [...short].slice(0, max).join("").replace(/[\s,;:|–—-]+$/, "");
}
/** A description cut after its last whole sentence, when enough is left. */
function cutSentence(s: string, max: number) {
  if (chars(s) <= max) return s;
  const whole = /^[\s\S]*[.!?؟](?=\s|$)/.exec([...s].slice(0, max).join(""))?.[0] ?? "";
  return chars(whole) >= 90 ? whole : cut(s, max);
}
/** Keywords cut at the last whole keyword that fits in the column. */
const cutKeywords = (s: string) => (s.length <= KEYWORDS_LIMIT ? s : s.slice(0, KEYWORDS_LIMIT).replace(/,[^,]*$/, ""));

type SeoAsk = { lang: Lang; resource: string; current: string; context: Row; titleMax?: number };

/** Meta title, description and keywords within the lengths Google shows. Models count characters badly, so the answer is checked. */
async function writeSeo({ lang, resource, current, context, titleMax = TITLE_MAX }: SeoAsk, w: Waiter) {
  let instructions = titleMax < TITLE_MAX ? `The title must stay under ${titleMax} characters and must not contain "PSIPROD": the website adds it.` : undefined;
  let best = { title: "", description: "", keywords: "" };
  for (let i = 0; i < 3; i++) {
    const seo = (await askAi({ action: "seo", field: "seo", label: "SEO", lang, resource, instructions, value: current, context }, w)).seo;
    if (!seo) break;
    best = titleMax < TITLE_MAX ? { ...seo, title: seo.title.replace(/\s*[|—–-]\s*PSIPROD\s*$/i, "") } : seo;
    const t = chars(best.title);
    const d = chars(best.description);
    if (t && t <= titleMax && d >= DESC_MIN && d <= DESC_MAX) break;
    instructions = `The previous proposal did not fit (title ${t} characters, description ${d}). The title must stay under ${titleMax - 8} characters and the description between 100 and 140.${titleMax < TITLE_MAX ? ' Do not write "PSIPROD" in the title.' : ""}`;
  }
  const description = cutSentence(best.description, DESC_MAX);
  return { title: cut(best.title, titleMax), description: chars(description) >= DESC_MIN ? description : "", keywords: cutKeywords(best.keywords) };
}

/** Works on one item. `now` holds its texts as they become, so each step builds on the previous one. */
function worker(resource: string, fields: Fields, row: Row, t: Tools) {
  const now: Row = { ...row };
  const written = new Set<string>();
  const set = (name: string, lang: Lang, after: string, max?: number) => {
    const key = `${name}_${lang}`;
    const value = after.trim();
    if (!value) return;
    now[key] = value;
    if (flat(value) !== flat(text(row, key))) t.push({ key, label: fields[name]?.label || SEO_LABEL[name] || name, lang, before: text(row, key), after: value, max, written: written.has(name) });
  };
  const context = (lang: Lang) => {
    const out: Row = {};
    for (const [name, f] of Object.entries(fields)) {
      if (name.startsWith("seo") || ["slug", "og_image", "canonical_url"].includes(name) || !["text", "textarea", "trtext", "select"].includes(f.type)) continue;
      const v = f.tr || f.type === "trtext" ? text(now, `${name}_${lang}`) || SOURCES.map((l) => text(now, `${name}_${l}`)).find(Boolean) : text(now, name);
      if (v) out[name] = v;
    }
    return out;
  };
  const base = (name: string, lang: Lang) => ({ field: `${name}_${lang}`, label: fields[name].label, lang, resource });

  const correct = async (name: string, lang: Lang) => {
    const value = text(now, `${name}_${lang}`);
    if (!value) return;
    const c = await correctText(value, base(name, lang), { ...t.w, onPart: t.step });
    if (c.kept) t.kept(c.kept);
    set(name, lang, c.text);
  };

  /** Fills the field in the wanted languages: translated from a language that has it, otherwise written. */
  const fill = async (name: string, langs: Lang[] = LANGS) => {
    let from = SOURCES.find((l) => text(now, `${name}_${l}`));
    if (!from) {
      if (!WRITABLE.includes(name)) return;
      from = SOURCES.find((l) => WRITABLE.some((n) => n in fields && text(now, `${n}_${l}`)));
      if (!from) return;
      written.add(name);
      set(name, from, (await askAi({ ...base(name, from), action: "generate", value: "", context: context(from) }, t.w)).text ?? "");
      t.step();
    }
    const value = text(now, `${name}_${from}`);
    if (!value) return;
    await Promise.all(
      langs
        .filter((l) => !text(now, `${name}_${l}`))
        .map(async (l) => {
          set(name, l, (await runInParts({ ...base(name, from), action: "translate", value, langs: [l], context: context(from) }, t.w)).translations?.[l] ?? "");
          t.step();
        }),
    );
  };

  const seo = async (lang: Lang, only?: { title?: boolean; description?: boolean }) => {
    const s = await writeSeo({ lang, resource, current: [text(now, `seo_title_${lang}`), text(now, `seo_description_${lang}`)].filter(Boolean).join("\n"), context: { ...context(lang), current_keywords: text(now, `seo_keywords_${lang}`) } }, t.w);
    if (!only || only.title) set("seo_title", lang, s.title, TITLE_MAX);
    if (!only || only.description) set("seo_description", lang, s.description, DESC_MAX);
    if (!only || !text(now, `seo_keywords_${lang}`)) set("seo_keywords", lang, s.keywords);
    t.step();
  };

  return { now, correct, fill, seo };
}

const SEO_LABEL: Record<string, string> = { seo_title: "Meta title", seo_description: "Meta description", seo_keywords: "Meta keywords" };

/** Images and galleries still missing. */
const missingMedia = (fields: Fields, row: Row) =>
  Object.entries(fields)
    .filter(([n, f]) => ["cover", "image", "photo", "gallery"].includes(n) && ["image", "gallery"].includes(f.type) && (Array.isArray(row[n]) ? !(row[n] as unknown[]).length : !text(row, n)))
    .map(([, f]) => f.label);

/** Corrects, completes and optimizes a whole item. */
export function fullJob(id: string, title: string, resource: string, fields: Fields, row: Row): Job {
  const names = textFields(fields);
  const any = (n: string) => LANGS.some((l) => text(row, `${n}_${l}`));
  const source = names.some((n) => WRITABLE.includes(n) && any(n));
  const blank = names.filter((n) => !any(n));
  const filled = names.filter(any);
  const toWrite = source ? blank.filter((n) => WRITABLE.includes(n)) : [];
  const steps =
    filled.reduce((sum, n) => sum + LANGS.reduce((m, l) => m + (text(row, `${n}_${l}`) ? splitText(text(row, `${n}_${l}`)).length : 1), 0), 0) + toWrite.length * LANGS.length + (hasSeo(fields) && source ? LANGS.length : 0);
  return {
    id,
    title,
    steps,
    manual: [...blank.filter((n) => !toWrite.includes(n)).map((n) => fields[n].label), ...missingMedia(fields, row)],
    run: async (t) => {
      const k = worker(resource, fields, row, t);
      await Promise.all(
        filled.map(async (n) => {
          await Promise.all(LANGS.map((l) => k.correct(n, l)));
          await k.fill(n);
        }),
      );
      // One after the other: the summary can use the title, and the text both.
      for (const n of toWrite) await k.fill(n);
      if (hasSeo(fields) && source) await Promise.all(LANGS.map((l) => k.seo(l)));
    },
  };
}

/** Issues of the SEO health check that need a person: an image, an account, a setting. */
export const MANUAL_ISSUES = ["missing_image", "missing_gallery", "noindex_on", "no_search_console", "no_analytics_tag", "no_socials"];
export const canFix = (issues: Issue[]) => issues.some((i) => !MANUAL_ISSUES.includes(i.code));

type Needs = Partial<Record<Lang, { title?: boolean; description?: boolean }>>;
/** Which meta texts to write again, per language. */
function seoNeeds(issues: Issue[]): Needs {
  const out: Needs = {};
  for (const i of issues) {
    const l = i.lang as Lang;
    if (!LANGS.includes(l)) continue;
    if (i.code === "title_too_long") out[l] = { ...out[l], title: true };
    if (["description_too_long", "description_too_short", "missing_description"].includes(i.code)) out[l] = { ...out[l], description: true };
  }
  return out;
}

/** Clears the warnings of one item (project, article, service…) and nothing else. */
export function issueJob(id: string, title: string, resource: string, fields: Fields, rowId: number | string, issues: Issue[]): Job {
  const seoOn = hasSeo(fields);
  const needs = seoOn ? seoNeeds(issues) : {};
  const summary = ["excerpt", "summary"].find((n) => n in fields);
  const fills: Record<string, Lang[]> = {};
  const add = (name: string | undefined, langs: Lang[]) => {
    if (name) fills[name] = [...new Set([...(fills[name] ?? []), ...langs])];
  };
  for (const i of issues) {
    if (i.code === "missing_title") add("title", [i.lang as Lang]);
    // Simple pages have no summary: for them "no description" means "no text".
    if (i.code === "missing_description") add(summary ?? "body", [i.lang as Lang]);
    if (i.code === "missing_translation") add("body", [i.lang as Lang]);
    if (i.code === "thin_content") add("body", LANGS);
  }
  return {
    id,
    title,
    steps: Object.values(fills).reduce((n, l) => n + l.length, 0) + Object.keys(needs).length,
    manual: [],
    run: async (t) => {
      const { item } = await api<{ item: Row }>(`admin/${resource}/${rowId}`, { signal: t.w.signal });
      const k = worker(resource, fields, item, t);
      for (const n of ["title", summary, "body"]) if (n && fills[n]) await k.fill(n, fills[n]);
      await Promise.all((Object.keys(needs) as Lang[]).map((l) => k.seo(l, needs[l])));
    },
  };
}

export type PageText = { key: string } & Record<Lang, string>;

/** Clears the warnings of a main page, whose title and description are website texts (meta.<page>.title / .description). */
export function pageJob(id: string, title: string, page: { key: string; path: string }, texts: Record<string, PageText>, keywords: Partial<Record<Lang, string>>, issues: Issue[]): Job {
  const needs = seoNeeds(issues);
  for (const i of issues) if (i.code === "missing_title") needs[i.lang as Lang] = { ...needs[i.lang as Lang], title: true };
  const tKey = `meta.${page.key}.title`;
  const dKey = `meta.${page.key}.description`;
  // The site adds " — PSIPROD" to every title but the home page's.
  const titleMax = page.key === "home" ? TITLE_MAX : TITLE_MAX - " — PSIPROD".length;
  return {
    id,
    title,
    steps: Object.keys(needs).length,
    manual: [],
    run: async (t) => {
      await Promise.all(
        (Object.keys(needs) as Lang[]).map(async (lang) => {
          const before = (key: string) => texts[key]?.[lang] ?? "";
          const other = SOURCES.map((l) => [texts[tKey]?.[l], texts[dKey]?.[l]].filter(Boolean).join("\n")).find(Boolean) ?? "";
          const s = await writeSeo({ lang, resource: "website_page", titleMax, current: [before(tKey), before(dKey)].filter(Boolean).join("\n") || other, context: { page: title, url: `/${lang}${page.path}`, site_keywords: keywords[lang] || "" } }, t.w);
          if (needs[lang]?.title && s.title) t.push({ key: tKey, label: "Meta title", lang, before: before(tKey), after: s.title, max: titleMax });
          if (needs[lang]?.description && s.description) t.push({ key: dKey, label: "Meta description", lang, before: before(dKey), after: s.description, max: DESC_MAX });
          t.step();
        }),
      );
    },
  };
}
