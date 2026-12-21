import { useCallback, useEffect, useRef, useState } from "react";

const FRAME_STYLE = `html,body{margin:0;padding:0;background:#fff;color:#111;font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;overflow-wrap:anywhere;word-break:break-word}img{max-width:100%;height:auto}table{max-width:100%!important}pre{white-space:pre-wrap}a{color:#c8161a}blockquote{margin:0 0 0 .8em;padding-left:.8em;border-left:2px solid #e5e5e5}`;

/**
 * Renders an HTML email inside a sandboxed iframe (scripts never run) on a white background,
 * and grows the iframe to fit the content. `allow-same-origin` only lets the parent measure it.
 */
export function HtmlBody({ html }: { html: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(160);

  const measure = useCallback(() => {
    const doc = ref.current?.contentDocument;
    if (doc?.documentElement) setHeight(Math.max(60, doc.documentElement.scrollHeight));
  }, []);

  const srcDoc = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><base target="_blank"><style>${FRAME_STYLE}</style></head><body>${html}</body></html>`;

  useEffect(() => {
    measure();
    const timers = [300, 1000, 2500].map((ms) => window.setTimeout(measure, ms));
    window.addEventListener("resize", measure);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener("resize", measure);
    };
  }, [srcDoc, measure]);

  return (
    <iframe
      ref={ref}
      title="Email content"
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      srcDoc={srcDoc}
      onLoad={measure}
      className="block w-full border-0 bg-white"
      style={{ height }}
    />
  );
}
