import { useEffect, useState, type ImgHTMLAttributes, type ReactNode } from "react";

/** Waits before asking again for a picture that did not arrive. */
const RETRY_AFTER = [600, 2500];

/** "Hamza TOUAREB" -> "HT". */
export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

/**
 * Address to show for a picture that may fail to load (weak network, storage waking up): it is asked for again twice,
 * at a new address so that no kept error is reused, then `failed` is true. Put `onError` on the image.
 */
export function useRetryImage(src: string | null | undefined) {
  const [state, setState] = useState({ src, tries: 0, waiting: false });
  // Another picture starts from zero.
  const now = state.src === src ? state : { src, tries: 0, waiting: false };
  const { tries, waiting } = now;

  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setState({ src, tries: tries + 1, waiting: false }), RETRY_AFTER[tries] ?? 0);
    return () => clearTimeout(timer);
  }, [waiting, tries, src]);

  const failed = !src || tries > RETRY_AFTER.length;
  const again = !!src && tries > 0 && /^(https?:\/\/|\/)/.test(src);
  return {
    url: again ? `${src}${src.includes("?") ? "&" : "?"}retry=${tries}` : src || "",
    failed,
    onError: () => !waiting && !failed && setState({ src, tries, waiting: true }),
  };
}

/** Picture of a person: tried again when it fails, and `fallback` (usually initials) when there is none. */
export function Photo({ src, fallback, alt = "", ...img }: Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "onError"> & { src?: string | null; fallback: ReactNode }) {
  const { url, failed, onError } = useRetryImage(src);
  if (failed) return <>{fallback}</>;
  return <img {...img} src={url} alt={alt} onError={onError} />;
}
