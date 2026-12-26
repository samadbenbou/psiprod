import { isNative } from "../lib/app-mode";
import { escapeHtml, textToHtml } from "./format";

/** The Android app cannot print, and the Mac app only prints the whole window. */
export const CAN_PRINT = !isNative && !(window as unknown as { webkit?: { messageHandlers?: { print?: unknown } } }).webkit?.messageHandlers?.print;

type Printed = { from: string; to: string; date: string; html: string | null; text: string };

/** Prints messages from a frame of their own, where scripts never run, as when they are read. */
export function printMessages(subject: string, dir: string, list: Printed[]) {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-same-origin allow-modals");
  frame.setAttribute("aria-hidden", "true");
  // iPhones print nothing from a frame that is not displayed.
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:800px;height:1000px;border:0";
  frame.srcdoc = `<!doctype html><html dir="${dir}"><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title><style>body{margin:0;font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:#111;background:#fff}h1{font-size:20px}header{margin:20px 0 12px;padding-top:12px;border-top:1px solid #ccc;font-size:12px;color:#444}img,table{max-width:100%!important}img{height:auto}</style></head><body><h1 dir="auto">${escapeHtml(subject)}</h1>${list
    .map((m) => `<header><b>${escapeHtml(m.from)}</b><br>${escapeHtml(m.to)}<br>${escapeHtml(m.date)}</header><div dir="auto">${m.html ?? textToHtml(m.text)}</div>`)
    .join("")}</body></html>`;
  frame.onload = () => {
    const done = () => window.setTimeout(() => frame.remove(), 1000);
    frame.contentWindow?.addEventListener("afterprint", done);
    // Where the event does not come, the frame leaves later.
    window.setTimeout(() => frame.remove(), 10 * 60_000);
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
  };
  document.body.append(frame);
}
