export function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

export function paragraphs(text: string | undefined | null): string[] {
  return (text || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

export function lines(text: string | undefined | null): string[] {
  return (text || "").split(/\n/).map((p) => p.trim()).filter(Boolean);
}

/** Turn a YouTube / Vimeo / mp4 URL into something we can embed. */
export function videoEmbed(url: string): { type: "iframe" | "video"; src: string } | null {
  if (!url) return null;
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/);
  if (yt) return { type: "iframe", src: `https://www.youtube-nocookie.com/embed/${yt[1]}?autoplay=1&rel=0` };
  const vm = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vm) return { type: "iframe", src: `https://player.vimeo.com/video/${vm[1]}?autoplay=1` };
  if (/\.(mp4|webm)(\?|$)/i.test(url) || url.startsWith("/uploads/") || url.startsWith("/media/")) return { type: "video", src: url };
  return null;
}

export const isTouch = () => typeof window !== "undefined" && !window.matchMedia("(pointer: fine)").matches;
export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const pad2 = (n: number) => String(n).padStart(2, "0");
