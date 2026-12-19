import { useRef, useState } from "react";
import { Link } from "react-router";
import { api, ApiError } from "../lib/api";
import { cn } from "../lib/utils";
import { isVideoFile, vimeoId, youtubeId, youtubeThumb } from "../lib/video";
import { MediaField } from "./media";
import { Badge, Button, Field, Icon, Input, Modal, Select, Toggle, useFeedback, useLoad } from "./ui";
import { tr } from "./i18n";

/**
 * Production channel videos in the admin: list thumbnails, the video link field (fills the YouTube
 * thumbnail and title), the "Videos" panel of a production and the YouTube import.
 */

type Row = Record<string, unknown> & { id: number };

const YT_THUMB = /^https:\/\/i\.ytimg\.com\/vi\//;

export const videoSourceLabel = (url: unknown) => {
  const u = String(url || "");
  if (youtubeId(u)) return "YouTube";
  if (vimeoId(u)) return "Vimeo";
  if (isVideoFile(u)) return "Uploaded video";
  return u ? "Link" : "";
};

/** Small 16:9 preview: thumbnail (or YouTube's), else the uploaded file itself; placeholder when nothing loads. */
export function VideoThumb({ row, className }: { row: Row; className?: string }) {
  const url = String(row.video_url || "");
  const src = String(row.thumbnail || "") || youtubeThumb(url);
  const [failed, setFailed] = useState("");
  return (
    <span className={cn("relative block overflow-hidden bg-ink", className)}>
      {src && failed !== src ? (
        <img src={src} alt="" loading="lazy" onError={() => setFailed(src)} className="h-full w-full object-cover" />
      ) : isVideoFile(url) ? (
        <video src={url} muted preload="metadata" className="h-full w-full object-cover" />
      ) : (
        <span className="grid h-full w-full place-items-center bg-[radial-gradient(120%_90%_at_10%_0%,rgba(237,33,35,0.45),transparent_60%),#1c1d20] text-white/70">
          <Icon name="video" className="h-5 w-5" />
        </span>
      )}
      {row.duration ? <span className="absolute bottom-0.5 end-0.5 rounded bg-black/80 px-1 text-[10px] font-semibold leading-4 text-white tabular-nums">{String(row.duration)}</span> : null}
    </span>
  );
}

const IMPORT_ERRORS: Record<string, string> = {
  youtube_source_invalid:
    "Enter a channel ID (it starts with UC…), a link such as youtube.com/channel/UC…, or a playlist link (…?list=…). Links with @name cannot be read: on YouTube open the channel → About → Share channel → Copy channel ID.",
  youtube_not_found: "YouTube did not find this channel or playlist. Check the ID or link.",
  youtube_private: "This video or playlist is private, or YouTube does not allow it to be read.",
  youtube_unreachable: "YouTube could not be reached from the server. Try again in a moment.",
  youtube_timeout: "YouTube took too long to answer. Try again in a moment.",
  youtube_invalid_feed: "YouTube returned an unexpected answer. Check the link and try again.",
};
const importError = (e: unknown) => (e instanceof ApiError && IMPORT_ERRORS[String(e.data?.error)]) || (e instanceof Error ? e.message : "Import failed.");

/**
 * Video link field: YouTube / Vimeo link or a file from the media library. A YouTube link fills the
 * thumbnail, and the English title when it is still empty (read from YouTube by the server).
 */
export function VideoLinkField({ label, hint, form, set }: { label: string; hint?: string; form: Record<string, unknown>; set: (k: string, v: unknown) => void }) {
  const fb = useFeedback();
  const [busy, setBusy] = useState(false);
  const lastId = useRef(youtubeId(String(form.video_url || "")));
  const value = String(form.video_url ?? "");
  const kind = videoSourceLabel(value);

  const fetchTitle = async (url: string, manual: boolean) => {
    setBusy(true);
    try {
      const r = await api<{ title: string; author: string }>(`admin/production_videos/oembed?url=${encodeURIComponent(url)}`);
      if (r.title) set("title_en", r.title);
      if (manual) fb.success(r.title ? "Title filled from YouTube" : "YouTube returned no title");
    } catch (e) {
      if (manual) fb.error(new Error(importError(e)));
    } finally {
      setBusy(false);
    }
  };

  const change = (v: string) => {
    set("video_url", v);
    const id = youtubeId(v);
    const thumb = String(form.thumbnail || "");
    // Replace an empty thumbnail or one taken from a previous YouTube link; keep a custom one.
    if (id && (!thumb || YT_THUMB.test(thumb))) set("thumbnail", youtubeThumb(v));
    else if (!id && YT_THUMB.test(thumb)) set("thumbnail", "");
    if (id && id !== lastId.current && !String(form.title_en || "").trim()) void fetchTitle(v, false);
    lastId.current = id;
  };

  return (
    <div className="space-y-2">
      <MediaField label={label} value={value} onChange={change} hint={hint} kind="video" />
      {kind && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-fg/55">
          <Badge tone={kind === "Link" ? "amber" : "green"}>{kind}</Badge>
          {kind === "Link" && <span>{tr("This link is not a YouTube / Vimeo video or an MP4/WebM file: it will open in a new tab.")}</span>}
          {kind === "YouTube" && (
            <Button size="sm" variant="ghost" icon="refresh" loading={busy} onClick={() => void fetchTitle(value, true)}>
              {tr("Fill the English title from YouTube")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** "Videos" panel of a production: count, latest thumbnails and shortcuts to the filtered list. */
export function ProductionVideosPanel({ productionId }: { productionId: number | null }) {
  const { data, loading } = useLoad<{ items: Row[] }>(productionId ? "admin/production_videos" : null);
  if (!productionId) return <p className="text-sm text-fg/50">{tr("Save the production first, then add its videos (YouTube links or uploaded MP4).")}</p>;
  const items = (data?.items ?? []).filter((v) => Number(v.production_id) === productionId);
  const published = items.filter((v) => v.active).length;
  return (
    <div className="space-y-4">
      <div className="flex items-baseline gap-2">
        <span className="text-3xl font-semibold tabular-nums">{loading && !data ? "…" : items.length}</span>
        <span className="text-sm text-fg/50">
          {items.length === 1 ? "video" : "videos"}
          {items.length > 0 && published !== items.length ? ` · ${published} published` : ""}
        </span>
      </div>
      {items.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {items.slice(0, 6).map((v) => (
            <Link key={v.id} to={`/admin/production_videos/${v.id}`} title={String(v.title_en || "")} className={cn("block aspect-video overflow-hidden rounded-md ring-1 ring-fg/10 hover:ring-brand", !v.active && "opacity-50")}>
              <VideoThumb row={v} className="h-full w-full" />
            </Link>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Link to={`/admin/production_videos?production=${productionId}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-fg/10 bg-surface px-3 text-[13px] font-medium hover:bg-fg/[0.03]">
          <Icon name="monitor" className="h-4 w-4" /> {tr("Manage videos")}
        </Link>
        <Link to={`/admin/production_videos/new?production_id=${productionId}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-3 text-[13px] font-medium text-white hover:bg-brand-600">
          <Icon name="plus" className="h-4 w-4" /> {tr("Add a video")}
        </Link>
      </div>
    </div>
  );
}

/** Imports the latest videos of a YouTube channel or playlist (public RSS feed, up to 15). */
export function YoutubeImportButton({ productions, production, onDone }: { productions: Row[]; production: string; onDone: () => void }) {
  const fb = useFeedback();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState("");
  const [source, setSource] = useState("");
  const [publish, setPublish] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const selected = productions.find((p) => String(p.id) === target);

  const start = () => {
    setTarget(production || String(productions[0]?.id ?? ""));
    setSource("");
    setError("");
    setResult("");
    setOpen(true);
  };

  const run = async () => {
    setBusy(true);
    setError("");
    setResult("");
    try {
      const r = await api<{ imported: number; skipped: number; found: number; channel: string }>("admin/production_videos/import", {
        method: "POST",
        json: { production_id: Number(target), source: source.trim(), publish },
      });
      setResult(
        r.found === 0
          ? "The feed is empty: no public video was found."
          : `${r.imported} new video${r.imported === 1 ? "" : "s"} imported${r.channel ? ` from “${r.channel}”` : ""}${r.skipped ? ` · ${r.skipped} already in the list` : ""}.`,
      );
      if (r.imported) {
        fb.success(`${r.imported} video${r.imported === 1 ? "" : "s"} imported`);
        onDone();
      }
    } catch (e) {
      setError(importError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button icon="download" onClick={start} disabled={!productions.length}>
        {tr("Import from YouTube")}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={tr("Import the latest videos from YouTube")}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {tr("Close")}
            </Button>
            <Button variant="primary" icon="download" loading={busy} disabled={!target} onClick={() => void run()}>
              {tr("Import")}
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <p className="text-sm text-fg/60">
            {tr("Reads the public YouTube feed of a channel or playlist (its 15 latest videos) and adds the videos this production does not have yet, with their title, description and date. You can translate the titles afterwards.")}
          </p>
          <Field label={tr("Production")}>
            <Select value={target} onChange={(e) => setTarget(e.target.value)}>
              {productions.map((p) => (
                <option key={p.id} value={p.id}>
                  {String(p.title_en || `#${p.id}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={tr("YouTube channel or playlist")}
            hint={
              selected?.channel_url
                ? `Leave empty to use the production's channel link (${String(selected.channel_url)}). Links with @name cannot be read: use the channel ID (UC…) or a playlist link.`
                : tr("Channel ID (UC…), a youtube.com/channel/UC… link or a playlist link (…?list=…). On YouTube: channel → About → Share channel → Copy channel ID.")
            }
          >
            <Input value={source} onChange={(e) => setSource(e.target.value)} placeholder={tr("UCxxxxxxxxxxxxxxxxxxxxxx or https://www.youtube.com/playlist?list=…")} dir="ltr" />
          </Field>
          <Toggle checked={publish} onChange={setPublish} label={tr("Publish the imported videos")} hint={tr("Off: they are added hidden, so you can review them first.")} />
          {error && <p className="rounded-lg bg-brand/10 px-3 py-2 text-sm text-brand-600">{error}</p>}
          {result && <p className="rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700">{result}</p>}
        </div>
      </Modal>
    </>
  );
}
