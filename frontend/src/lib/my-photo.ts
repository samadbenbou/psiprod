import { useEffect, useRef } from "react";

export const CHANGED = "psi-my-photo";

/** Tells the apps already open on this device that the profile picture is another one. */
export const photoChanged = (photo: string) => window.dispatchEvent(new CustomEvent(CHANGED, { detail: photo }));

export function useMyPhotoChange(run: (photo: string) => void) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    const on = (e: Event) => latest.current((e as CustomEvent<string>).detail);
    window.addEventListener(CHANGED, on);
    return () => window.removeEventListener(CHANGED, on);
  }, []);
}
