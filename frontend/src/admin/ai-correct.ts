/**
 * Long texts and "correct everything" for the AI writer (POST /api/admin/ai).
 *
 * The free AI service limits the requests, so a long text is cut at its headings / paragraphs, the parts
 * are sent one after the other, and a "busy" answer is waited for and sent again. Runs in the browser, so no
 * server function has to stay open for minutes.
 */
import { ApiError, api } from "../lib/api";
import type { Lang } from "../lib/types";

export type AiSeo = { title: string; description: string; keywords: string };
export type AiAnswer = { text?: string; translations?: Partial<Record<Lang, string>>; seo?: AiSeo };

/** Characters per request: short parts come back faster and are corrected more faithfully. */
export const PART_CHARS = 4500;
const MAX_TRIES = 8;

export type Waiter = { signal: AbortSignal; onWait?: (seconds: number) => void; slots?: Slots };

/** At most `size` requests at the same time. */
export class Slots {
  private busy = 0;
  private queue: (() => void)[] = [];
  constructor(private size: number) {}
  async use<T>(job: () => Promise<T>): Promise<T> {
    if (this.busy >= this.size) await new Promise<void>((go) => this.queue.push(go));
    else this.busy++;
    try {
      return await job();
    } finally {
      // The place goes straight to the next one in the queue.
      const next = this.queue.shift();
      if (next) next();
      else this.busy--;
    }
  }
}

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const stop = () => {
      window.clearTimeout(t);
      reject(new DOMException("Stopped", "AbortError"));
    };
    const t = window.setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
  });

/** One AI request about a text (see api/_lib/ai.js). */
export const askAi = (json: Record<string, unknown>, w: Waiter) => {
  const ask = () => patiently<AiAnswer>("admin/ai", json, w);
  return w.slots ? w.slots.use(ask) : ask();
};

/** Sends an AI request; waits and tries again while the service asks to slow down. */
export async function patiently<T>(path: string, json: Record<string, unknown>, { signal, onWait }: Waiter): Promise<T> {
  for (let i = 1; ; i++) {
    signal.throwIfAborted();
    try {
      return await api<T>(path, { method: "POST", json, signal });
    } catch (e) {
      const code = e instanceof ApiError ? String(e.data?.error || "") : "";
      if ((code !== "ai_busy" && code !== "too_many_requests") || i >= MAX_TRIES) throw e;
      const s = Math.min(90, Math.max(3, Number((e as ApiError).data?.retry_after) || 20)) + 1;
      onWait?.(s);
      await pause(s * 1000, signal);
      onWait?.(0);
    }
  }
}

/** Cuts a text at its "## " headings, then at empty lines, into parts of at most `max` characters when possible. */
export function splitText(text: string, max = PART_CHARS): string[] {
  const parts: string[] = [];
  let cur = "";
  const add = (block: string) => {
    if (cur && cur.length + block.length + 2 > max) {
      parts.push(cur);
      cur = "";
    }
    cur = cur ? `${cur}\n\n${block}` : block;
  };
  for (const section of text.replace(/\r\n/g, "\n").trim().split(/\n+(?=## )/)) {
    if (section.length <= max) add(section.trim());
    else section.split(/\n{2,}/).forEach((p) => p.trim() && add(p.trim()));
  }
  if (cur) parts.push(cur);
  return parts;
}

const links = (s: string) => [...s.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]).sort().join(" ");
const marks = (s: string) => (s.match(/^(#{2,3} |- |\d+\. )/gm) ?? []).map((m) => m.replace(/\d+/, "1")).join("");

/** A correction must keep the links, headings, lists and about the same length; otherwise the AI rewrote or lost something. */
export function sameShape(before: string, after: string): boolean {
  const b = before.trim().length;
  const a = after.trim().length;
  const slack = Math.max(12, b * 0.2);
  return a > 0 && Math.abs(a - b) <= slack && links(before) === links(after) && marks(before) === marks(after);
}

/** Corrects one text. Parts that come back damaged keep their original wording and are counted in `kept`. */
export async function correctText(value: string, base: { field: string; label: string; lang: Lang; resource?: string }, w: Waiter & { onPart?: () => void }): Promise<{ text: string; kept: number }> {
  const parts = splitText(value);
  const out: string[] = [];
  let kept = 0;
  for (const p of parts) {
    let r = "";
    try {
      r = (await askAi({ ...base, action: "fix", value: p, part: parts.length > 1 }, w)).text ?? "";
    } catch (e) {
      // This part alone was refused or cut: keep it. Anything else (quota, key, network) stops the work.
      if (!(e instanceof ApiError) || !["ai_too_long", "ai_failed", "ai_refused"].includes(String(e.data?.error))) throw e;
    }
    if (sameShape(p, r)) out.push(r);
    else {
      kept++;
      out.push(p);
    }
    w.onPart?.();
  }
  return { text: out.join("\n\n"), kept };
}

/** Improves or translates a long text part by part. */
export async function runInParts(json: Record<string, unknown> & { value: string }, w: Waiter): Promise<AiAnswer> {
  const parts = splitText(json.value);
  if (json.action === "translate") {
    const translations: Partial<Record<Lang, string>> = {};
    for (const l of json.langs as Lang[]) {
      const out: string[] = [];
      for (const p of parts) out.push((await askAi({ ...json, value: p, langs: [l], part: parts.length > 1 }, w)).translations?.[l] ?? "");
      translations[l] = out.join("\n\n");
    }
    return { translations };
  }
  const out: string[] = [];
  for (const p of parts) out.push((await askAi({ ...json, value: p, part: parts.length > 1 }, w)).text ?? "");
  return { text: out.join("\n\n") };
}
