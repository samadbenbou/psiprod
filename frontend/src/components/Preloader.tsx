import { AnimatePresence, animate, motion } from "motion/react";
import { useEffect, useState } from "react";
import { LogoMark } from "./Logo";
import { IS_TOUCH, prefersReducedMotion } from "../lib/utils";

const EASE = [0.76, 0, 0.24, 1] as const;
/** Phones: the same movement, twice as short, so that the page is there sooner. */
const PACE = IS_TOUCH ? 0.5 : 1;

/** First-visit loader: counter + logo, then a two-layer curtain lifts. */
export function Preloader({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const [count, setCount] = useState(0);
  const [min, setMin] = useState(false);
  const [show, setShow] = useState(true);

  useEffect(() => {
    const reduced = prefersReducedMotion();
    // Phones: the loader leaves as soon as the logo has been seen.
    const seconds = reduced ? 0.2 : IS_TOUCH ? 0.6 : 1.4;
    const t = setTimeout(() => setMin(true), reduced ? 200 : seconds * 1000 + 100);
    const c = animate(0, 86, { duration: seconds, ease: "easeOut", onUpdate: (v) => setCount(Math.round(v)) });
    return () => {
      clearTimeout(t);
      c.stop();
    };
  }, []);

  useEffect(() => {
    if (!ready || !min) return;
    const c = animate(count, 100, {
      duration: 0.5 * PACE,
      ease: "easeOut",
      onUpdate: (v) => setCount(Math.round(v)),
      onComplete: () => setTimeout(() => setShow(false), 150 * PACE),
    });
    return () => c.stop();
  }, [ready, min]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <AnimatePresence onExitComplete={onDone}>
      {show && (
        <motion.div key="pre" className="fixed inset-0 z-[150]" exit={{ pointerEvents: "none" }} transition={{ duration: 1.2 * PACE }}>
          <motion.div className="absolute inset-0 bg-brand" exit={{ y: "-100%" }} transition={{ duration: PACE, ease: EASE, delay: 0.15 * PACE }} />
          <motion.div
            className="absolute inset-0 flex flex-col items-center justify-center bg-ink"
            exit={{ y: "-100%" }}
            transition={{ duration: PACE, ease: EASE }}
          >
            <motion.div
              initial={{ scale: 0.4, rotate: -120, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
            >
              <LogoMark className="h-20 w-20 sm:h-24 sm:w-24" />
            </motion.div>
            <div className="mt-8 overflow-hidden">
              <motion.p
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: 0.3 }}
                className="text-[11px] font-medium uppercase tracking-[0.6em] text-white/60"
                dir="ltr"
              >
                Media&nbsp;Agency
              </motion.p>
            </div>
            <div className="absolute bottom-6 end-6 font-bold leading-none tabular-nums text-white sm:bottom-10 sm:end-10" dir="ltr">
              <span className="text-[18vw] sm:text-[12vw] lg:text-[9vw]">{String(count).padStart(3, "0")}</span>
            </div>
            <div className="absolute bottom-0 start-0 h-1 bg-brand transition-[width] duration-200" style={{ width: `${count}%` }} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
