/** Width of the side of the screen where a swipe opens the menu, and of its border, that iPhones keep for "previous page". */
const EDGE_PX = 36;
const BORDER_PX = 16;

/** Whether a touch starts on the side of the screen where the menu lives: left, or right in Arabic. */
export function edgeX(x: number): "border" | "edge" | null {
  const from = document.documentElement.dir === "rtl" ? window.innerWidth - x : x;
  return from <= BORDER_PX ? "border" : from <= EDGE_PX ? "edge" : null;
}
