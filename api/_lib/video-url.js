// @ts-check
/**
 * Video link helpers shared by the API and the page renderer (production channel pages).
 * Mirrors frontend/src/lib/video.ts.
 */

/** YouTube video id of a watch / youtu.be / shorts / embed / live link, or ''. @param {unknown} url */
export function youtubeId(url) {
  const m = String(url || '').match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([\w-]{11})(?![\w-])/i);
  return m ? m[1] : '';
}

/** Vimeo video id, or ''. @param {unknown} url */
export function vimeoId(url) {
  const m = String(url || '').match(/vimeo\.com\/(?:video\/|channels\/[\w-]+\/)?(\d{6,})/i);
  return m ? m[1] : '';
}

/** Default YouTube thumbnail (always available, 480x360). @param {unknown} url */
export function youtubeThumb(url) {
  const id = youtubeId(url);
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : '';
}

/** Uploaded / direct video file (played in a native <video> element). @param {unknown} url */
export function isVideoFile(url) {
  const u = String(url || '');
  return /\.(mp4|webm|m4v|mov)(\?|#|$)/i.test(u) || u.startsWith('/uploads/') || u.startsWith('/media/');
}

/** "12:34" / "1:02:03" => ISO 8601 duration ("PT12M34S"), or undefined. @param {unknown} text */
export function isoDuration(text) {
  const m = String(text || '').trim().match(/^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})$/);
  if (!m) return undefined;
  const [h, min, s] = [Number(m[1] || 0), Number(m[2]), Number(m[3])];
  if (!h && !min && !s) return undefined;
  return `PT${h ? `${h}H` : ''}${min ? `${min}M` : ''}${s ? `${s}S` : ''}`;
}
