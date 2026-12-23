import { motion, useInView, type Variants } from "motion/react";
import { useRef, type ReactNode, type ElementType } from "react";
import { cn } from "../lib/utils";

const EASE = [0.16, 1, 0.3, 1] as const;

/**
 * Splits text into words that slide up from a mask when visible.
 * The padding (cancelled by the negative margins) gives the mask room for what sticks out of the
 * line: Arabic descenders, dots and tanween, French accents on capitals, the tail of a Q.
 */
export function RevealText({
  text,
  as: Tag = "span",
  className = "",
  wordClassName = "",
  delay = 0,
  stagger = 0.045,
  once = true,
  start = true,
}: {
  text: string;
  as?: ElementType;
  className?: string;
  wordClassName?: string;
  delay?: number;
  stagger?: number;
  once?: boolean;
  start?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref, { once, margin: "0px 0px -10% 0px" });
  const words = text.split(/\s+/).filter(Boolean);
  const show = inView && start;
  return (
    <Tag ref={ref} className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((w, i) => (
          <span key={i} className="inline-block overflow-hidden align-top -mx-[0.1em] -my-[0.35em]">
            <motion.span
              className={cn("inline-block px-[0.1em] py-[0.35em] will-change-transform", wordClassName)}
              initial={{ y: "110%", rotate: 4 }}
              animate={show ? { y: "0%", rotate: 0 } : { y: "110%", rotate: 4 }}
              transition={{ duration: 1, ease: EASE, delay: delay + i * stagger }}
            >
              {w}
            </motion.span>
            {i < words.length - 1 && "\u00A0"}
          </span>
        ))}
      </span>
    </Tag>
  );
}

const fadeUp: Variants = {
  hidden: { opacity: 0, y: 40 },
  show: (d: number = 0) => ({ opacity: 1, y: 0, transition: { duration: 1, ease: EASE, delay: d } }),
};

export function FadeUp({
  children,
  className = "",
  delay = 0,
  as = "div",
  amount = 0.2,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  as?: "div" | "section" | "li" | "p" | "span" | "article";
  amount?: number;
}) {
  const M = motion[as] as typeof motion.div;
  return (
    <M className={className} variants={fadeUp} initial="hidden" whileInView="show" viewport={{ once: true, amount }} custom={delay}>
      {children}
    </M>
  );
}

/** Horizontal line that draws itself. */
export function DrawLine({ className = "", delay = 0 }: { className?: string; delay?: number }) {
  return (
    <motion.div
      className={cn("h-px origin-left bg-current rtl:origin-right", className)}
      initial={{ scaleX: 0 }}
      whileInView={{ scaleX: 1 }}
      viewport={{ once: true, amount: 0.5 }}
      transition={{ duration: 1.4, ease: EASE, delay }}
    />
  );
}
