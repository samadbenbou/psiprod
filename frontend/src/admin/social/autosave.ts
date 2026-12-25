/** Keeps the post being written as a draft, without a button: what is started is never lost. */
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "../../lib/api";
import type { ClientId, SocialPost } from "./shared";

const PAUSE = 1200;

let last: Promise<unknown> = Promise.resolve();
/** Ends when the draft of the page that was just left is saved: the list then shows it. */
export const draftSaved = () => last;

export type Written = Pick<SocialPost, "title" | "body" | "media" | "options"> & { accounts: number[]; client_id: ClientId };
/** Same test as the server: something to come back to. */
const worth = (w: Written) => !!(w.title.trim() || w.body.trim() || w.media.length || w.options.hashtags.length || Object.values(w.options.texts).some((t) => t?.trim()));

/**
 * Saves `written` a moment after each change, one request at a time, and at once when the page is left.
 * `on` is false for a scheduled post: it stays as it was until the person confirms.
 */
export function useAutosave(written: Written, start: number | null, on: boolean) {
  const [id, setId] = useState(start);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);
  const text = JSON.stringify(written);
  const s = useRef({ id: start, text, saved: text, stopped: !on, running: null as Promise<void> | null });
  s.current.text = text;

  const save = useCallback((): Promise<void> => {
    const c = s.current;
    if (c.running) return c.running;
    const run = async () => {
      while (!c.stopped && c.text !== c.saved && worth(JSON.parse(c.text))) {
        const sending = c.text;
        try {
          const { item } = await api<{ item: SocialPost }>(c.id ? `admin/social/posts/${c.id}` : "admin/social/posts", {
            method: c.id ? "PUT" : "POST",
            json: { ...JSON.parse(sending), when: "draft", auto: true },
            keepalive: sending.length < 20_000, // finishes even if the app is closed; browsers refuse it for more than 64 KB
          });
          c.saved = sending;
          c.id = item.id;
          setId(item.id);
          setSavedAt(Date.now());
          setError(null);
        } catch (e) {
          setError(e);
          // Published, scheduled or deleted meanwhile, by somebody else or in another window.
          if (e instanceof ApiError && (e.status === 404 || e.status === 409)) c.stopped = true;
          return;
        }
      }
    };
    c.running = run().finally(() => (c.running = null));
    last = c.running;
    return c.running;
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void save(), PAUSE);
    return () => window.clearTimeout(t);
  }, [text, save]);
  useEffect(() => {
    const hidden = () => document.visibilityState === "hidden" && void save();
    const online = () => void save();
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", online);
    window.addEventListener("online", online);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", online);
      window.removeEventListener("online", online);
      void save();
    };
  }, [save]);

  /** Before the person's own save, send or delete: nothing is saved behind it. Returns the draft's id. */
  const stop = useCallback(async () => {
    const c = s.current;
    c.stopped = true;
    await c.running;
    return c.id;
  }, []);
  const resume = useCallback(() => {
    s.current.stopped = !on;
  }, [on]);
  return { id, savedAt, error, stop, resume };
}
