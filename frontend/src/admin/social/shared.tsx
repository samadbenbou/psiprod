import { useEffect, useState } from "react";
import { SocialIcon, socialLabel } from "../../components/Icons";
import { cn } from "../../lib/utils";
import { Pill } from "../biz/components";
import { tr, uiLocale } from "../i18n";

export type Network = "facebook" | "instagram" | "youtube" | "linkedin" | "tiktok";
export type Media = { path: string; mime: string; width: number; height: number };
export type Rule = { text: number; images: number; video: boolean; mix: boolean; needs: "" | "media" | "video"; title: boolean; ratio?: [number, number] };
export type Account = { id: number; network: Network; name: string; handle: string; avatar: string; followers: number | null; connected_by: string; ends_at: number | null; status: "ok" | "reconnect"; is_new?: boolean };
export type Target = { id: number; account_id: number | null; network: Network; name: string; status: "waiting" | "working" | "published" | "inbox" | "failed"; permalink: string; error: string; likes: number | null; comments: number | null; shares: number | null; views: number | null };
export type PostStatus = "draft" | "scheduled" | "publishing" | "done" | "partial" | "failed";
export type SocialPost = { id: number; title: string; body: string; media: Media[]; status: PostStatus; scheduled_at: number | null; published_at: number | null; author_name: string; targets: Target[] };
export type Provider = { id: string; networks: Network[]; ready: boolean; keys: string[] };
export type Overview = { rules: Record<Network, Rule>; accounts: Account[]; posts: SocialPost[]; connect: boolean; providers: Provider[] };

export const isVideo = (m: { mime: string }) => m.mime.startsWith("video/");

/** Why this network would refuse the post, or "". Same checks as problemOf in api/_lib/social-networks.js, which decides. */
export function problemOf(r: Rule, p: { title: string; body: string; media: Media[] }): string {
  const videos = p.media.filter(isVideo);
  const images = p.media.length - videos.length;
  if (!p.body.trim() && !p.media.length) return "empty";
  if (r.needs === "video" && !videos.length) return "needs_video";
  if (r.needs === "media" && !p.media.length) return "needs_media";
  if (r.title && !p.title.trim()) return "needs_title";
  if ([...p.body].length > r.text) return "text_too_long";
  if (images && !r.images) return "no_images";
  if (!r.mix && videos.length && images) return "no_mix";
  if (!r.mix && videos.length > 1) return "one_video";
  if (p.media.length > Math.max(1, r.images)) return "too_many";
  if (videos.some((v) => v.mime !== "video/mp4")) return "mp4_only";
  if (r.ratio && p.media.some((m) => !isVideo(m) && m.width && m.height && (m.width / m.height < r.ratio![0] - 0.01 || m.width / m.height > r.ratio![1] + 0.01))) return "ratio";
  return "";
}

const PROBLEMS: Record<string, string> = {
  empty: "Écrivez un texte ou ajoutez une photo.",
  needs_video: "Il faut une vidéo.",
  needs_media: "Il faut une photo ou une vidéo.",
  needs_title: "Il faut un titre.",
  text_too_long: "Le texte est trop long ({n} caractères au maximum).",
  no_images: "Les photos ne sont pas acceptées, seulement une vidéo.",
  no_mix: "Photos et vidéo ne peuvent pas aller ensemble.",
  one_video: "Une seule vidéo par publication.",
  too_many: "Trop de fichiers ({n} au maximum).",
  mp4_only: "La vidéo doit être au format MP4.",
  ratio: "Photo trop haute ou trop large : recadrez-la entre 4:5 et 1,91:1.",
  reconnect: "Ce compte doit être reconnecté.",
};
export const problemText = (code: string, r?: Rule) => tr(PROBLEMS[code] ?? code, { n: (code === "too_many" ? Math.max(1, r?.images ?? 1) : r?.text ?? 0).toLocaleString(uiLocale()) });

const FAILURES: Record<string, string> = {
  unsure: "La connexion a été coupée au moment de publier. Regardez sur le réseau si la publication y est avant de la refaire.",
  reconnect: "L’accès à ce compte a expiré ou a été retiré. Reconnectez-le, puis réessayez.",
  account_removed: "Ce compte n’est plus connecté à PSIPROD.",
  timeout: "Le réseau n’a pas fini de préparer la vidéo.",
  unreachable: "Le réseau n’a pas répondu.",
  file_unreadable: "Le fichier n’a pas pu être lu. A-t-il été supprimé de la médiathèque ?",
};
/** Our own message, or the network's words as they came. */
export const failureText = (error: string) => (FAILURES[error] ? tr(FAILURES[error]) : error);

const STATUS: Record<PostStatus, { label: string; tone: "neutral" | "amber" | "green" | "red" | "blue" }> = {
  draft: { label: "Brouillon", tone: "neutral" },
  scheduled: { label: "Programmée", tone: "blue" },
  publishing: { label: "En cours d’envoi", tone: "amber" },
  done: { label: "Publiée", tone: "green" },
  partial: { label: "Publiée en partie", tone: "amber" },
  failed: { label: "Échec", tone: "red" },
};
/** Everything went to TikTok's drafts: nothing is public yet. */
const onlyDrafts = (p: SocialPost) => p.status === "done" && p.targets.length > 0 && p.targets.every((t) => t.status === "inbox");
export const PostStatusPill = ({ post }: { post: SocialPost }) => (onlyDrafts(post) ? <Pill tone="amber">À finir dans TikTok</Pill> : <Pill tone={STATUS[post.status].tone}>{STATUS[post.status].label}</Pill>);

const COLOR: Record<Network, string> = { facebook: "bg-[#1877f2]", instagram: "bg-[linear-gradient(45deg,#f58529,#dd2a7b_50%,#8134af)]", youtube: "bg-[#ff0033]", linkedin: "bg-[#0a66c2]", tiktok: "bg-black dark:ring-1 dark:ring-white/25" };
export function NetworkIcon({ network, className = "h-6 w-6" }: { network: Network; className?: string }) {
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-full text-white", COLOR[network], className)} title={socialLabel(network)}>
      <SocialIcon name={network} className="h-[58%] w-[58%]" />
    </span>
  );
}

/** Picture of the account with the sign of its network. The networks' picture addresses expire: the first letter takes over. */
export function AccountPicture({ account, size = 40 }: { account: Pick<Account, "network" | "name" | "avatar">; size?: number }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [account.avatar]);
  return (
    <span className="relative shrink-0" style={{ width: size, height: size }}>
      {account.avatar && !broken ? (
        <img src={account.avatar} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="h-full w-full rounded-full object-cover" />
      ) : (
        <span className="grid h-full w-full place-items-center rounded-full bg-fg/[0.08] text-sm font-semibold text-fg/60">{(account.name || "?").slice(0, 1).toUpperCase()}</span>
      )}
      <NetworkIcon network={account.network} className="absolute -bottom-1 -end-1 h-[18px] w-[18px] ring-2 ring-surface" />
    </span>
  );
}

/** Date and time on this device's clock, as everybody reads it. */
export const whenText = (ms: number) => new Date(ms).toLocaleString(uiLocale(), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const compact = (n: number | null) => (n === null ? "—" : n.toLocaleString(uiLocale(), { notation: "compact", maximumFractionDigits: 1 }));
/** When a post went out, or will. */
export const dateOf = (p: SocialPost) => p.published_at ?? p.scheduled_at;
