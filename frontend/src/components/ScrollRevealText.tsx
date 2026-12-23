import { motion, useInView, useScroll, useTransform, type MotionValue } from "motion/react";
import { useRef } from "react";
import { cn, IS_TOUCH } from "../lib/utils";

type Props = { text: string; className?: string; highlight?: number };

/** Words light up one by one: with the scroll on computers, by themselves once visible on phones. */
export function ScrollRevealText(props: Props) {
  return IS_TOUCH ? <TimedRevealText {...props} /> : <ScrolledRevealText {...props} />;
}

function TimedRevealText({ text, className = "", highlight = 0 }: Props) {
  const ref = useRef<HTMLParagraphElement>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -25% 0px" });
  const words = text.split(/\s+/).filter(Boolean);
  // The whole paragraph takes at most 1.6 seconds, whatever its length.
  const step = Math.min(45, 1600 / words.length);
  return (
    <p ref={ref} className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((w, i) => (
          <span
            key={i}
            className={cn("light-word me-[0.25em] inline-block", inView && "is-shown", i < highlight && "text-brand")}
            style={{ transitionDelay: `${Math.round(i * step)}ms` }}
          >
            {w}
          </span>
        ))}
      </span>
    </p>
  );
}

function ScrolledRevealText({ text, className = "", highlight = 0 }: Props) {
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
