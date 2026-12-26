import { useEffect, useState } from "react";
import { SocialIcon, socialLabel } from "../../components/Icons";
import { cn } from "../../lib/utils";
import { Pill } from "../biz/components";
import { tr, uiLocale } from "../i18n";

export type Network = "facebook" | "instagram" | "youtube" | "linkedin" | "tiktok";
export type Media = { path: string; mime: string; width: number; height: number; alt?: string; /** The same photo in a shape Instagram accepts. */ frame?: { path: string; width: number; height: number } };
export type Options = { hashtags: string[]; texts: Partial<Record<Network, string>>; stories: Network[]; comment: string; collaborators: string[]; cover: Media | null; visibility: "public" | "unlisted" | "private" };
export type HashtagGroup = { id: number; name: string; hashtags: string[] };
export type Rule = { text: number; tags: number; story: boolean; comment: boolean; images: number; video: boolean; mix: boolean; needs: "" | "media"; title: boolean; ratio?: [number, number] };
/** `null` stands for PSIPROD itself. */
export type ClientId = number | null;
export type SocialClient = { id: number; name: string };
export type Account = { id: number; client_id: ClientId; client_name?: string; /** Not through Zernio. */ direct?: boolean; network: Network; name: string; handle: string; avatar: string; followers: number | null; connected_by: string; ends_at: number | null; status: "ok" | "reconnect"; is_new?: boolean };
export type Target = { id: number; account_id: number | null; network: Network; name: string; status: "waiting" | "working" | "published" | "inbox" | "failed"; permalink: string; error: string; likes: number | null; comments: number | null; shares: number | null; views: number | null };
export type PostStatus = "draft" | "scheduled" | "publishing" | "done" | "partial" | "failed";
export type SocialPost = { id: number; client_id: ClientId; title: string; body: string; media: Media[]; options: Options; status: PostStatus; scheduled_at: number | null; published_at: number | null; author_name: string; targets: Target[] };
/** `direct`: with PSIPROD's own app at the network, once its keys are there (`ready`); else through Zernio. */
export type Provider = { id: string; networks: Network[]; direct: boolean; ready: boolean };
/** Name of a way to connect, in the address and in the server's answer. */
export const wayOf = (p: Provider) => (p.direct ? `direct.${p.id}` : p.id);
export type Overview = { rules: Record<Network, Rule>; clients: SocialClient[]; accounts: Account[]; posts: SocialPost[]; groups: HashtagGroup[]; connect: boolean; /** Accounts are connected through Zernio. */ zernio: boolean; providers: Provider[]; /** Where every network sends the person back. */ redirect: string };

/** Where the sign-in in progress is kept until the network sends the person back. */
export const CONNECTING = "psi-social-connect";

export const isVideo = (m: { mime: string }) => m.mime.startsWith("video/");

export const NO_OPTIONS: Options = { hashtags: [], texts: {}, stories: [], comment: "", collaborators: [], cover: null, visibility: "public" };
type Written = { title: string; body: string; media: Media[]; options: Options };

/** The hashtags of a typed or pasted text, without #. */
export const hashtagsIn = (s: string) => [...new Set(s.split(/[\s,،#]+/).map((t) => t.replace(/[^\p{L}\p{M}\p{N}_]/gu, "")).filter(Boolean))];

/** The text as this network gets it: its own version if there is one, then the hashtags it accepts. Same as textFor in api/_lib/social-networks.js. */
export function textFor(network: Network, r: Rule, p: Written) {
  const text = (p.options.texts[network] ?? p.body).trim();
  const written = (text.match(/#[\p{L}\p{M}\p{N}_]+/gu) ?? []).map((t) => t.slice(1).toLowerCase());
  const tags = p.options.hashtags.filter((t) => !written.includes(t.toLowerCase())).slice(0, Math.max(0, r.tags - written.length));
  return [text, tags.map((t) => `#${t}`).join(" ")].filter(Boolean).join("\n\n");
}

/** Why this network would refuse the post, or "". Same checks as problemOf in api/_lib/social-networks.js, which decides, except the shape of photos, which `framed` solves. */
export function problemOf(network: Network, r: Rule, p: Written): string {
  const videos = p.media.filter(isVideo);
  const images = p.media.length - videos.length;
  if (r.story && p.options.stories.includes(network)) return p.media.length !== 1 ? "story_one" : videos.some((v) => v.mime !== "video/mp4") ? "mp4_only" : "";
  const text = textFor(network, r, p);
  if (!text && !p.media.length) return "empty";
  if (r.needs === "media" && !p.media.length) return "needs_media";
  if ([...text].length > r.text) return "text_too_long";
  if (!r.mix && videos.length && images) return "no_mix";
  if (!r.mix && videos.length > 1) return "one_video";
  if (p.media.length > Math.max(1, r.images)) return "too_many";
  if (videos.some((v) => v.mime !== "video/mp4")) return "mp4_only";
  return "";
}

/** Instagram wants photos between two shapes. */
export const wantsFrame = (r: Rule, m: Media) => !!r.ratio && !isVideo(m) && !m.frame && m.width > 0 && m.height > 0 && (m.width / m.height < r.ratio[0] - 0.01 || m.width / m.height > r.ratio[1] + 0.01);

/** Without a video, YouTube gets a post of the Community, which the person finishes there. */
export const isCommunity = (network: Network, media: Media[]) => network === "youtube" && !media.some(isVideo);

/** The title YouTube gets when none is written: the first line of its text. Same as forNetwork in api/_lib/social-networks.js. */
export const titleOf = (p: Written) => p.title.trim() || [...((p.options.texts.youtube ?? p.body).split("\n").map((l) => l.trim()).find(Boolean) ?? "")].slice(0, 100).join("");

const PROBLEMS: Record<string, string> = {
  story_one: "Une story, c’est une seule photo ou vidéo.",
  empty: "Écrivez un texte ou ajoutez une photo.",
  needs_media: "Il faut une photo ou une vidéo.",
  text_too_long: "Le texte est trop long ({n} caractères au maximum).",
  no_mix: "Photos et vidéo ne peuvent pas aller ensemble.",
  one_video: "Une seule vidéo par publication.",
  too_many: "Trop de fichiers ({n} au maximum).",
  mp4_only: "La vidéo doit être au format MP4.",
  ratio: "Photo trop haute ou trop large : recadrez-la entre 4:5 et 1,91:1.",
  reconnect: "Ce compte doit être reconnecté.",
};
export const problemText = (code: string, r?: Rule) => tr(PROBLEMS[code] ?? code, { n: (code === "too_many" ? Math.max(1, r?.images ?? 1) : r?.text ?? 0).toLocaleString(uiLocale()) });

const FAILURES: Record<string, string> = {
  comment_failed: "Publiée, mais le premier commentaire a été refusé : ajoutez-le sur le réseau.",
  cover_failed: "Publiée, mais YouTube a refusé la couverture : la chaîne doit être vérifiée par téléphone.",
  unsure: "La connexion a été coupée au moment de publier. Regardez sur le réseau si la publication y est avant de la refaire.",
  reconnect: "L’accès à ce compte a expiré ou a été retiré. Reconnectez-le, puis réessayez.",
  account_removed: "Ce compte n’est plus connecté à PSIPROD.",
  timeout: "Le réseau n’a pas fini de préparer la vidéo.",
  unreachable: "Le réseau n’a pas répondu.",
  duplicate: "Le même contenu vient déjà d’être publié sur ce compte. Changez le texte pour le republier.",
  zernio_limit: "Zernio demande un paiement : les 2 comptes gratuits sont dépassés ou un paiement n’est pas passé. Regardez sur zernio.com.",
  zernio_key: "La clé de Zernio manque ou n’est plus valable. Un administrateur la change dans l’onglet Comptes.",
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
export const toFinish = (networks: Network[]) => (networks.every((n) => n === "tiktok") ? "À finir dans TikTok" : networks.every((n) => n === "youtube") ? "À finir dans YouTube" : "À finir à la main");
/** Everything waits for the person, in TikTok or YouTube: nothing is public yet. */
const onlyDrafts = (p: SocialPost) => p.status === "done" && p.targets.length > 0 && p.targets.every((t) => t.status === "inbox");
export const PostStatusPill = ({ post }: { post: SocialPost }) => (onlyDrafts(post) ? <Pill tone="amber">{toFinish(post.targets.map((t) => t.network))}</Pill> : <Pill tone={STATUS[post.status].tone}>{STATUS[post.status].label}</Pill>);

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
