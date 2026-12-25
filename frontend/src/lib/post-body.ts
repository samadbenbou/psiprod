import { useEffect, useState } from "react";
import { api, siteQuery } from "./api";
import type { Lang, Post } from "./types";

/** Text of an article in the three languages. */
export type PostBody = Partial<Record<`body_${Lang}`, string>>;
type Bodies = Record<string, PostBody>;

declare global {
  interface Window {
    /** Text of the article of this address, requested by index.html before the scripts have loaded. */
    __psiPost?: { slug: string; body: Promise<Bodies> };
  }
}

/** Texts already received. */
const known: Bodies = {};

async function load(slug?: string): Promise<Bodies> {
  const early = window.__psiPost;
  window.__psiPost = undefined;
  const ask = () => api<Bodies>(`site/posts${slug ? `/${encodeURIComponent(slug)}` : ""}${siteQuery()}`);
  const bodies = await (slug && early?.slug === slug ? early.body.catch(ask) : ask());
  return Object.assign(known, bodies);
}

const ownBody = (post?: Post): PostBody | undefined => (post && (post.body_en || post.body_fr || post.body_ar) ? post : undefined);

/** Text of an article: undefined while it loads, "error" if it cannot be had. */
export function usePostBody(post?: Post): PostBody | "error" | undefined {
  const [, refresh] = useState(0);
  const [failed, setFailed] = useState("");
  const slug = post?.slug ?? "";
  const body = ownBody(post) ?? known[slug];
  const missing = !!slug && !body;
  useEffect(() => {
    if (!missing) return;
    let alive = true;
    load(slug)
      .then((all) => alive && (all[slug] ? refresh((n) => n + 1) : setFailed(slug)))
      .catch(() => alive && setFailed(slug));
    return () => {
      alive = false;
    };
  }, [missing, slug]);
  return body ?? (failed === slug && slug ? "error" : undefined);
}

/** Texts of all articles, loaded the first time the visitor searches the blog. */
export function useAllPostBodies(wanted: boolean): Bodies {
  const [bodies, setBodies] = useState<Bodies>(known);
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!wanted || asked) return;
    setAsked(true);
    load()
      .then((all) => setBodies({ ...all }))
      .catch(() => setAsked(false));
  }, [wanted, asked]);
  return bodies;
}
