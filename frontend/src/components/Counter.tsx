import { animate, useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";

/** Animates the numeric part of a value like "20+", "+8" or "2018". */
export function Counter({ value, className = "" }: { value: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const m = value.match(/^(\D*)(\d+)(\D*)$/);
  const target = m ? parseInt(m[2], 10) : 0;
  const from = target > 1000 ? target - 30 : 0;
  const [n, setN] = useState(from);
  useEffect(() => {
    if (!inView || !m) return;
    const c = animate(from, target, { duration: 2, ease: [0.16, 1, 0.3, 1], onUpdate: (v) => setN(Math.round(v)) });
    return () => c.stop();
  }, [inView]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!m) return <span className={className}>{value}</span>;
  return (
    <span ref={ref} className={className}>
      {m[1]}
      {n}
      {m[3]}
    </span>
  );
}
