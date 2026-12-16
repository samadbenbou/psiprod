import { cn } from "../lib/utils";
import { LogoMark } from "./Logo";

/** Image, or a branded placeholder when no image has been uploaded yet. */
export function Cover({ src, title, className = "", imgClassName = "" }: { src?: string; title: string; className?: string; imgClassName?: string }) {
  if (src) {
    return <img src={src} alt={title} loading="lazy" className={cn("h-full w-full object-cover", imgClassName, className)} />;
  }
  const initials = title
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <div className={cn("relative grid h-full w-full place-items-center overflow-hidden bg-[radial-gradient(120%_90%_at_10%_0%,rgba(237,33,35,0.55),transparent_55%),linear-gradient(160deg,#1c1d20,#0b0b0c)]", className)} aria-label={title} role="img">
      <LogoMark className="absolute -bottom-[18%] -end-[18%] h-[70%] w-[70%] opacity-[0.12]" mono />
      <span className="display text-[clamp(3rem,9vw,7rem)] text-white/90" dir="ltr">{initials}</span>
    </div>
  );
}
