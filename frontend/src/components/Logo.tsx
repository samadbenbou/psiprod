import { useId } from "react";
import { WORDMARK, TAGLINE } from "./logoPaths";

/** The circular PSIPROD mark (gradient circle, ring and three bars). */
function MarkShapes({ mono = false }: { mono?: boolean }) {
  const id = useId().replace(/:/g, "");
  return (
    <>
      {!mono && (
        <defs>
          <linearGradient id={`g1${id}`} x1="0" y1="0.75" x2="1" y2="0.35">
            <stop offset="0" stopColor="#ED2123" />
            <stop offset="0.38" stopColor="#E2302B" />
            <stop offset="0.72" stopColor="#4A2C6B" />
            <stop offset="1" stopColor="#233C84" />
          </linearGradient>
          <radialGradient id={`g2${id}`} cx="0.32" cy="0.05" r="0.6">
            <stop offset="0" stopColor="#F58220" stopOpacity="0.95" />
            <stop offset="1" stopColor="#F58220" stopOpacity="0" />
          </radialGradient>
        </defs>
      )}
      <circle r="100" fill={mono ? "#ED2123" : `url(#g1${id})`} />
      {!mono && <circle r="100" fill={`url(#g2${id})`} />}
      <circle r="68.5" fill="none" stroke="#fff" strokeWidth="9" />
      <rect x="-4.35" y="-28.8" width="8.7" height="66" rx="4.35" fill="#fff" />
      <rect x="-31.45" y="-28.8" width="8.7" height="35.1" rx="4.35" fill="#fff" />
      <rect x="22.75" y="-28.8" width="8.7" height="35.1" rx="4.35" fill="#fff" />
    </>
  );
}

export function LogoMark({ className = "", mono = false }: { className?: string; mono?: boolean }) {
  return (
    <svg viewBox="-100 -100 200 200" className={className} aria-hidden="true">
      <MarkShapes mono={mono} />
    </svg>
  );
}

/** Full PSIPROD logo; the wordmark uses currentColor. */
export function Logo({ className = "", tagline = true }: { className?: string; tagline?: boolean }) {
  return (
    <svg viewBox="285 236 269 66.24" className={className} role="img" aria-label="PSIPROD Media Agency">
      <g transform="translate(318.12 269.12) scale(0.3312)">
        <MarkShapes />
      </g>
      <g fill="currentColor">
        {WORDMARK.map((d, i) => (
          <path key={i} d={d} />
        ))}
        {tagline && TAGLINE.map((d, i) => <path key={`t${i}`} d={d} />)}
      </g>
    </svg>
  );
}

/** Wordmark only (giant footer signature). */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="362 250 192 21.4" className={className} aria-hidden="true">
      <g fill="currentColor">
        {WORDMARK.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </svg>
  );
}
