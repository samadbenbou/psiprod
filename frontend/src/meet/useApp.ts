import { useEffect } from "react";
import { isNative } from "../lib/app-mode";
import { useSplash } from "../lib/splash";

/** In the installed app: files, links and the back button, as in its other pages (mobile/MobileShell.tsx). */
export function useApp() {
  useSplash(true);
  useEffect(() => {
    if (isNative) void import("../mobile/native").then((m) => m.startNative((to) => window.location.assign(to)));
  }, []);
}
