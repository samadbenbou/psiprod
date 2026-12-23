import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { SiteData } from "./types";
import { api, EDITED_KEY } from "./api";

type SiteState = { data: SiteData | null; ready: boolean; error: boolean; reload: () => void };
declare global {
  interface Window {
    /** Content request started by index.html, before the scripts of the page have loaded. */
    __psiSite?: Promise<SiteData>;
  }
}

function loadSite(): Promise<SiteData> {
  const early = window.__psiSite;
  window.__psiSite = undefined;
  return early ? early.catch(() => api<SiteData>(sitePath())) : api<SiteData>(sitePath());
}

/** The content is kept at the edge for up to 11 minutes. After a change in the admin, this device skips that copy (same test in index.html). */
function sitePath() {
  try {
    return Date.now() - Number(localStorage.getItem(EDITED_KEY)) < 15 * 60_000 ? `site?fresh=${Date.now()}` : "site";
  } catch {
    return "site";
  }
}

const SiteContext = createContext<SiteState>({ data: null, ready: false, error: false, reload: () => {} });

/** Bundled portfolio content, used only if the API is unreachable (e.g. before install). */
async function loadFallback(): Promise<SiteData> {
  const raw = (await import("../content/content.json")).default as unknown as Record<string, any>;
  let id = 1;
  const services = raw.services.map((s: any, i: number) => ({ ...s, id: i + 1, sort: i + 1, active: true }));
  const bySlug = Object.fromEntries(services.map((s: any) => [s.slug, s.id]));
  const withIds = (rows: any[]) => rows.map((r, i) => ({ ...r, id: id++, sort: i + 1, active: true }));
  const projects = raw.projects.map((p: any, i: number) => ({ ...p, id: 1000 + i, sort: i + 1, active: true, video_url: p.video_url || "", service_id: bySlug[p.service] ?? null }));
  const data: SiteData = {
    settings: raw.settings,
    texts: {},
    services,
    projects,
    clients: withIds(raw.clients),
    milestones: withIds(raw.milestones).map((m) => ({ ...m, project_id: projects.find((p: any) => p.slug === m.project)?.id ?? null })),
    team: withIds(raw.team),
    testimonials: withIds(raw.testimonials),
    productions: withIds(raw.productions ?? []),
    artists: withIds(raw.artists ?? []),
    posts: withIds(raw.posts ?? [])
      .filter((p: any) => p.active !== false)
      .map((p: any) => ({ ...p, active: true, service_id: bySlug[p.service] ?? null })),
    pages: withIds(raw.pages ?? []),
    jobs: [],
  };
  // Channel videos: { "production": "<production slug>", "title_en": …, "video_url": … }
  data.production_videos = (raw.production_videos ?? []).map((v: any, i: number) => ({
    thumbnail: "", duration: "", published_at: null, featured: false, ...v, id: 5000 + i, sort: i + 1,
    production_id: data.productions.find((p) => p.slug === v.production)?.id ?? 0,
  }));
  return data;
}

const EMPTY_LISTS = { productions: [], artists: [], posts: [], pages: [], jobs: [], production_videos: [] };

export function SiteProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<SiteData | null>(null);
  const [error, setError] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    loadSite()
      .then((d) => alive && (setData({ ...EMPTY_LISTS, ...d }), setError(false)))
      .catch(async () => {
        const fb = await loadFallback();
        if (alive) {
          setData(fb);
          setError(true);
        }
      });
    return () => {
      alive = false;
    };
  }, [nonce]);

  return (
    <SiteContext.Provider value={{ data, ready: !!data, error, reload: () => setNonce((n) => n + 1) }}>
      {children}
    </SiteContext.Provider>
  );
}

export const useSite = () => useContext(SiteContext);
export const useSiteData = () => {
  const { data } = useContext(SiteContext);
  return (
    data ?? {
      settings: {},
      texts: {},
      services: [],
      projects: [],
      clients: [],
      milestones: [],
      team: [],
      testimonials: [],
      ...EMPTY_LISTS,
    }
  );
};
