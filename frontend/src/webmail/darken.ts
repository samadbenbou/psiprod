/** Background of the message in dark mode (FRAME_DARK), as a lightness from 0 to 1. */
const PAGE = 0.1;
/** Background no colour can be judged against, such as a picture: the text on it keeps its colour. */
const UNKNOWN = -1;

type Hsla = [h: number, s: number, l: number, a: number];

function parse(css: string): Hsla | null {
  const n = /^rgba?\(([^)]+)\)$/.exec(css)?.[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  if (!n || n.length < 3 || n.some(Number.isNaN)) return null;
  const [r, g, b] = n.map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l, n[3] ?? 1];
}
const css = ([h, s, , a]: Hsla, l: number) => `hsl(${h.toFixed(1)} ${(s * 100).toFixed(1)}% ${(l * 100).toFixed(1)}% / ${a})`;

/**
 * Turns the light colours of an e-mail dark: light backgrounds become dark, and text that would then be hard to read
 * becomes light. Pictures, brand buttons and parts that are already dark stay as they were sent.
 */
export function darken(doc: Document) {
  const view = doc.defaultView;
  if (!view) return;
  const under = new Map<Element, number>([[doc.documentElement, PAGE], [doc.body, PAGE]]);
  const changes: [HTMLElement, string, string][] = [];
  // Everything is read before anything is written, so the page is laid out once.
  for (const el of [...doc.body.querySelectorAll<HTMLElement>("*")].slice(0, 8000)) {
    const style = view.getComputedStyle(el);
    let back = under.get(el.parentElement!) ?? PAGE;
    const bg = parse(style.backgroundColor);
    if (style.backgroundImage !== "none") back = UNKNOWN;
    else if (bg && bg[3] > 0.3) {
      back = bg[2];
      if (bg[2] > 0.6) {
        // White is the page itself; greys and tints stay a little apart from it.
        back = PAGE + (1 - bg[2]) * 0.6;
        changes.push([el, "background-color", css([bg[0], bg[1] * 0.5, 0, bg[3]], back)]);
      }
    }
    under.set(el, back);
    if (back === UNKNOWN) continue;
    const color = parse(style.color);
    if (color && back < 0.35 && color[2] < 0.62) changes.push([el, "color", css(color, Math.max(0.68, 0.95 - color[2] * 0.4))]);
    for (const side of ["top", "right", "bottom", "left"]) {
      if (style.getPropertyValue(`border-${side}-style`) === "none") continue;
      const line = parse(style.getPropertyValue(`border-${side}-color`));
      if (line && line[2] > 0.6 && back < 0.35) changes.push([el, `border-${side}-color`, css([line[0], line[1] * 0.5, 0, line[3]], 0.25)]);
    }
  }
  for (const [el, name, value] of changes) el.style.setProperty(name, value, "important");
}
