/** Readability check of a styled code: logo damage, colours, quiet zone, eye shapes, density. */
import { colorWarnings, type QrStyle, type RenderResult } from "./render";

export type Issue = { tone: "error" | "warn" | "info"; text: string; vars?: Record<string, string | number> };
export type Quality = { level: "excellent" | "good" | "check" | "bad"; label: string; issues: Issue[] };

export function assess(r: RenderResult, s: QrStyle): Quality {
  const issues: Issue[] = [];
  if (r.damage > 1) issues.push({ tone: "error", text: "Le logo cache trop de modules : le code ne sera pas lisible. Réduisez le logo ou choisissez une correction plus élevée." });
  else if (r.damage > 0.75) issues.push({ tone: "warn", text: "Le logo utilise {n} % de la capacité de correction : testez le code avant d'imprimer.", vars: { n: Math.round(r.damage * 100) } });
  for (const w of colorWarnings(s)) {
    if (w.code === "contrast") issues.push({ tone: "error", text: "Contraste insuffisant entre le code et le fond." });
    else if (w.code === "low") issues.push({ tone: "warn", text: "Contraste faible : préférez un code foncé sur un fond clair." });
    else issues.push({ tone: "warn", text: "Code clair sur fond foncé (inversé) : certains lecteurs ne le reconnaissent pas." });
  }
  if (s.margin < 2) issues.push({ tone: "warn", text: "Marge trop faible : gardez au moins 2 modules autour du code (4 idéalement)." });
  const roundBall = s.eyeBall === "circle" || s.eyeBall === "diamond";
  if (s.eyeBall === "diamond" || (roundBall && (s.eyeFrame === "square" || s.eyeFrame === "leaf")))
    issues.push({ tone: "info", text: "Cette combinaison d'yeux est moins bien reconnue par certains lecteurs : testez avec plusieurs téléphones." });
  if (s.dots === "diamond" || ((s.dots === "dots" || s.dots === "vbars" || s.dots === "hbars") && s.dotScale < 75))
    issues.push({ tone: "info", text: "Motif aéré : imprimez le code suffisamment grand." });
  if (r.code.version >= 15) issues.push({ tone: "warn", text: "Code très dense (version {v}) : raccourcissez le contenu ou utilisez un QR code dynamique.", vars: { v: r.code.version } });
  if (s.transparent) issues.push({ tone: "info", text: "Fond transparent : placez le code sur un fond clair et uni." });

  const level: Quality["level"] = issues.some((i) => i.tone === "error") ? "bad" : issues.some((i) => i.tone === "warn") ? "check" : issues.length ? "good" : "excellent";
  const label = { excellent: "Lisibilité excellente", good: "Bonne lisibilité", check: "À vérifier avant impression", bad: "Risque de non-lecture" }[level];
  return { level, label, issues };
}
