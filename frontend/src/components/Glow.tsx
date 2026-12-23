import { cn } from "../lib/utils";

/** Falls off like a blurred disc, without the blur filter (slow in Safari). */
const FALLOFF = [1, 0.96, 0.83, 0.64, 0.43, 0.25, 0.12, 0.05, 0.016, 0.004, 0];

const stops = (rgb: string, scale: number[]) => scale.map((v, i) => `rgb(${rgb} / calc(var(--glow, 0.2) * ${v})) ${i * 10}%`).join(", ");

const gradient = (rgb: string) => `radial-gradient(closest-side, ${stops(rgb, FALLOFF)})`;

const RED_GLOW = gradient("237 33 35");
export const ORANGE_GLOW = gradient("245 130 32");

/** Soft light behind a section. Position and size come from className; [--glow:0.2] is its strength at the center. */
export function Glow({ className = "", image = RED_GLOW }: { className?: string; image?: string }) {
  return <div aria-hidden="true" className={cn("pointer-events-none absolute", className)} style={{ backgroundImage: image }} />;
}

/** Smooth ramp from the page color to nothing (no visible start or end). */
const ramp = (to: string) =>
  `linear-gradient(${to}, ${[1, 0.94, 0.78, 0.5, 0.22, 0.06, 0].map((v, i, a) => `rgb(11 11 12 / ${v}) ${Math.round((i / (a.length - 1)) * 100)}%`).join(", ")})`;

/**
 * Goes over a Glow and under the content: brings the light back to the page color at the top and
 * bottom edges, so that no line shows where the section, or the screen, ends.
 */
export function GlowFade({ top = true }: { top?: boolean }) {
  return (
    <>
      {top && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[min(35%,220px)]" style={{ backgroundImage: ramp("to bottom") }} />}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[min(50%,320px)]" style={{ backgroundImage: ramp("to top") }} />
    </>
  );
}
