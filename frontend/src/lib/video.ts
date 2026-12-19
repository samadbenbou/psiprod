/** Video link helpers for production channel pages (mirror of api/_lib/video-url.js). */

/** YouTube video id of a watch / youtu.be / shorts / embed / live link, or "". */
export function youtubeId(url: string | null | undefined): string {
  const m = String(url || "").match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([\w-]{11})(?![\w-])/i);
  return m ? m[1] : "";
}

export function vimeoId(url: string | null | undefined): string {
  const m = String(url || "").match(/vimeo\.com\/(?:video\/|channels\/[\w-]+\/)?(\d{6,})/i);
  return m ? m[1] : "";
}

export const youtubeThumb = (url: string | null | undefined) => {
  const id = youtubeId(url);
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : "";
};

export const isVideoFile = (url: string | null | undefined) => {
  const u = String(url || "");
  return /\.(mp4|webm|m4v|mov)(\?|#|$)/i.test(u) || u.startsWith("/uploads/") || u.startsWith("/media/");
};

export type VideoSource =
  | { kind: "youtube"; id: string; embed: string; watch: string }
  | { kind: "vimeo"; id: string; embed: string; watch: string }
  | { kind: "file"; src: string };

/**
 * How to play a video link. Embeds autoplay because they are only created after a click
 * (privacy: nothing is loaded from YouTube / Vimeo before that).
 */
export function videoSource(url: string | null | undefined): VideoSource | null {
  const yt = youtubeId(url);
  if (yt) {
    const short = /youtube\.com\/shorts\//i.test(String(url));
    return {
      kind: "youtube",
      id: yt,
      embed: `https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&rel=0&modestbranding=1&playsinline=1`,
      watch: short ? `https://www.youtube.com/shorts/${yt}` : `https://www.youtube.com/watch?v=${yt}`,
    };
  }
  const vm = vimeoId(url);
  if (vm) return { kind: "vimeo", id: vm, embed: `https://player.vimeo.com/video/${vm}?autoplay=1&dnt=1`, watch: `https://vimeo.com/${vm}` };
  if (url && isVideoFile(url)) return { kind: "file", src: url };
  return null;
}

/** Poster of a video: its thumbnail, or the YouTube one. */
export const videoThumb = (v: { thumbnail?: string; video_url?: string }) => v.thumbnail || youtubeThumb(v.video_url);

/** A YouTube channel / user link (not a single video or playlist), e.g. https://www.youtube.com/@name. */
export function isYoutubeChannel(url: string | null | undefined): boolean {
  try {
    const u = new URL(String(url || ""));
    if (!/(^|\.)youtube\.com$/i.test(u.hostname)) return false;
    return /^\/(@[^/]+|channel\/[\w-]+|c\/[^/]+|user\/[^/]+)\/?/i.test(u.pathname);
  } catch {
    return false;
  }
}

export const isYoutubeUrl = (url: string | null | undefined) => /^https?:\/\/([\w-]+\.)?(youtube\.com|youtu\.be)\//i.test(String(url || ""));

/** Link that opens YouTube's "Subscribe to this channel" confirmation. */
export function subscribeUrl(channelUrl: string): string {
  try {
    const u = new URL(channelUrl);
    // https://www.youtube.com/@name/videos => https://www.youtube.com/@name
    u.pathname = u.pathname.replace(/^\/(@[^/]+|channel\/[\w-]+|c\/[^/]+|user\/[^/]+).*$/i, "/$1");
    u.searchParams.set("sub_confirmation", "1");
    return u.toString();
  } catch {
    return channelUrl;
  }
}
