/**
 * Markup of blog articles (written in /admin → Blog → Article). Plain text with a few conventions:
 *
 *   ## Heading                 section heading (2 or more add a table of contents)
 *   ### Sub-heading            smaller heading inside a section
 *   - item                     bullet list
 *   1. step                    numbered list
 *   blank line                 new paragraph
 *   **words**                  bold
 *   [text](/fr/contact)        link to a page of the website (a path without a language, e.g. /contact,
 *                              gets the reader's language); opens in the same tab
 *   [text](https://…)          link to another website; opens in a new tab
 *
 *   ## FAQ                     questions & answers (also "## Questions fréquentes", "## الأسئلة الشائعة"…):
 *   ### Question?              each question is a "### " line (or a line starting with "Q: " / "س: "),
 *   Answer paragraph(s).       followed by its answer (an optional "R: " / "A: " / "ج: " prefix is removed).
 *                              The section ends at the next "## " heading. Google gets it as FAQPage data.
 *
 * Any other link target (javascript:, http://, mailto:, //host…) is shown as plain text.
 * Articles written before these conventions render exactly as before.
 */

export type ArticleBlock =
  | { type: "h2"; text: string }
  | { type: "h3"; text: string }
  | { type: "p"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "faq"; title: string; intro: ArticleBlock[]; items: FaqItem[] };

export type FaqItem = { q: string; a: ArticleBlock[] };

export type Inline =
  | { type: "text"; text: string }
  | { type: "bold"; text: string }
  | { type: "link"; text: string; href: string; external: boolean };

/** Headings that start a questions & answers section. */
export const FAQ_TITLE = /^(?:faq|f\.a\.q|questions? fréquentes|foire aux questions|frequently asked questions|الأسئلة الشائعة|أسئلة شائعة)/i;

const LINK = /\[([^[\]\n]+)\]\(([^()\s]+)\)/;
const BOLD = /\*\*(?=\S)([^*\n]*?\S)\*\*/;
const INLINE = new RegExp(`${LINK.source}|${BOLD.source}`, "g");

/** A link target the website accepts: a site path ("/…") or an https:// URL. Anything else: null. */
export function safeHref(url: string): { href: string; external: boolean } | null {
  if (/^\/(?![/\\])[^\s\\<>"'`]*$/.test(url)) return { href: url, external: false };
  if (/^https:\/\/[^\s\\<>"'`]+$/i.test(url)) {
    try {
      const u = new URL(url);
      if (u.protocol === "https:" && u.hostname && !u.username && !u.password) return { href: u.href, external: true };
    } catch {
      /* not a URL */
    }
  }
  return null;
}

/** Text with **bold** and [links](…) split into parts. */
export function inlineParts(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ type: "text", text: text.slice(last, at) });
    if (m[1] !== undefined) {
      const label = stripInline(m[1]);
      const target = safeHref(m[2]);
      out.push(target ? { type: "link", text: label, ...target } : { type: "text", text: label });
    } else {
      out.push({ type: "bold", text: m[3] });
    }
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ type: "text", text: text.slice(last) });
  return out;
}

/** Text without the inline markup (link labels and bold words kept). */
export function stripInline(text: string): string {
  return text.replace(new RegExp(LINK.source, "g"), "$1").replace(new RegExp(BOLD.source, "g"), "$1");
}

type RawBlock = ArticleBlock | { type: "q"; text: string };

/** Article text to blocks; the "## FAQ" section becomes a single "faq" block. */
export function articleBlocks(text: string | undefined | null): ArticleBlock[] {
  const raw: RawBlock[] = [];
  let para: string[] = [];
  let inFaq = false;
  const flush = () => {
    if (para.length) raw.push({ type: "p", text: para.join(" ") });
    para = [];
  };
  const listItem = (type: "ul" | "ol", item: string) => {
    flush();
    const prev = raw[raw.length - 1];
    if (prev && (prev.type === "ul" || prev.type === "ol") && prev.type === type) prev.items.push(item);
    else raw.push({ type, items: [item] });
  };
  for (const source of (text || "").split(/\r?\n/)) {
    const line = source.trim();
    if (!line) {
      flush();
      continue;
    }
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^(#+)\s*(.*)$/))) {
      flush();
      const level = m[1].length >= 3 ? "h3" : "h2";
      if (level === "h2") inFaq = FAQ_TITLE.test(m[2]);
      raw.push({ type: level, text: m[2] });
    } else if (/^[-•*]\s+/.test(line)) {
      listItem("ul", line.replace(/^[-•*]\s+/, ""));
    } else if (/^\d{1,2}[.)]\s+/.test(line)) {
      listItem("ol", line.replace(/^\d{1,2}[.)]\s+/, ""));
    } else if (inFaq && (m = line.match(/^(?:Q|س)\s?[:：]\s*(.+)$/))) {
      flush();
      raw.push({ type: "q", text: m[1] });
    } else if (inFaq && (m = line.match(/^(?:R|A|ج)\s?[:：]\s*(.+)$/))) {
      flush();
      para.push(m[1]);
    } else {
      para.push(line);
    }
  }
  flush();

  const out: ArticleBlock[] = [];
  let faq: Extract<ArticleBlock, { type: "faq" }> | null = null;
  let current: FaqItem | null = null;
  for (const b of raw) {
    if (b.type === "h2") {
      current = null;
      faq = FAQ_TITLE.test(b.text) ? { type: "faq", title: b.text, intro: [], items: [] } : null;
      out.push(faq ?? b);
    } else if (faq) {
      if (b.type === "h3" || b.type === "q") {
        current = { q: b.text, a: [] };
        faq.items.push(current);
      } else if (current) current.a.push(b);
      else faq.intro.push(b);
    } else {
      out.push(b.type === "q" ? { type: "p", text: b.text } : b);
    }
  }
  return out;
}
