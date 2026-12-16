import { motion, useScroll, useTransform, type MotionValue } from "motion/react";
import { useRef } from "react";

/** Words light up one by one as the paragraph scrolls through the viewport. */
export function ScrollRevealText({ text, className = "", highlight = 0 }: { text: string; className?: string; highlight?: number }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.45"] });
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <p ref={ref} className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((w, i) => (
          <Word key={i} progress={scrollYProgress} range={[i / words.length, (i + 1) / words.length]} accent={i < highlight}>
            {w}
          </Word>
        ))}
      </span>
    </p>
  );
}

function Word({ children, progress, range, accent }: { children: string; progress: MotionValue<number>; range: [number, number]; accent: boolean }) {
  const opacity = useTransform(progress, range, [0.14, 1]);
  return (
    <span className="relative me-[0.25em] inline-block">
      <motion.span style={{ opacity }} className={accent ? "text-brand" : undefined}>
        {children}
      </motion.span>
    </span>
  );
}
