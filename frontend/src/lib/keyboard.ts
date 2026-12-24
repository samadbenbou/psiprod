/**
 * iPhones do not make the page smaller for the keyboard: they push it up, with the title of what is being written. This
 * tells the styles which part of the screen is still visible, for the windows marked `data-fit` (see styles.css).
 */
export function followKeyboard() {
  const view = window.visualViewport;
  if (!view || !window.matchMedia("(pointer: coarse)").matches) return;
  const root = document.documentElement;
  const update = () => {
    // Not while zoomed in with two fingers, which also makes the visible part smaller.
    const open = view.scale < 1.05 && root.clientHeight - view.height > 120;
    const opening = open && !root.classList.contains("keyboard");
    root.classList.toggle("keyboard", open);
    if (!open) return;
    root.style.setProperty("--view-top", `${Math.max(0, view.offsetTop)}px`);
    root.style.setProperty("--view-height", `${view.height}px`);
    // The window has just become smaller: the field being filled in must still be seen.
    const field = document.activeElement;
    if (opening && field?.closest("[data-fit]")) requestAnimationFrame(() => field.scrollIntoView({ block: "nearest" }));
  };
  view.addEventListener("resize", update);
  view.addEventListener("scroll", update);
}
