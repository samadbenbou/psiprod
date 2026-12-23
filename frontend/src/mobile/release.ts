/** Versions of the Android and Mac apps: the GitHub releases published by .github/workflows/mobile.yml and mac.yml. */
const LATEST = "https://api.github.com/repos/samadbenbou/psiprod/releases/latest";
export const DOWNLOAD_PAGE = "https://app.psiprod.com";

export type Release = { version: string; url: string; size: number; date: string; iphone: boolean; mac: { version: string; url: string; size: number } | null };

/** The latest version, or null when none is published yet. Throws when GitHub cannot be reached. */
export async function latestRelease(): Promise<Release | null> {
  const res = await fetch(LATEST, { headers: { Accept: "application/vnd.github+json" } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const r = (await res.json()) as { tag_name: string; published_at: string; assets: { name: string; size: number; browser_download_url: string }[] };
  const apk = r.assets.find((a) => a.name.endsWith(".apk"));
  const version = /^mobile-v(\d+\.\d+\.\d+)$/.exec(r.tag_name)?.[1];
  const dmg = r.assets.find((a) => /^PSIPROD-Mac-[\d.]+\.dmg$/.test(a.name));
  const mac = dmg ? { version: dmg.name.slice(12, -4), url: dmg.browser_download_url, size: dmg.size } : null;
  return apk && version ? { version, url: apk.browser_download_url, size: apk.size, date: r.published_at, iphone: r.assets.some((a) => a.name === "testflight.txt"), mac } : null;
}

/** Is version `a` more recent than `b`? */
export function isNewer(a: string, b: string) {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}
