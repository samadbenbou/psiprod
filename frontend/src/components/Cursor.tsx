import { AnimatePresence, motion, useMotionValue, useSpring } from "motion/react";
import { useEffect, useState } from "react";
import { prefersReducedMotion } from "../lib/utils";

type State = { kind: "default" | "link" | "label"; label?: string };

/** Custom cursor: small dot, grows on links, shows a red label bubble over [data-cursor]. */
export function Cursor() {
  const [enabled, setEnabled] = useState(false);
  const [state, setState] = useState<State>({ kind: "default" });
  const [visible, setVisible] = useState(false);
  const x = useMotionValue(-100);
  const y = useMotionValue(-100);
  const sx = useSpring(x, { stiffness: 700, damping: 45, mass: 0.4 });
  const sy = useSpring(y, { stiffness: 700, damping: 45, mass: 0.4 });

  useEffect(() => {
    const fine = window.matchMedia("(pointer: fine)").matches;
    if (!fine || prefersReducedMotion()) return;
    setEnabled(true);
    document.documentElement.classList.add("has-cursor");
    const move = (e: PointerEvent) => {
      x.set(e.clientX);
      y.set(e.clientY);
      setVisible(true);
      const el = e.target as HTMLElement | null;
      const labelled = el?.closest<HTMLElement>("[data-cursor]");
      if (labelled) {
        setState((s) => (s.kind === "label" && s.label === labelled.dataset.cursor ? s : { kind: "label", label: labelled.dataset.cursor }));
        return;
      }
      const link = el?.closest("a, button, [role=button], label, select");
      setState((s) => (link ? (s.kind === "link" ? s : { kind: "link" }) : s.kind === "default" ? s : { kind: "default" }));
    };
    const leave = () => setVisible(false);
    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", leave);
      document.documentElement.classList.remove("has-cursor");
    };
  }, [x, y]);

  if (!enabled) return null;
  const size = state.kind === "label" ? 104 : state.kind === "link" ? 56 : 12;
  return (
    <motion.div
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-[200]"
      style={{ x: sx, y: sy, opacity: visible ? 1 : 0 }}
    >
      <motion.div
        className={`flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full ${
          state.kind === "label" ? "bg-brand" : state.kind === "link" ? "border border-white bg-white/10 mix-blend-difference" : "bg-white mix-blend-difference"
        }`}
        animate={{ width: size, height: size }}
        transition={{ type: "spring", stiffness: 400, damping: 30 }}
      >
        <AnimatePresence>
          {state.kind === "label" && (
            <motion.span
              key={state.label}
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.6 }}
              className="text-[13px] font-semibold uppercase tracking-wider text-white"
            >
              {state.label}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}
