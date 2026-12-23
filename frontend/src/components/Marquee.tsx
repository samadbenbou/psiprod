import { motion, useAnimationFrame, useInView, useMotionValue, useScroll, useSpring, useTransform, useVelocity, wrap } from "motion/react";
import { useRef, type ReactNode } from "react";
import { cn, IS_TOUCH, prefersReducedMotion } from "../lib/utils";

/** Nothing moves while it is off the screen. */
const PAUSED = "[animation-play-state:paused]";

type VelocityProps = { children: ReactNode; baseVelocity?: number; className?: string };

/** Infinite marquee whose speed and direction react to scroll velocity. On phones: the same speed, all the time, in CSS. */
export function VelocityMarquee(props: VelocityProps) {
  return IS_TOUCH ? <SteadyMarquee {...props} /> : <ScrollMarquee {...props} />;
}

function SteadyMarquee({ children, baseVelocity = -3, className = "" }: VelocityProps) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  return (
    <div ref={ref} className={`overflow-hidden whitespace-nowrap ${className}`} dir="ltr">
      <div
        className={cn("flex w-max animate-marquee", !inView && PAUSED)}
        style={{ ["--marquee-duration" as string]: `${50 / Math.abs(baseVelocity)}s`, animationDirection: baseVelocity > 0 ? "reverse" : "normal" }}
      >
        <div className="flex shrink-0">{children}</div>
        <div className="flex shrink-0" aria-hidden="true">
          {children}
        </div>
      </div>
    </div>
  );
}

function ScrollMarquee({ children, baseVelocity = -3, className = "" }: VelocityProps) {
  const baseX = useMotionValue(0);
  const { scrollY } = useScroll();
  const velocity = useVelocity(scrollY);
  const smooth = useSpring(velocity, { damping: 50, stiffness: 400 });
  const factor = useTransform(smooth, [0, 1000], [0, 4], { clamp: false });
  const skew = useTransform(smooth, [-2000, 0, 2000], [8, 0, -8]);
  const dir = useRef(1);
  const x = useTransform(baseX, (v) => `${wrap(-50, 0, v)}%`);
  const reduced = prefersReducedMotion();

  useAnimationFrame((_, delta) => {
    if (reduced) return;
    let move = dir.current * baseVelocity * (delta / 1000);
    const f = factor.get();
    if (f < 0) dir.current = -1;
    else if (f > 0) dir.current = 1;
    move += dir.current * move * f;
    baseX.set(baseX.get() + move);
  });

  return (
    <div className={`overflow-hidden whitespace-nowrap ${className}`} dir="ltr">
      <motion.div className="flex w-max flex-nowrap" style={{ x, skewX: skew }}>
        <div className="flex shrink-0 flex-nowrap">{children}</div>
        <div className="flex shrink-0 flex-nowrap" aria-hidden="true">
          {children}
        </div>
      </motion.div>
    </div>
  );
}

/** Pure CSS marquee (logos). */
export function CssMarquee({ children, duration = 40, reverse = false, className = "" }: { children: ReactNode; duration?: number; reverse?: boolean; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  return (
    <div ref={ref} className={`group overflow-hidden ${className}`} dir="ltr" style={IS_TOUCH ? undefined : { maskImage: "linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent)" }}>
      <div
        className={cn("flex w-max animate-marquee group-hover:[animation-play-state:paused]", !inView && PAUSED)}
        style={{ ["--marquee-duration" as string]: `${duration}s`, animationDirection: reverse ? "reverse" : "normal" }}
      >
        <div className="flex shrink-0">{children}</div>
        <div className="flex shrink-0" aria-hidden="true">
          {children}
        </div>
      </div>
    </div>
  );
}
