import { useEffect } from "react";

/** The logo shown while the mobile app opens (index.html) stays at least this long, so that it never flashes. */
const MIN_MS = 900;

/** Takes the opening logo away once the first screen is ready. */
export function useSplash(ready: boolean) {
  useEffect(() => {
    const el = document.getElementById("psi-splash");
    if (!ready || !el) return;
    // performance.now() counts from the opening of the page.
    const timer = window.setTimeout(() => {
      el.classList.add("gone");
      window.setTimeout(() => el.remove(), 350);
    }, Math.max(0, MIN_MS - performance.now()));
    return () => window.clearTimeout(timer);
  }, [ready]);
}
