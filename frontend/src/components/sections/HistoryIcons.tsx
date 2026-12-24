import type { ReactNode } from "react";

/* Icons of the history: lines in the text color, one part filled in red (or --accent). */

const accent = { fill: "var(--accent, var(--color-brand))" };

const HISTORY_ICONS: Record<string, ReactNode> = {
  music: (
    <>
      <circle cx="17" cy="47" r="8" style={accent} />
      <circle cx="43" cy="41" r="8" style={accent} />
      <path d="M25 47V17l26-7v31M25 28l26-7" />
    </>
  ),
  motion: (
    <>
      <rect x="7" y="9" width="50" height="35" rx="6" />
      <path d="M27 18.5v16l14-8z" style={accent} />
      <path d="M7 54h50" />
      <circle cx="24" cy="54" r="4.5" style={accent} />
    </>
  ),
  web: (
    <>
      <path d="M33 47H12a5 5 0 0 1-5-5V15a5 5 0 0 1 5-5h34a5 5 0 0 1 5 5v7M7 21h44M14 15.5h.1M20 15.5h.1" />
      <rect x="36" y="26" width="21" height="32" rx="4.5" style={accent} />
      <path d="M44 52h5" />
    </>
  ),
  stage: (
    <>
      <path d="M20 19 9 46h22zM44 19 33 46h22z" style={accent} stroke="none" />
      <path d="M7 9h50M20 9v10M44 9v10M15 19h10M39 19h10M7 54h50M13 46h38v8H13z" />
    </>
  ),
  globe: (
    <>
      <circle cx="30" cy="34" r="23" />
      <ellipse cx="30" cy="34" rx="10" ry="23" />
      <path d="M7 34h46" />
      <circle cx="48" cy="16" r="9" style={accent} />
    </>
  ),
  award: (
    <>
      <path d="M20 14h-9v4a10 10 0 0 0 10 10M44 14h9v4a10 10 0 0 1-10 10" />
      <path d="M20 8h24v18a12 12 0 0 1-24 0z" style={accent} />
      <path d="M32 38v9M25 47h14v9H25zM19 56h26" />
    </>
  ),
  campaign: (
    <>
      <path d="M20 39l4 15h8l-4-12" />
      <path d="M8 25v14h10l25 12V13L18 25z" style={accent} />
      <path d="M18 25v14M50 25a9 9 0 0 1 0 14" />
    </>
  ),
  star: (
    <>
      <path d="M15 15h34v34H15z" />
      <path d="M32 8l24 24-24 24L8 32z" />
      <circle cx="32" cy="32" r="8" style={accent} />
    </>
  ),
  place: (
    <>
      <path d="M32 58C19 44 12 35 12 26a20 20 0 0 1 40 0c0 9-7 18-20 32z" />
      <path d="M24 36V26a8 8 0 0 1 16 0v10z" style={accent} />
    </>
  ),
  camera: (
    <>
      <path d="M12 18h9l4-7h14l4 7h9a5 5 0 0 1 5 5v25a5 5 0 0 1-5 5H12a5 5 0 0 1-5-5V23a5 5 0 0 1 5-5z" />
      <circle cx="32" cy="35" r="10" style={accent} />
    </>
  ),
};

export const HISTORY_ICON_NAMES = Object.keys(HISTORY_ICONS);

export function HistoryIcon({ name, className = "" }: { name?: string; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {HISTORY_ICONS[name || ""] ?? HISTORY_ICONS.star}
    </svg>
  );
}
