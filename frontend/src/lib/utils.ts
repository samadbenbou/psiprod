export function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

/** Look of a menu line in the admin, Mail and Calendar: a round red frame under the pointer, a stronger one when selected. */
export const menuLine = (active?: boolean) =>
  cn("rounded-full transition-colors", active ? "bg-brand/15 font-medium text-fg dark:bg-brand/30" : "text-fg/65 hover:bg-brand/10 hover:text-fg dark:hover:bg-brand/20");

export function paragraphs(text: string | undefined | null): string[] {
  return (text || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

export function lines(text: string | undefined | null): string[] {
  return (text || "").split(/\n/).map((p) => p.trim()).filter(Boolean);
}

/** Turn a YouTube / Vimeo / mp4 URL into something we can embed. */
export function videoEmbed(url: string): { type: "iframe" | "video"; src: string } | null {
  if (!url) return null;
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/);
  if (yt) return { type: "iframe", src: `https://www.youtube-nocookie.com/embed/${yt[1]}?autoplay=1&rel=0` };
  const vm = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vm) return { type: "iframe", src: `https://player.vimeo.com/video/${vm[1]}?autoplay=1` };
  if (/\.(mp4|webm)(\?|$)/i.test(url) || url.startsWith("/uploads/") || url.startsWith("/media/")) return { type: "video", src: url };
  return null;
}

export const isTouch = () => typeof window !== "undefined" && !window.matchMedia("(pointer: fine)").matches;
export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Words of a text whose words are animated one by one. Tanween is written before its alif: after it, WebKit takes
 * the word from another font and draws it higher than its neighbours. For display only, not for screen readers.
 */
export const wordsOf = (text: string) => text.replace(/\u0627\u064B/g, "\u064B\u0627").split(/\s+/).filter(Boolean);

/**
 * Phones and tablets. Effects tied to the scroll position run in JavaScript on every frame, which iPhone Safari
 * cannot keep up with, so they are left out there. Never changes while the page is open.
 */
export const IS_TOUCH = typeof window !== "undefined" && window.matchMedia("(hover: none) and (pointer: coarse)").matches;

export const pad2 = (n: number) => String(n).padStart(2, "0");

export type TextBlock = { type: "h"; text: string } | { type: "p"; text: string } | { type: "ul"; items: string[] };

/** Very small markup used by editable pages: "## Heading", "- item", blank line = new paragraph. */
export function textBlocks(text: string | undefined | null): TextBlock[] {
  const out: TextBlock[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ type: "p", text: para.join(" ") });
    para = [];
  };
  for (const raw of (text || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    if (line.startsWith("#")) {
      flush();
      out.push({ type: "h", text: line.replace(/^#+\s*/, "") });
    } else if (/^[-•*]\s+/.test(line)) {
      flush();
      const item = line.replace(/^[-•*]\s+/, "");
      const last = out[out.length - 1];
      if (last && last.type === "ul") last.items.push(item);
      else out.push({ type: "ul", items: [item] });
    } else {
      para.push(line);
    }
  }
  flush();
  return out;
}

export function formatDate(date: string | null | undefined, lang: string) {
  if (!date) return "";
  const d = new Date(`${date.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  const locale = lang === "ar" ? "ar-MA" : lang === "fr" ? "fr-FR" : "en-GB";
  return d.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });
}

/** Turn plain e-mail addresses in a text into mailto links (returns React-friendly parts). */
export function splitEmails(text: string): { text: string; email?: boolean }[] {
  const parts: { text: string; email?: boolean }[] = [];
  const re = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    parts.push({ text: m[0], email: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

/** Phones: the "Create" button, always at the bottom of the screen, above the tab bar of the app. */
export const createPlace = "create-button fixed inset-x-0 bottom-[calc(var(--app-tabs,env(safe-area-inset-bottom,0px))+14px)] z-20 mx-auto w-fit lg:hidden";
export const createPill = "flex h-12 items-center gap-2 rounded-full bg-brand pe-6 ps-5 text-[15px] font-semibold text-white shadow-lg shadow-ink/30 active:bg-brand-600";
