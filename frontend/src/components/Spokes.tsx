import { cn } from "../lib/utils";

/** The loading icon of the apps and the admin: eight lines, as on an iPhone, in the color of the text around it. */
export function Spokes({ className, still = false }: { className?: string; still?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={cn(!still && "animate-[spin_0.9s_steps(8)_infinite]", className)} aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <line key={i} x1="12" y1="2.5" x2="12" y2="7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" opacity={0.2 + (0.8 * (i + 1)) / 8} transform={`rotate(${i * 45} 12 12)`} />
      ))}
    </svg>
  );
}
