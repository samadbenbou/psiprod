import { cn } from "../lib/utils";

/** Falls off like a blurred disc, without the blur filter (slow in Safari). */
const FALLOFF = [1, 0.96, 0.83, 0.64, 0.43, 0.25, 0.12, 0.05, 0.016, 0.004, 0];

const stops = (rgb: string, scale: number[]) => scale.map((v, i) => `rgb(${rgb} / calc(var(--glow, 0.2) * ${v})) ${i * 10}%`).join(", ");

/** Reaches further, still without a visible end. */
const WIDE_FALLOFF = [1, 0.976, 0.905, 0.794, 0.655, 0.5, 0.345, 0.206, 0.095, 0.024, 0];

const gradient = (rgb: string, falloff = FALLOFF) => `radial-gradient(closest-side, ${stops(rgb, falloff)})`;

const RED_GLOW = gradient("237 33 35");
const WIDE_RED_GLOW = gradient("237 33 35", WIDE_FALLOFF);
export const ORANGE_GLOW = gradient("245 130 32");

/** Soft light behind a section. Position and size come from className; [--glow:0.2] is its strength at the center. */
export function Glow({ className = "", image = RED_GLOW }: { className?: string; image?: string }) {
  return <div aria-hidden="true" className={cn("pointer-events-none absolute", className)} style={{ backgroundImage: image }} />;
}

/** Smooth ramp from the page color to nothing (no visible start or end). */
const ramp = (to: string) =>
  `linear-gradient(${to}, ${[1, 0.94, 0.78, 0.5, 0.22, 0.06, 0].map((v, i, a) => `rgb(11 11 12 / ${v}) ${Math.round((i / (a.length - 1)) * 100)}%`).join(", ")})`;

/**
 * Light that comes from the top corner of a section and dies out exactly at its bottom, whatever its
 * height, so that no line shows where the next section starts.
 */
export function TopGlow({ className = "[--glow:0.27]" }: { className?: string }) {
  return (
    <>
      <Glow image={WIDE_RED_GLOW} className={cn("-top-full end-[-450px] h-[200%] w-[1000px] lg:end-[-640px] lg:w-[1560px]", className)} />
      <EdgeFade side="top" />
    </>
  );
}

/** Phones: softens the light just before the browser's own bar, which is a flat color. */
export function EdgeFade({ side }: { side: "top" | "bottom" }) {
  return (
    <div
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-x-0 h-[64px] lg:hidden", side === "top" ? "top-0" : "bottom-0")}
      style={{ backgroundImage: ramp(side === "top" ? "to bottom" : "to top") }}
    />
  );
}
