import { useEffect, useState, type RefObject } from "react";
import { cn } from "../lib/utils";

/** Further than this from the end, the arrow is shown. */
const FAR_PX = 160;

/** Round arrow over a conversation that was scrolled up: back to the last message. Its parent is `relative`. */
export function ToLatest({ list, label, className }: { list: RefObject<HTMLElement | null>; label: string; className?: string }) {
  const [far, setFar] = useState(false);
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const read = () => setFar(el.scrollHeight - el.scrollTop - el.clientHeight > FAR_PX);
    read();
    el.addEventListener("scroll", read, { passive: true });
    return () => el.removeEventListener("scroll", read);
  }, [list]);
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-hidden={!far}
      tabIndex={far ? 0 : -1}
      onClick={() => list.current?.scrollTo({ top: list.current.scrollHeight, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}
      className={cn("absolute bottom-3 end-4 z-10 grid h-11 w-11 place-items-center rounded-full bg-brand text-white shadow-lg transition-[opacity,translate] duration-200", !far && "pointer-events-none translate-y-3 opacity-0", className)}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
        <path d="M12 5v14M6 13l6 6 6-6" />
      </svg>
    </button>
  );
}
