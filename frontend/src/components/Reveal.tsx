import { motion, useInView } from "motion/react";
import { useRef, type CSSProperties, type ElementType, type ReactNode, type Ref } from "react";
import { cn, wordsOf } from "../lib/utils";

const EASE = [0.16, 1, 0.3, 1] as const;

/**
 * Splits text into words that slide up from a mask when visible.
 * The movement is a CSS transition (.reveal-word in styles.css): the browser runs it without JavaScript on each frame.
 * The padding (cancelled by the negative margins) gives the mask room for what sticks out of the
 * line: Arabic descenders, dots and tanween, French accents on capitals, the tail of a Q.
 * The text is in the page once only (search engines read headings as they are written there). A heading or paragraph
 * gets it as aria-label too, so that screen readers do not stop between words; a plain span may not have one.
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
  const words = wordsOf(text);
  const show = inView && start;
  const labelled = typeof Tag === "string" && /^h[1-6]$/.test(Tag);
  return (
    <Tag ref={ref} className={className} aria-label={labelled ? text : undefined}>
      <span aria-hidden={labelled || undefined}>
        {words.map((w, i) => (
          <span key={i} className="inline-block overflow-hidden align-top -mx-[0.1em] -my-[0.35em]">
            <span
              className={cn("reveal-word inline-block px-[0.1em] py-[0.35em]", show && "is-shown", wordClassName)}
              style={{ transitionDelay: show ? `${Math.round((delay + i * stagger) * 1000)}ms` : undefined }}
            >
              {w}
            </span>
            {i < words.length - 1 && "\u00A0"}
          </span>
        ))}
      </span>
    </Tag>
  );
}

/** Block that fades in and rises when visible (CSS, see .fade-up in styles.css). */
export function FadeUp({
  children,
  className = "",
  delay = 0,
  as: Tag = "div",
  amount = 0.2,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  as?: "div" | "section" | "li" | "p" | "span" | "article";
  amount?: number;
}) {
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref, { once: true, amount });
  return (
    <Tag
      ref={ref as Ref<never>}
      className={cn("fade-up", inView && "is-shown", className)}
      style={delay ? ({ "--reveal-delay": `${Math.round(delay * 1000)}ms` } as CSSProperties) : undefined}
    >
      {children}
    </Tag>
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
