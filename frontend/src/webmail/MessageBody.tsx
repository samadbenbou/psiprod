import { useCallback, useEffect, useRef, useState } from "react";
import { FRAME_READY } from "../lib/swipe-back";
import { cn } from "../lib/utils";
import { useDark } from "../suite/theme";
import { darken } from "./darken";
import { detectDates, type FoundDate } from "./dates";
import { useT } from "./strings";

const FRAME_STYLE = `html,body{margin:0;padding:0;background:#fff;color:#111;font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;overflow-wrap:anywhere;word-break:break-word}body{padding:16px}img{max-width:100%;height:auto}table{max-width:100%!important}pre{white-space:pre-wrap}a{color:#c8161a}blockquote{margin:0 0 0 .8em;padding-left:.8em;border-left:2px solid #e5e5e5}mark[data-date]{background:#fde3e3;color:inherit;border-bottom:1px dashed #ed2123;cursor:pointer}`;
/** Same colours as the panel around the message (html.admin-dark in styles.css). */
const FRAME_DARK = "html{color-scheme:dark}html,body{background:#17181b;color:#ececee}a{color:#ff6b6d}blockquote{border-left-color:#3a3b42}mark[data-date]{background:#5a1a1c}";

/** Wraps the dates found in the text of the frame; a click on one calls `onDate`. */
function markDates(doc: Document, base: Date, onDate: (d: FoundDate) => void) {
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    const n = walker.currentNode as Text;
    if (n.data.trim().length > 3 && !n.parentElement?.closest("a,style,script,mark")) nodes.push(n);
  }
  for (const node of nodes.slice(0, 2000)) {
    for (const d of detectDates(node.data, base).reverse()) {
      const hit = node.splitText(d.index);
      hit.splitText(d.length);
      const mark = doc.createElement("mark");
      mark.dataset.date = d.date;
      hit.replaceWith(mark);
      mark.append(hit);
      mark.addEventListener("click", () => onDate(d));
    }
  }
}

/**
 * Renders an HTML email inside a sandboxed iframe (scripts never run) and grows the iframe to fit the content. `allow-same-origin` only lets the parent measure it, mark dates and adapt the
 * colours to dark mode, which the reader can switch off for one message.
 */
export function HtmlBody({ html, base, title, onDate }: { html: string; base: Date; title: string; onDate: (d: FoundDate) => void }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const t = useT();
  const darkMode = useDark();
  const [original, setOriginal] = useState(false);
  const dark = darkMode && !original;
  const [height, setHeight] = useState(160);
  const cb = useRef(onDate);
  cb.current = onDate;
  const at = base.getTime();

  const measure = useCallback(() => {
    const doc = ref.current?.contentDocument;
    if (doc?.body) setHeight(Math.max(60, doc.body.scrollHeight));
  }, []);
  const ready = useCallback(() => {
    const doc = ref.current?.contentDocument;
    if (doc?.body && !doc.body.dataset.dates) {
      doc.body.dataset.dates = "1";
      if (dark) darken(doc);
      markDates(doc, new Date(at), (d) => cb.current(d));
      ref.current?.dispatchEvent(new Event(FRAME_READY, { bubbles: true }));
    }
    measure();
  }, [measure, at, dark]);

  const srcDoc = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><base target="_blank"><style>${FRAME_STYLE}${dark ? FRAME_DARK : ""}</style></head><body>${html}</body></html>`;

  useEffect(() => {
    const timers = [300, 1000, 2500].map((ms) => window.setTimeout(measure, ms));
    window.addEventListener("resize", measure);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener("resize", measure);
    };
  }, [srcDoc, measure]);

  return (
    <>
    <div className="relative">
    <iframe
      key={String(dark)}
      ref={ref}
      title={title}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      srcDoc={srcDoc}
      onLoad={ready}
      className={cn("block w-full rounded-xl border-0", dark ? "bg-surface" : "bg-white")}
      style={{ height }}
    />
    {/* Safari tells the page nothing about a finger on the frame: its sides stay free for the swipe back. */}
    {["start-0", "end-0"].map((side) => <span key={side} aria-hidden="true" className={cn("absolute inset-y-0 w-5 [@media(hover:hover)]:hidden", side)} />)}
    </div>
    {darkMode && <button type="button" onClick={() => setOriginal(!original)} className="mt-2 text-xs text-fg/60 underline-offset-2 hover:text-fg hover:underline">{t(original ? "Show in dark colors" : "Show original colors")}</button>}
    </>
  );
}

/** Plain-text message with its dates highlighted. */
export function TextBody({ text, base, onDate, label }: { text: string; base: Date; onDate: (d: FoundDate) => void; label: string }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const d of detectDates(text, base)) {
    parts.push(
      text.slice(last, d.index),
      <button key={d.index} type="button" title={label} onClick={() => onDate(d)} className="border-b border-dashed border-brand bg-brand/15 px-0.5 text-start hover:bg-brand/30">
        {text.slice(d.index, d.index + d.length)}
      </button>,
    );
    last = d.index + d.length;
  }
  parts.push(text.slice(last));
  return <div className="whitespace-pre-wrap break-words text-sm leading-relaxed" dir="auto">{parts}</div>;
}
