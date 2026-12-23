import { useMotionValue, useScroll, type MotionValue } from "motion/react";
import type { RefObject } from "react";
import { IS_TOUCH } from "../lib/utils";

type Offset = NonNullable<Parameters<typeof useScroll>[0]>["offset"];

/**
 * Progress (0 to 1) of an element through the screen, for decorative scroll effects.
 * On phones and tablets it stays at `rest`: nothing listens to the scroll and nothing moves with it.
 */
export function useSectionProgress(target: RefObject<HTMLElement | null>, offset: Offset, rest: number): MotionValue<number> {
  // IS_TOUCH never changes, so the same hook runs on every render.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return IS_TOUCH ? useMotionValue(rest) : useScroll({ target, offset }).scrollYProgress;
}
