/** The API sends UTC times without a zone ("2026-12-22 21:35:52"). */
export function utcDate(s: string) {
  return new Date(/[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : `${s.replace(" ", "T")}Z`);
}

/** Compact list time: time today, "12 Dec" this year, full date otherwise. */
export function formatTime(s: string, locale: string) {
  const d = utcDate(s);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString(locale, { day: "numeric", month: "short", ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
}

export function formatFull(s: string, locale: string) {
  const d = utcDate(s);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
}

export function formatBytes(n: number) {
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export const splitList = (s: string) => s.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
export const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z0-9-]{2,}$/i;

const pad = (n: number) => String(n).padStart(2, "0");
/** Local wall time for <input type="datetime-local">. */
export const localInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] || c);
export const textToHtml = (s: string) => s.split(/\n/).map((l) => `<div>${escapeHtml(l) || "<br>"}</div>`).join("");
