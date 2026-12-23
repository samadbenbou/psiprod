import { motion, useTransform } from "motion/react";
import { useRef } from "react";
import { cn, IS_TOUCH } from "../lib/utils";
import { useSectionProgress } from "./useSectionProgress";

/** Image inside a frame that moves slower than the page (parallax) and un-zooms on scroll. */
export function ParallaxImage({
  src,
  alt = "",
  className = "",
  imgClassName = "",
  strength = 12,
  priority = false,
}: {
  src: string;
  alt?: string;
  className?: string;
  imgClassName?: string;
  strength?: number;
  priority?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const scrollYProgress = useSectionProgress(ref, ["start end", "end start"], 0.5);
  const y = useTransform(scrollYProgress, [0, 1], [`-${strength}%`, `${strength}%`]);
  const scale = useTransform(scrollYProgress, [0, 0.5], [1.25, 1.12]);
  return (
    <div ref={ref} className={cn("relative overflow-hidden bg-ink-3", className)}>
      <motion.img
        src={src}
        alt={alt}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        style={{ y, scale }}
        className={cn("absolute inset-0 h-full w-full object-cover", !IS_TOUCH && "will-change-transform", imgClassName)}
      />
    </div>
  );
}

/** Image revealed by a clip-path wipe when it enters the viewport. */
export function RevealImage({ src, alt = "", className = "", delay = 0 }: { src: string; alt?: string; className?: string; delay?: number }) {
  return (
    <motion.div
      className={cn("relative overflow-hidden bg-ink-3", className)}
      initial={{ clipPath: "inset(100% 0% 0% 0%)" }}
      whileInView={{ clipPath: "inset(0% 0% 0% 0%)" }}
      viewport={{ once: true, amount: 0.25 }}
      transition={{ duration: 1.3, ease: [0.76, 0, 0.24, 1], delay }}
    >
      <motion.img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        className="h-full w-full object-cover"
        initial={{ scale: 1.3 }}
        whileInView={{ scale: 1 }}
        viewport={{ once: true, amount: 0.25 }}
        transition={{ duration: 1.8, ease: [0.16, 1, 0.3, 1], delay }}
      />
    </motion.div>
  );
}
