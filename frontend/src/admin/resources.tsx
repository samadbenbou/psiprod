import { Reorder, useDragControls } from "motion/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { SERVICE_ICON_NAMES, ServiceIcon } from "../components/Icons";
import { Photo } from "../components/Photo";
import { HISTORY_ICON_NAMES, HistoryIcon } from "../components/sections/HistoryIcons";
import { api } from "../lib/api";
import type { Lang } from "../lib/types";
import { cn } from "../lib/utils";
import { FaqLanguagesButton, LangChips, faqLangSummary } from "./chat/FaqLanguages";
import { CaptionsField, SeoField, TrTextField } from "./marketing/fields";
import { AiAssist } from "./ai";
import { FixItemButton, FixListButton } from "./AiFix";
import { GalleryField, MediaField, MediaThumb } from "./media";
import { ProductionVideosPanel, VideoLinkField, VideoThumb, YoutubeImportButton, videoSourceLabel } from "./videos";
import {
  ADMIN_LANGS,
  Badge,
  Button,
  Card,
  Empty,
  Field,
  Icon,
  IconButton,
  Input,
  LangTabs,
  Loading,
  PageHeader,
  SaveBar,
  Select,
  Textarea,
  Toggle,
  useFeedback,
  useLoad,
  useUnsavedWarning,
} from "./ui";
import { useAdmin } from "./context";
import { tr, trNode } from "./i18n";
import { useRowSelect, type RowProps } from "./select";
import { SkillsInput, splitList } from "./skills";
import { useGoBack } from "../lib/go-back";
import { TOUCH_APP } from "../lib/swipe";

type Row = Record<string, unknown> & { id: number };

type FieldType = "text" | "price" | "textarea" | "url" | "toggle" | "image" | "video" | "gallery" | "service" | "icon" | "historyicon" | "date" | "select" | "seo" | "captions" | "trtext" | "ref" | "videolink" | "videos" | "skills";

type FieldDef = {
  label: string;
  type: FieldType;
  /** Choices of a "select" field. */
  options?: { value: string; label: string }[];
  /** Resource a "ref" field chooses from (e.g. "productions"); one ref resource per content type. */
  ref?: string;
  tr?: boolean;
  required?: boolean;
  hint?: string;
  rows?: number;
  placeholder?: string;
  aspect?: string;
};

type CardDef = { title: string; description?: string; fields: string[]; translated?: boolean };

export type ResourceDef = {
  key: string;
  label: string;
  singular: string;
  icon: string;
  description: string;
  fields: Record<string, FieldDef>;
  main: CardDef[];
  side: CardDef[];
  defaults: Record<string, unknown>;
  title: (r: Row) => string;
  subtitle?: (r: Row, ctx: { services: Row[]; refs: Row[] }) => string;
  image?: (r: Row) => string;
  imageFit?: "cover" | "contain";
  viewUrl?: (r: Row, ctx: { refs: Row[] }) => string;
  /** Module required on the API (see AdminCtx.has). */
  feature?: string;
  /** List grouped by (and filtered on) a "ref" field, e.g. videos by production; ?<param>=<id> selects a group. */
  group?: { field: string; ref: string; param: string; all: string };
  /** Custom list thumbnail. */
  thumb?: (r: Row) => ReactNode;
  /** Extra buttons in the list header. */
  listActions?: (ctx: { refs: Row[]; group: string; reload: () => void }) => ReactNode;
};

const trKeys = (name: string) => ADMIN_LANGS.map((l) => `${name}_${l.code}`);
const trDefaults = (...names: string[]) => Object.fromEntries(names.flatMap((n) => trKeys(n).map((k) => [k, ""])));

/**
 * Optional translated fields edited by a custom field ("seo", "trtext"): stored as plain per-language
 * fields so they are saved, but never counted as missing translations.
 */
const hiddenTr = (...names: string[]): Record<string, FieldDef> => Object.fromEntries(names.flatMap((n) => trKeys(n).map((k) => [k, { label: k, type: "text" as FieldType }])));
/** SEO card fields: meta title + description per language, edited by the "seo" field. */
const SEO_FIELDS: Record<string, FieldDef> = {
  seo: { label: "Search engine (SEO)", type: "seo" },
  ...hiddenTr("seo_title", "seo_description", "seo_keywords"),
  // Edited by the "seo" field too (social image, canonical, noindex): saved, never rendered on their own.
  og_image: { label: "og_image", type: "text" },
  canonical_url: { label: "canonical_url", type: "text" },
  noindex: { label: "noindex", type: "toggle" },
};
const SEO_DEFAULTS = { og_image: "", canonical_url: "", noindex: false };
const SEO_CARD: CardDef = { title: "Search engine (SEO)", description: "Google title & description. Leave empty to use the title and summary.", fields: ["seo"], translated: true };

/** Disciplines (team.department / jobs.department), labelled on the website by texts team.dept.<value>. */
export const TEAM_DEPARTMENTS = [
  { value: "", label: "— None —" },
  { value: "direction", label: "Creative direction" },
  { value: "design", label: "Design (graphic, UI/UX)" },
  { value: "development", label: "Development (web & apps)" },
  { value: "film", label: "Film & photography" },
  { value: "3d", label: "3D & motion" },
  { value: "content", label: "Content writing" },
  { value: "marketing", label: "Marketing" },
  { value: "sales", label: "Sales" },
  { value: "sound", label: "Sound & music" },
  { value: "events", label: "Events" },
  { value: "production", label: "Production" },
];

export const RESOURCES: Record<string, ResourceDef> = {
  projects: {
    key: "projects",
    label: "Projects",
    singular: "project",
    icon: "projects",
    description: "Case studies shown on the Works pages. Drag to reorder; featured projects appear in the home page slider.",
    fields: {
      title: { label: "Title", type: "text", tr: true, required: true },
      location: { label: "Location", type: "text", tr: true, placeholder: "Casablanca, Morocco" },
      summary: { label: "Short summary", type: "textarea", tr: true, rows: 3, hint: "One or two sentences, shown on the project page intro." },
      body: { label: "Story", type: "textarea", tr: true, rows: 9, hint: "Leave an empty line between paragraphs." },
      slug: { label: "URL slug", type: "text", hint: "Leave empty to generate it from the English title." },
      service_id: { label: "Service", type: "service" },
      client: { label: "Client", type: "text" },
      year: { label: "Year", type: "text", placeholder: "2025" },
      featured: { label: "Featured on home page", type: "toggle" },
      active: { label: "Published", type: "toggle", hint: "Hidden projects are not shown on the website." },
      cover: { label: "Cover image", type: "image", hint: "Landscape image, ideally 1600 px wide or more." },
      gallery: { label: "Gallery", type: "gallery", hint: "Images shown on the project page, in this order. Visitors can open them full screen." },
      gallery_captions: { label: "Image captions", type: "captions", hint: "Optional. Shown under each image and in the full-screen viewer (also used as image descriptions for Google)." },
      video_url: { label: "Video", type: "video", hint: "YouTube or Vimeo link, or an uploaded MP4." },
      scope: { label: "Scope of work", type: "trtext", rows: 6, placeholder: "Brand strategy\nLogo & visual identity\nBrand guidelines", hint: "Optional. One deliverable per line, shown as a numbered list on the project page." },
      ...hiddenTr("scope"),
      tools: { label: "Tools & software", type: "skills" },
      behance_url: { label: "Behance link", type: "url", placeholder: "https://www.behance.net/gallery/…", hint: "Adds a “View on Behance” button." },
      ...SEO_FIELDS,
    },
    main: [
      { title: "Content", fields: ["title", "location", "summary", "body", "scope"], translated: true },
      { title: "Gallery & video", fields: ["gallery", "gallery_captions", "video_url"] },
      SEO_CARD,
    ],
    side: [
      { title: "Publishing", fields: ["active", "featured"] },
      { title: "Details", fields: ["service_id", "client", "year", "slug"] },
      { title: "Tools & links", fields: ["tools", "behance_url"] },
      { title: "Cover", fields: ["cover"] },
    ],
    defaults: { slug: "", service_id: null, client: "", year: String(new Date().getFullYear()), cover: "", gallery: [], gallery_captions: {}, video_url: "", tools: "", behance_url: "", featured: false, active: true, ...trDefaults("title", "location", "summary", "body", "scope", "seo_title", "seo_description", "seo_keywords"), ...SEO_DEFAULTS },
    title: (r) => String(r.title_en || "Untitled"),
    subtitle: (r, { services }) => [r.client, services.find((s) => s.id === r.service_id)?.title_en, r.year].filter(Boolean).join(" · "),
    image: (r) => String(r.cover || ""),
    viewUrl: (r) => `/en/works/${r.slug}`,
  },
  services: {
    key: "services",
    label: "Services",
    singular: "service",
    icon: "services",
    description: "The agency's services, shown on the home page and the Services pages.",
    fields: {
      title: { label: "Title", type: "text", tr: true, required: true },
      summary: { label: "Short description", type: "textarea", tr: true, rows: 3 },
      body: { label: "Page text", type: "textarea", tr: true, rows: 8, hint: "Leave an empty line between paragraphs." },
      deliverables: { label: "What we deliver", type: "textarea", tr: true, rows: 6, hint: "One item per line." },
      slug: { label: "URL slug", type: "text", hint: "Leave empty to generate it from the English title." },
      icon: { label: "Icon", type: "icon" },
      image: { label: "Image", type: "image" },
      active: { label: "Published", type: "toggle" },
      online_price: { label: "Online price (MAD)", type: "price", placeholder: "On quote", hint: "VAT included. Shown on the website. With a price here, a client who books with a promo code gets the quote by e-mail at once. Leave empty for “On quote”: you set the amount in the booking." },
      ...SEO_FIELDS,
    },
    main: [{ title: "Content", fields: ["title", "summary", "body", "deliverables"], translated: true }, SEO_CARD],
    side: [
      { title: "Publishing", fields: ["active", "slug"] },
      { title: "Online booking", fields: ["online_price"] },
      { title: "Appearance", fields: ["icon", "image"] },
    ],
    defaults: { slug: "", icon: "branding", image: "", online_price: 0, active: true, ...trDefaults("title", "summary", "body", "deliverables", "seo_title", "seo_description", "seo_keywords"), ...SEO_DEFAULTS },
    title: (r) => String(r.title_en || "Untitled"),
    subtitle: (r) => String(r.summary_en || "").slice(0, 110),
    image: (r) => String(r.image || ""),
    viewUrl: (r) => `/en/services/${r.slug}`,
  },
  productions: {
    key: "productions",
    label: "Productions",
    singular: "production",
    icon: "video",
    description: "PSIPROD's own channels and productions (PSI Records, documentaries, podcasts…), shown in the Productions menu.",
    fields: {
      title: { label: "Title", type: "text", tr: true, required: true },
      kind: { label: "Type", type: "text", tr: true, placeholder: "YouTube channel, Podcast, Documentary…" },
      summary: { label: "Short description", type: "textarea", tr: true, rows: 3 },
      body: { label: "Page text", type: "textarea", tr: true, rows: 8, hint: "Leave an empty line between paragraphs." },
      slug: { label: "URL slug", type: "text", hint: "Leave empty to generate it from the English title." },
      active: { label: "Published", type: "toggle" },
      channel_url: { label: "Channel link", type: "url", placeholder: "https://www.youtube.com/@…", hint: "A YouTube channel link adds “Watch on YouTube” and “Subscribe” buttons; any other link shows “Visit the channel”." },
      cover: { label: "Cover image", type: "image" },
      logo: { label: "Logo", type: "image", aspect: "aspect-[2/1]", hint: "Optional." },
      video_url: { label: "Featured video", type: "video", hint: "YouTube or Vimeo link, or an uploaded MP4." },
      gallery: { label: "Gallery", type: "gallery" },
      videos: { label: "Channel videos", type: "videos" },
      ...SEO_FIELDS,
    },
    main: [
      { title: "Content", fields: ["title", "kind", "summary", "body"], translated: true },
      { title: "Video & gallery", fields: ["video_url", "gallery"] },
      SEO_CARD,
    ],
    side: [
      { title: "Publishing", fields: ["active", "slug", "channel_url"] },
      { title: "Channel videos", description: "Videos played on the production page, like a YouTube channel.", fields: ["videos"] },
      { title: "Images", fields: ["cover", "logo"] },
    ],
    defaults: { slug: "", cover: "", logo: "", channel_url: "", video_url: "", gallery: [], active: true, ...trDefaults("title", "kind", "summary", "body", "seo_title", "seo_description", "seo_keywords"), ...SEO_DEFAULTS },
    title: (r) => String(r.title_en || "Untitled"),
    subtitle: (r) => [r.kind_en, r.summary_en].filter(Boolean).join(" — ").slice(0, 120),
    image: (r) => String(r.cover || ""),
    viewUrl: (r) => `/en/productions/${r.slug}`,
  },
  production_videos: {
    key: "production_videos",
    label: "Videos",
    singular: "video",
    icon: "monitor",
    description:
      "Videos of each production, played on its page like a YouTube channel: paste a YouTube or Vimeo link, or upload an MP4. Choose a production to reorder its videos. The featured video (otherwise the first one) opens the page.",
    fields: {
      title: { label: "Title", type: "text", tr: true, required: true },
      description: { label: "Description", type: "textarea", tr: true, rows: 6, hint: "Shown next to the player. Links become clickable." },
      production_id: { label: "Production", type: "ref", ref: "productions", required: true },
      video_url: { label: "Video", type: "videolink", required: true, hint: "YouTube link (watch, youtu.be, shorts), Vimeo link, or an MP4/WebM from the media library." },
      thumbnail: { label: "Thumbnail", type: "image", aspect: "aspect-video", hint: "Filled automatically from YouTube links; left empty, the YouTube thumbnail is used. For uploaded videos, choose a 16:9 image." },
      duration: { label: "Duration", type: "text", placeholder: "12:34", hint: "Shown on the video card (min:sec or h:mm:ss)." },
      published_at: { label: "Publication date", type: "date" },
      featured: { label: "Featured video", type: "toggle", hint: "Opens the production page instead of the first video." },
      active: { label: "Published", type: "toggle" },
      slug: { label: "URL slug", type: "text", hint: "Used in the share link (…?v=slug). Leave empty to generate it from the English title." },
    },
    main: [
      { title: "Video", fields: ["video_url"] },
      { title: "Title & description", fields: ["title", "description"], translated: true },
    ],
    side: [
      { title: "Publishing", fields: ["production_id", "active", "featured", "published_at", "slug"] },
      { title: "Thumbnail", fields: ["thumbnail", "duration"] },
    ],
    defaults: { production_id: null, slug: "", video_url: "", thumbnail: "", duration: "", published_at: new Date().toISOString().slice(0, 10), featured: false, active: true, ...trDefaults("title", "description") },
    title: (r) => String(r.title_en || "Untitled"),
    subtitle: (r, { refs }) => [refs.find((p) => p.id === r.production_id)?.title_en, r.published_at, r.duration, videoSourceLabel(r.video_url)].filter(Boolean).join(" · "),
    image: (r) => String(r.thumbnail || r.video_url || ""),
    thumb: (r) => <VideoThumb row={r} className="h-full w-full" />,
    viewUrl: (r, { refs }) => {
      const p = refs.find((x) => x.id === r.production_id);
      return p?.active ? `/en/productions/${p.slug}?v=${r.slug}` : "";
    },
    group: { field: "production_id", ref: "productions", param: "production", all: "All productions" },
    listActions: ({ refs, group, reload }) => <YoutubeImportButton productions={refs} production={group} onDone={reload} />,
  },
  artists: {
    key: "artists",
    label: "Artists",
    singular: "artist",
    icon: "star",
    description: "Music artists shown on the Artists page.",
    fields: {
      name: { label: "Name", type: "text", required: true },
      genre: { label: "Genre / role", type: "text", tr: true, placeholder: "Pop music artist" },
      url: { label: "Link", type: "url", placeholder: "https://…", hint: "Optional: YouTube, Instagram, Spotify…" },
      photo: { label: "Photo", type: "image", aspect: "aspect-[3/4]", hint: "Portrait photo." },
      active: { label: "Published", type: "toggle" },
    },
    main: [{ title: "Artist", fields: ["genre"], translated: true }],
    side: [
      { title: "Details", fields: ["name", "url", "active"] },
      { title: "Photo", fields: ["photo"] },
    ],
    defaults: { name: "", photo: "", url: "", active: true, ...trDefaults("genre") },
    title: (r) => String(r.name || "Untitled"),
    subtitle: (r) => String(r.genre_en || ""),
    image: (r) => String(r.photo || ""),
  },
  posts: {
    key: "posts",
    label: "Blog",
    singular: "article",
    icon: "texts",
    description: "Articles shown on the Blog page and in the “Recent news” section of the home page.",
    fields: {
      title: { label: "Title", type: "text", tr: true, required: true },
      excerpt: { label: "Excerpt", type: "textarea", tr: true, rows: 3, hint: "Short introduction shown on the blog cards." },
      body: { label: "Article", type: "textarea", tr: true, rows: 16, hint: "Formatting: “## ” at the start of a line makes a heading (2 headings or more add a table of contents), “### ” a sub-heading, “- ” a bullet point, “1. ” a numbered step, an empty line a new paragraph, **text** bold. Links: [text](/fr/contact) for a page of the website, [text](https://…) for another website (opens in a new tab). A “## FAQ” section of “### Question” lines, each followed by its answer, becomes questions & answers (also given to Google)." },
      slug: { label: "URL slug", type: "text", hint: "Leave empty to generate it from the English title." },
      service_id: { label: "Category", type: "service" },
      published_at: { label: "Publication date", type: "date" },
      active: { label: "Published", type: "toggle", hint: "Unpublished articles are drafts." },
      featured: { label: "Featured article", type: "toggle", hint: "Shown large at the top of the blog." },
      cover: { label: "Cover image", type: "image", hint: "Also used when the article is shared on social media (1200×630 works best)." },
      author: { label: "Author", type: "text", placeholder: "Name of the writer", hint: "Shown on the article and given to Google." },
      tags: { label: "Tags", type: "text", placeholder: "Branding, 3D, Events", hint: "Comma-separated. Used for related articles and search." },
      ...SEO_FIELDS,
    },
    main: [{ title: "Article", fields: ["title", "excerpt", "body"], translated: true }, SEO_CARD],
    side: [
      { title: "Publishing", fields: ["active", "featured", "published_at", "service_id", "slug"] },
      { title: "Author & tags", fields: ["author", "tags"] },
      { title: "Cover", fields: ["cover"] },
    ],
    defaults: { slug: "", service_id: null, cover: "", author: "", tags: "", featured: false, published_at: new Date().toISOString().slice(0, 10), active: true, ...trDefaults("title", "excerpt", "body", "seo_title", "seo_description", "seo_keywords"), ...SEO_DEFAULTS },
    title: (r) => String(r.title_en || "Untitled"),
    subtitle: (r, { services }) => [r.published_at, services.find((s) => s.id === r.service_id)?.title_en].filter(Boolean).join(" · "),
    image: (r) => String(r.cover || ""),
    viewUrl: (r) => `/en/blog/${r.slug}`,
  },
  pages: {
    key: "pages",
    label: "Pages",
    singular: "page",
    icon: "file",
    description: "Text pages such as Join us, Privacy policy and Terms of use, and landing pages for Google (pages with a cover image). Each page is available at /en/<slug>.",
    fields: {
      title: { label: "Title", type: "text", tr: true, required: true },
      body: { label: "Text", type: "textarea", tr: true, rows: 22, hint: "Formatting: “## ” at the start of a line makes a heading, “- ” makes a bullet point, an empty line starts a new paragraph. E-mail addresses become links. With a cover image, the page also accepts the formatting of blog articles: **bold**, [text](/fr/contact) links and a “## FAQ” section." },
      cover: { label: "Cover image", type: "image", hint: "With a cover image, the page is shown as a landing page, listed at the bottom of the website." },
      service_id: { label: "Service", type: "service" },
      slug: { label: "URL slug", type: "text", hint: "Leave empty to generate it from the English title. The footer links use join-us, privacy-policy and terms-and-use." },
      active: { label: "Published", type: "toggle" },
      ...SEO_FIELDS,
    },
    main: [{ title: "Page", fields: ["title", "body"], translated: true }, SEO_CARD],
    side: [
      { title: "Publishing", fields: ["active", "slug"] },
      { title: "Landing page", fields: ["cover", "service_id"] },
    ],
    defaults: { slug: "", service_id: null, cover: "", active: true, ...trDefaults("title", "body", "seo_title", "seo_description", "seo_keywords"), ...SEO_DEFAULTS },
    title: (r) => String(r.title_en || "Untitled"),
    subtitle: (r) => `/${r.slug}`,
    viewUrl: (r) => `/en/${r.slug}`,
  },
  clients: {
    key: "clients",
    label: "Clients",
    singular: "client",
    icon: "clients",
    description: "Client logos shown in the logo wall and the Clients page.",
    fields: {
      name: { label: "Name", type: "text", required: true },
      url: { label: "Website", type: "url", placeholder: "https://…" },
      logo: { label: "Logo", type: "image", hint: "White logo on a transparent background (PNG, WEBP or SVG) — it is displayed on dark backgrounds.", aspect: "aspect-[2/1]" },
      active: { label: "Published", type: "toggle" },
    },
    main: [{ title: "Client", fields: ["name", "url", "logo"] }],
    side: [{ title: "Publishing", fields: ["active"] }],
    defaults: { name: "", logo: "", url: "", active: true },
    title: (r) => String(r.name || "Untitled"),
    subtitle: (r) => String(r.url || ""),
    image: (r) => String(r.logo || ""),
    imageFit: "contain",
  },
  milestones: {
    key: "milestones",
    label: "Timeline",
    singular: "milestone",
    icon: "milestones",
    description: "The history timeline on the home and About pages.",
    fields: {
      year: { label: "Year", type: "text", required: true, placeholder: "2025" },
      place: { label: "Place", type: "text", tr: true },
      text: { label: "Description", type: "textarea", tr: true, rows: 4 },
      icon: { label: "Icon", type: "historyicon" },
      active: { label: "Published", type: "toggle" },
    },
    main: [{ title: "Milestone", fields: ["place", "text"], translated: true }],
    side: [{ title: "Details", fields: ["year", "icon", "active"] }],
    defaults: { year: "", icon: "star", active: true, ...trDefaults("place", "text") },
    title: (r) => `${r.year} — ${r.place_en || ""}`,
    subtitle: (r) => String(r.text_en || "").slice(0, 120),
  },
  team: {
    key: "team",
    label: "Team",
    singular: "team member",
    icon: "team",
    description: "People shown on the About and Team pages, grouped by discipline on the Team page. Drag to reorder.",
    fields: {
      name: { label: "Name", type: "text", required: true },
      role: { label: "Role", type: "text", tr: true, placeholder: "Creative director, Filmmaker, Content writer…" },
      bio: { label: "Short bio", type: "textarea", tr: true, rows: 4 },
      department: { label: "Discipline", type: "select", options: TEAM_DEPARTMENTS, hint: "The Team page groups people by discipline." },
      skills: { label: "Skills & tools", type: "skills" },
      linkedin: { label: "LinkedIn", type: "url", placeholder: "https://www.linkedin.com/in/…" },
      portfolio: { label: "Portfolio", type: "url", placeholder: "https://www.behance.net/…" },
      photo: { label: "Photo", type: "image", aspect: "aspect-square", hint: "One photo everywhere: also used for this person's account, mailbox, signature and live chat." },
      featured: { label: "Featured", type: "toggle", hint: "Shown first on the Team page." },
      active: { label: "Published", type: "toggle" },
    },
    main: [{ title: "Profile", fields: ["role", "bio"], translated: true }],
    side: [
      { title: "Details", fields: ["name", "department", "active", "featured"] },
      { title: "Links & skills", fields: ["skills", "linkedin", "portfolio"] },
      { title: "Photo", fields: ["photo"] },
    ],
    defaults: { name: "", photo: "", department: "", skills: "", linkedin: "", portfolio: "", featured: false, active: true, ...trDefaults("role", "bio") },
    title: (r) => String(r.name || "Untitled"),
    subtitle: (r) => [r.role_en, TEAM_DEPARTMENTS.find((d) => d.value === r.department && d.value)?.label].filter(Boolean).join(" · "),
    image: (r) => String(r.photo || ""),
  },
  jobs: {
    key: "jobs",
    label: "Job openings",
    singular: "job opening",
    icon: "briefcase",
    description: "Positions shown on the Careers page. Applications arrive in Applications. Unpublished offers are drafts; offers past their deadline disappear from the website automatically.",
    feature: "careers",
    fields: {
      title: { label: "Position", type: "text", tr: true, required: true, placeholder: "3D & Motion Designer" },
      summary: { label: "Short summary", type: "textarea", tr: true, rows: 3, hint: "One or two sentences, shown in the list of openings." },
      body: { label: "Description", type: "textarea", tr: true, rows: 12, hint: "“## ” at the start of a line makes a heading, “- ” makes a bullet point, an empty line starts a new paragraph." },
      requirements: { label: "Profile & requirements", type: "textarea", tr: true, rows: 7, hint: "One item per line, starting with “- ”." },
      benefits: { label: "What we offer", type: "textarea", tr: true, rows: 5, hint: "One item per line, starting with “- ”." },
      ...SEO_FIELDS,
      department: { label: "Team", type: "select", options: TEAM_DEPARTMENTS },
      city: { label: "City", type: "text", placeholder: "Casablanca" },
      location_type: { label: "Work mode", type: "select", options: [{ value: "onsite", label: "On site" }, { value: "hybrid", label: "Hybrid" }, { value: "remote", label: "Remote" }] },
      contract: {
        label: "Contract",
        type: "select",
        options: [
          { value: "cdi", label: "CDI (permanent)" },
          { value: "cdd", label: "CDD (fixed-term)" },
          { value: "freelance", label: "Freelance" },
          { value: "internship", label: "Internship (stage)" },
          { value: "part_time", label: "Part-time" },
        ],
      },
      experience: { label: "Experience", type: "text", placeholder: "2+ years" },
      salary: { label: "Salary", type: "text", placeholder: "Optional — e.g. 8 000 – 12 000 MAD / month", hint: "Leave empty to hide it." },
      deadline: { label: "Application deadline", type: "date", hint: "Optional. The offer is hidden from the website after this date." },
      slug: { label: "URL slug", type: "text", hint: "Leave empty to generate it from the English title." },
      featured: { label: "Highlight", type: "toggle", hint: "Shown first, with a “Hiring now” badge." },
      active: { label: "Published", type: "toggle", hint: "Unpublished offers are drafts." },
    },
    main: [
      { title: "Offer", fields: ["title", "summary", "body", "requirements", "benefits"], translated: true },
      SEO_CARD,
    ],
    side: [
      { title: "Publishing", fields: ["active", "featured", "deadline", "slug"] },
      { title: "Details", fields: ["department", "city", "location_type", "contract", "experience", "salary"] },
    ],
    defaults: {
      slug: "", department: "", city: "Casablanca", location_type: "onsite", contract: "cdi", experience: "", salary: "", deadline: null, featured: false, active: true,
      ...trDefaults("title", "summary", "body", "requirements", "benefits", "seo_title", "seo_description", "seo_keywords"), ...SEO_DEFAULTS,
    },
    title: (r) => String(r.title_en || "Untitled"),
    subtitle: (r) =>
      [
        TEAM_DEPARTMENTS.find((d) => d.value === r.department && d.value)?.label,
        r.city,
        String(r.contract || "").toUpperCase().replace("_", "-"),
        r.deadline ? `until ${String(r.deadline).slice(0, 10)}` : "",
      ]
        .filter(Boolean)
        .join(" · "),
    viewUrl: (r) => `/en/careers/${r.slug}`,
  },
  testimonials: {
    key: "testimonials",
    label: "Testimonials",
    singular: "testimonial",
    icon: "testimonials",
    description: "Client quotes. The testimonials section appears on the website as soon as one is published.",
    fields: {
      name: { label: "Person", type: "text", required: true },
      company: { label: "Company / role", type: "text" },
      quote: { label: "Quote", type: "textarea", tr: true, rows: 5 },
      photo: { label: "Photo", type: "image", aspect: "aspect-square" },
      active: { label: "Published", type: "toggle" },
    },
    main: [{ title: "Quote", fields: ["quote"], translated: true }],
    side: [
      { title: "Details", fields: ["name", "company", "active"] },
      { title: "Photo", fields: ["photo"] },
    ],
    defaults: { name: "", company: "", photo: "", active: true, ...trDefaults("quote") },
    title: (r) => String(r.name || "Untitled"),
    subtitle: (r) => [r.company, String(r.quote_en || "").slice(0, 90)].filter(Boolean).join(" — "),
    image: (r) => String(r.photo || ""),
  },
  faqs: {
    key: "faqs",
    feature: "chat",
    label: "FAQ & chat answers",
    singular: "question",
    icon: "messages",
    description:
      "General questions answered automatically by the website chat assistant. Write the question as visitors would ask it, and add keywords (any language) to help the assistant recognise it. Drag to reorder: the first four are suggested when the chat opens.",
    fields: {
      question: { label: "Question", type: "text", tr: true, required: true },
      answer: { label: "Answer", type: "textarea", tr: true, rows: 6, hint: "Plain text. E-mail addresses, phone numbers and links become clickable in the chat." },
      question_ary: { label: "Question in Darija", type: "text" },
      answer_ary: { label: "Answer in Darija", type: "textarea", rows: 5, hint: "Used when the visitor writes in Darija. If empty, the assistant answers in Arabic." },
      category: { label: "Category", type: "text", placeholder: "Services, Quotes & pricing, Process…" },
      keywords: {
        label: "Keywords",
        type: "textarea",
        rows: 4,
        hint: "Comma-separated words or phrases visitors may type, in any language — e.g. price, tarif, devis, سعر. Synonyms such as cost/prix/ثمن are already understood.",
      },
      link: { label: "“Learn more” link", type: "text", placeholder: "/services", hint: "Optional page shown under the answer, e.g. /contact or /services/branding (the language is added automatically)." },
      active: { label: "Active", type: "toggle", hint: "Inactive questions are never used by the assistant." },
    },
    main: [
      { title: "Question & answer", fields: ["question", "answer"], translated: true },
      { title: "Darija", fields: ["question_ary", "answer_ary"] },
    ],
    side: [
      { title: "Publishing", fields: ["active", "category"] },
      { title: "Matching", description: "Test how the assistant answers in Live chat → Settings.", fields: ["keywords", "link"] },
    ],
    defaults: { category: "", keywords: "", link: "", active: true, question_ary: "", answer_ary: "", ...trDefaults("question", "answer") },
    title: (r) => String(r.question_en || r.question_fr || r.question_ar || "Untitled"),
    subtitle: (r) => [faqLangSummary(r), r.category, Number(r.hits) ? `answered ${r.hits}×` : "", String(r.answer_en || "").slice(0, 80)].filter(Boolean).join(" · "),
    // EN / FR / AR translation status in the thumbnail slot, and a "to translate" counter in the header.
    image: () => "",
    thumb: (r) => <LangChips row={r} link={false} stacked />,
    listActions: () => <FaqLanguagesButton />,
  },
};

/* ================================================================== list */

function ListRow({ rowProps, def, row, services, refs = [], canDrag, onDragEnd, onToggle, onDelete }: { rowProps: RowProps; def: ResourceDef; row: Row; services: Row[]; refs?: Row[]; canDrag: boolean; onDragEnd: () => void; onToggle: () => void; onDelete: () => void }) {
  const controls = useDragControls();
  const img = def.image?.(row);
  const sub = def.subtitle?.(row, { services, refs });
  const badges = (row.featured === true || row.active === false) && (
    <>
      {row.featured === true && <Badge tone="red">{tr("Featured")}</Badge>}
      {row.active === false && <Badge>{tr("Hidden")}</Badge>}
    </>
  );
  return (
    <Reorder.Item
      {...rowProps}
      value={row}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDragEnd}
      className="relative flex items-center gap-3 border-b border-fg/[0.06] bg-surface px-3 py-2.5 last:border-b-0 sm:gap-4 sm:px-4"
      whileDrag={{ scale: 1.01, boxShadow: "0 12px 30px rgba(0,0,0,0.12)", zIndex: 10 }}
    >
      {canDrag && (
        <button type="button" className="hidden cursor-grab touch-none text-fg/25 hover:text-fg/60 active:cursor-grabbing sm:block" onPointerDown={(e) => controls.start(e)} aria-label={tr("Drag to reorder")}>
          <Icon name="grip" className="h-5 w-5" />
        </button>
      )}
      {def.image && (
        <Link to={`/admin/${def.key}/${row.id}`} className={cn("block h-12 w-16 shrink-0 overflow-hidden rounded-lg", def.imageFit === "contain" ? "bg-ink p-1.5" : "bg-fg/5")}>
          {def.thumb ? def.thumb(row) : <Photo src={img} loading="lazy" className={cn("h-full w-full", def.imageFit === "contain" ? "object-contain" : "object-cover")} fallback={<MediaThumb path="" className="h-full w-full" />} />}
        </Link>
      )}
      {def.key === "services" && (
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-ink text-white">
          <ServiceIcon name={String(row.icon || "")} className="h-5 w-5" />
        </span>
      )}
      <Link to={`/admin/${def.key}/${row.id}`} className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className={cn("truncate font-medium", !row.active && "text-fg/45")}>{def.title(row)}</span>
          {!TOUCH_APP && badges}
        </span>
        {TOUCH_APP ? (
          (sub || badges) && (
            <span className="mt-1 flex items-center gap-1.5 whitespace-nowrap text-[13px] text-fg/45">
              {badges}
              <span className="truncate">{sub}</span>
            </span>
          )
        ) : (
          sub && <span className="mt-0.5 block truncate text-[13px] text-fg/45">{sub}</span>
        )}
      </Link>
      {/* In the app: a touch opens the row, a swipe to the left edits or deletes it; "Published" is in the form. */}
      {!TOUCH_APP && <div className="flex shrink-0 items-center">
        <IconButton icon={row.active ? "eye" : "eyeOff"} label={row.active ? tr("Hide from website") : tr("Publish on website")} onClick={onToggle} />
        <Link to={`/admin/${def.key}/${row.id}`} title={tr("Edit")} className="grid h-8 w-8 place-items-center rounded-lg text-fg/55 hover:bg-fg/5 hover:text-fg">
          <Icon name="edit" className="h-4 w-4" />
        </Link>
        <IconButton icon="trash" label={tr("Delete")} onClick={onDelete} className="hover:text-brand" />
      </div>}
    </Reorder.Item>
  );
}

export function ResourceList({ def }: { def: ResourceDef }) {
  const fb = useFeedback();
  const nav = useNavigate();
  const { data, setData, loading, reload } = useLoad<{ items: Row[] }>(`admin/${def.key}`);
  const services = useLoad<{ items: Row[] }>(def.key === "projects" ? "admin/services" : null);
  const refs = useLoad<{ items: Row[] }>(def.group ? `admin/${def.group.ref}` : null);
  const refList = refs.data?.items ?? [];
  const [q, setQ] = useState("");
  const [serviceFilter, setServiceFilter] = useState("");
  // Grouped lists (videos by production): the selected group lives in the URL (?production=3).
  const [params, setParams] = useSearchParams();
  const group = def.group;
  const groupFilter = group ? params.get(group.param) || "" : "";
  const setGroupFilter = (v: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (group && v) next.set(group.param, v);
        else if (group) next.delete(group.param);
        return next;
      },
      { replace: true },
    );
  const inGroup = (r: Row) => !!group && String(r[group.field] ?? "") === groupFilter;
  const items = data?.items ?? [];
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter((r) => {
      if (serviceFilter && String(r.service_id ?? "") !== serviceFilter) return false;
      if (group && groupFilter && String(r[group.field] ?? "") !== groupFilter) return false;
      if (!needle) return true;
      return Object.values(r).some((v) => typeof v === "string" && v.toLowerCase().includes(needle));
    });
  }, [items, q, serviceFilter, group, groupFilter]);
  // A grouped list is reordered one group at a time.
  const canDrag = !q && !serviceFilter && (!group || !!groupFilter);
  const dragItems = group ? filtered : items;
  const reorder = (next: Row[]) => {
    if (!group) return setData({ items: next });
    let i = 0;
    setData({ items: items.map((r) => (inGroup(r) ? next[i++] : r)) });
  };
  const sections = useMemo(() => {
    if (!group || groupFilter) return null;
    const known = new Set(refList.map((p) => String(p.id)));
    return [
      ...refList.map((p) => ({ id: String(p.id), title: String(p.title_en || p.name || `#${p.id}`), rows: filtered.filter((r) => String(r[group.field] ?? "") === String(p.id)) })),
      { id: "", title: "Other", rows: filtered.filter((r) => !known.has(String(r[group.field] ?? ""))) },
    ].filter((s) => s.rows.length > 0);
  }, [group, groupFilter, refList, filtered]);

  const persistOrder = async () => {
    try {
      await api(`admin/${def.key}/reorder`, { method: "POST", json: { ids: (group ? itemsRef.current.filter(inGroup) : itemsRef.current).map((r) => r.id) } });
      fb.success("Order saved");
    } catch (e) {
      fb.error(e);
    }
  };

  const toggle = async (row: Row) => {
    try {
      const r = await api<{ item: Row }>(`admin/${def.key}/${row.id}`, { method: "PUT", json: { active: !row.active } });
      setData({ items: items.map((x) => (x.id === row.id ? r.item : x)) });
      fb.success(r.item.active ? "Published" : "Hidden from the website");
    } catch (e) {
      fb.error(e);
    }
  };

  const applyCorrections = async (id: number, patch: Record<string, string>) => {
    const r = await api<{ item: Row }>(`admin/${def.key}/${id}`, { method: "PUT", json: patch });
    setData({ items: (itemsRef.current = itemsRef.current.map((x) => (x.id === id ? r.item : x))) });
  };

  const remove = async (row: Row) => {
    const ok = await fb.confirm({ title: `Delete this ${trNode(def.singular)}?`, text: `“${def.title(row)}” will be permanently deleted. This cannot be undone.`, confirmLabel: "Delete", danger: true });
    if (!ok) return;
    try {
      await api(`admin/${def.key}/${row.id}`, { method: "DELETE" });
      setData({ items: items.filter((x) => x.id !== row.id) });
      fb.success("Deleted");
    } catch (e) {
      fb.error(e);
    }
  };

  const sel = useRowSelect({
    rows: filtered,
    path: (r) => `admin/${def.key}/${r.id}`,
    swipe: true,
    edit: (r) => nav(`/admin/${def.key}/${r.id}`),
    onDeleted: (ids) => setData({ items: itemsRef.current.filter((x) => !ids.has(x.id)) }),
  });

  return (
    <>
      {sel.bar}
      <PageHeader
        title={trNode(def.label)}
        description={trNode(def.description)}
        actions={
          <>
            <FixListButton rows={items} resource={def.key} fields={def.fields} titleOf={(r) => def.title(r as Row)} onApply={applyCorrections} />
            {def.listActions?.({ refs: refList, group: groupFilter, reload: () => void reload() })}
            <Link to={`/admin/${def.key}/new${group && groupFilter ? `?${group.field}=${groupFilter}` : ""}`} className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-600">
              <Icon name="plus" /> {tr("New")} {trNode(def.singular)}
            </Link>
          </>
        }
      />
      {loading && !data ? (
        <Loading />
      ) : items.length === 0 ? (
        <Empty icon={def.icon} title={tr("No {items} yet", { items: tr(def.label).toLowerCase() })} action={<Link to={`/admin/${def.key}/new`} className="text-sm font-semibold text-brand">{tr("Create the first one →")}</Link>} />
      ) : (
        <>
          {(items.length > 6 || group) && (
            <div className="mb-4 flex flex-wrap gap-3">
              <div className="relative min-w-[200px] flex-1">
                <Icon name="search" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg/35" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search {items}…", { items: tr(def.label).toLowerCase() })} className="ps-9" />
              </div>
              {def.key === "projects" && (
                <Select value={serviceFilter} onChange={(e) => setServiceFilter(e.target.value)} className="w-auto min-w-[200px]">
                  <option value="">{tr("All services")}</option>
                  {(services.data?.items ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {String(s.title_en)}
                    </option>
                  ))}
                </Select>
              )}
              {group && (
                <Select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)} className="w-auto min-w-[220px]">
                  <option value="">{group.all}</option>
                  {refList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {String(p.title_en || p.name || `#${p.id}`)} ({items.filter((r) => String(r[group.field] ?? "") === String(p.id)).length})
                    </option>
                  ))}
                </Select>
              )}
            </div>
          )}
          {sections ? (
            sections.length ? (
              <div className="space-y-6">
                {sections.map((s) => (
                  <section key={s.id || "other"}>
                    <div className="mb-2 flex items-center justify-between gap-3 px-1">
                      <h2 className="text-sm font-semibold">
                        {trNode(s.title)} <span className="ms-1 font-normal text-fg/45">{s.rows.length}</span>
                      </h2>
                      {s.id && (
                        <button type="button" onClick={() => setGroupFilter(s.id)} className="text-xs font-semibold text-brand hover:underline">
                          {tr("Show only · reorder")}
                        </button>
                      )}
                    </div>
                    <div className="overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
                      <Reorder.Group axis="y" values={s.rows} onReorder={() => {}} as="div">
                        {s.rows.map((row) => (
                          <ListRow key={row.id} rowProps={sel.row(row)} def={def} row={row} services={[]} refs={refList} canDrag={false} onDragEnd={() => {}} onToggle={() => void toggle(row)} onDelete={() => void remove(row)} />
                        ))}
                      </Reorder.Group>
                    </div>
                  </section>
                ))}
              </div>
            ) : (
              <p className="rounded-2xl border border-fg/[0.07] bg-surface px-4 py-10 text-center text-sm text-fg/45">{tr("No result.")}</p>
            )
          ) : (
          <div className="overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
            {canDrag && dragItems.length ? (
              <Reorder.Group axis="y" values={dragItems} onReorder={reorder} as="div">
                {dragItems.map((row) => (
                  <ListRow key={row.id} rowProps={sel.row(row)} def={def} row={row} services={services.data?.items ?? []} refs={refList} canDrag onDragEnd={() => void persistOrder()} onToggle={() => void toggle(row)} onDelete={() => void remove(row)} />
                ))}
              </Reorder.Group>
            ) : filtered.length ? (
              <Reorder.Group axis="y" values={filtered} onReorder={() => {}} as="div">
                {filtered.map((row) => (
                  <ListRow key={row.id} rowProps={sel.row(row)} def={def} row={row} services={services.data?.items ?? []} refs={refList} canDrag={false} onDragEnd={() => {}} onToggle={() => void toggle(row)} onDelete={() => void remove(row)} />
                ))}
              </Reorder.Group>
            ) : (
              <p className="px-4 py-10 text-center text-sm text-fg/45">{tr("No result.")}</p>
            )}
          </div>
          )}
          <p className="mt-3 text-xs text-fg/40">
            {group && groupFilter ? tr("{n} of {total}", { n: filtered.length, total: items.length }) : items.length} {items.length === 1 ? tr(def.singular) : tr(def.label).toLowerCase()}
            {canDrag && dragItems.length > 1 ? tr(" · drag the handle to change the order on the website") : ""}
            {group && !groupFilter && items.length > 1 ? tr(" · choose a production to change the order of its {items}", { items: tr(def.label).toLowerCase() }) : ""}
          </p>
        </>
      )}
    </>
  );
}

/* ================================================================ editor */

function IconPicker({
  value,
  onChange,
  names = SERVICE_ICON_NAMES,
  Glyph = ServiceIcon,
}: {
  value: string;
  onChange: (v: string) => void;
  names?: string[];
  Glyph?: (p: { name: string; className?: string }) => ReactNode;
}) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {names.map((n) => (
        <button
          key={n}
          type="button"
          title={n}
          onClick={() => onChange(n)}
          className={cn("grid aspect-square place-items-center rounded-xl border transition-colors", value === n ? "border-brand bg-brand text-white [--accent:var(--color-ink)]" : "border-fg/10 text-fg/60 hover:border-fg/30 hover:text-fg")}
        >
          <Glyph name={n} className="h-6 w-6" />
        </button>
      ))}
    </div>
  );
}

/** Defaults of a new item, with text fields prefilled from the URL (e.g. /admin/faqs/new?question_fr=…). */
function newDefaults(def: ResourceDef): Record<string, unknown> {
  const out: Record<string, unknown> = { ...def.defaults };
  for (const [k, v] of new URLSearchParams(window.location.search)) {
    if (k in def.defaults && typeof def.defaults[k] === "string") out[k] = v.slice(0, 2000);
    else if (def.fields[k]?.type === "ref" && /^\d+$/.test(v)) out[k] = Number(v);
  }
  return out;
}

export function ResourceEditor({ def }: { def: ResourceDef }) {
  const { id } = useParams();
  const isNew = id === "new";
  const { can } = useAdmin();
  const navigate = useNavigate();
  const goBack = useGoBack();
  const fb = useFeedback();
  const [form, setForm] = useState<Record<string, unknown> | null>(isNew ? newDefaults(def) : null);
  const [saved, setSaved] = useState<string>(isNew ? JSON.stringify(def.defaults) : "");
  // ?lang=fr|ar opens the editor on that language (links from Live chat).
  const [lang, setLang] = useState<Lang>(() => {
    const l = new URLSearchParams(window.location.search).get("lang");
    return l === "fr" || l === "ar" ? l : "en";
  });
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const services = useLoad<{ items: Row[] }>(Object.values(def.fields).some((f) => f.type === "service") ? "admin/services" : null);
  const refResource = Object.values(def.fields).find((f) => f.type === "ref")?.ref;
  const refs = useLoad<{ items: Row[] }>(refResource ? `admin/${refResource}` : null);
  const skillsField = Object.keys(def.fields).find((k) => def.fields[k].type === "skills");
  const others = useLoad<{ items: Row[] }>(skillsField ? `admin/${def.key}` : null);
  const skills = useMemo(() => (others.data?.items ?? []).flatMap((r) => splitList(r[skillsField!])), [others.data, skillsField]);

  useEffect(() => {
    if (isNew) {
      setForm(newDefaults(def));
      setSaved(JSON.stringify(def.defaults));
      return;
    }
    let alive = true;
    setForm(null);
    api<{ item: Row }>(`admin/${def.key}/${id}`)
      .then((r) => {
        if (!alive) return;
        setForm(r.item);
        setSaved(JSON.stringify(r.item));
      })
      .catch((e) => {
        fb.error(e);
        navigate(`/admin/${def.key}`, { replace: true });
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [def.key, id]);

  const dirty = !!form && JSON.stringify(form) !== saved;
  useUnsavedWarning(dirty);

  const set = (k: string, v: unknown) => {
    setForm((f) => ({ ...(f ?? {}), [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: false }));
  };

  const missing = useMemo(() => {
    const out: Partial<Record<Lang, number>> = {};
    if (!form) return out;
    for (const [name, f] of Object.entries(def.fields)) {
      if (!f.tr) continue;
      for (const l of ADMIN_LANGS) {
        if (!String(form[`${name}_${l.code}`] ?? "").trim()) out[l.code] = (out[l.code] ?? 0) + 1;
      }
    }
    return out;
  }, [form, def.fields]);

  /** `quiet`: the caller shows the messages and gets the errors. */
  const save = async (form: Record<string, unknown> | null, quiet = false) => {
    if (!form) return;
    const errs: Record<string, boolean> = {};
    for (const [name, f] of Object.entries(def.fields)) {
      if (!f.required) continue;
      const key = f.tr ? `${name}_en` : name;
      if (!String(form[key] ?? "").trim()) errs[key] = true;
    }
    if (Object.keys(errs).length) {
      setErrors(errs);
      if (Object.keys(errs).some((k) => k.endsWith("_en"))) setLang("en");
      const e = new Error("Please fill in the required fields (marked with *).");
      if (quiet) throw e;
      fb.error(e);
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {};
      for (const name of Object.keys(def.fields)) {
        const f = def.fields[name];
        if (f.tr) ADMIN_LANGS.forEach((l) => (payload[`${name}_${l.code}`] = form[`${name}_${l.code}`] ?? ""));
        else payload[name] = form[name];
      }
      const r = isNew
        ? await api<{ item: Row }>(`admin/${def.key}`, { method: "POST", json: payload })
        : await api<{ item: Row }>(`admin/${def.key}/${id}`, { method: "PUT", json: payload });
      setForm(r.item);
      setSaved(JSON.stringify(r.item));
      if (!quiet) fb.success(isNew ? "Added to the list" : "Changes saved");
      // Someone new on the Team page: their account, mailbox and signature are one form away.
      if (isNew && def.key === "team" && can("users") && (await fb.confirm({
        title: tr("Créer aussi son compte et sa boîte e-mail ?"),
        text: tr("{name} aura son accès, son adresse @psiprod.com et sa signature.", { name: String(r.item.name) }),
        confirmLabel: tr("Continuer"),
      }))) {
        navigate(`/admin/users?team=${r.item.id}`);
        return;
      }
      if (isNew) goBack(`/admin/${def.key}`);
    } catch (e) {
      if (quiet) throw e;
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  /** Corrections of the AI: an existing item is saved with them, a new one still has to be created. */
  const applyFixes = async (_: number, patch: Record<string, string>) => {
    const next = { ...form, ...patch };
    setForm(next);
    if (!isNew) await save(next, true);
  };

  const remove = async () => {
    if (!form || isNew) return;
    const ok = await fb.confirm({ title: `Delete this ${trNode(def.singular)}?`, text: "This cannot be undone.", confirmLabel: "Delete", danger: true });
    if (!ok) return;
    try {
      await api(`admin/${def.key}/${id}`, { method: "DELETE" });
      setSaved(JSON.stringify(form));
      fb.success("Deleted");
      navigate(`/admin/${def.key}`);
    } catch (e) {
      fb.error(e);
    }
  };

  if (!form) return <Loading />;

  /** What the AI writer knows about the item: every text value, in the language being edited. */
  const aiContext = () => {
    const out: Record<string, unknown> = {};
    for (const [name, f] of Object.entries(def.fields)) {
      if (name.startsWith("seo_") || ["image", "video", "gallery", "captions", "seo", "videos", "videolink", "icon", "historyicon", "toggle"].includes(f.type)) continue;
      if (f.type === "service" || f.type === "ref") {
        const list = f.type === "service" ? services.data?.items : refs.data?.items;
        const hit = list?.find((x) => x.id === form[name]);
        if (hit) out[f.type === "service" ? "service" : (f.ref ?? name)] = String(hit.title_en || hit.name || "");
        continue;
      }
      const v = f.tr || f.type === "trtext" ? form[`${name}_${lang}`] || form[`${name}_en`] : form[name];
      if (typeof v === "string" || typeof v === "number") out[name] = v;
    }
    return out;
  };

  /** "IA" button for a text field (translated fields can also be translated into the other languages). */
  const aiFor = (name: string, f: FieldDef, key: string, translatable: boolean) => (
    <AiAssist
      field={key}
      label={trNode(f.label)}
      lang={lang}
      value={String(form[key] ?? "")}
      resource={def.key}
      context={aiContext}
      multiline={f.type === "textarea" || !!f.rows}
      onApply={(t) => set(key, t)}
      onTranslate={translatable ? (t) => Object.entries(t).forEach(([l, text]) => set(`${name}_${l}`, text)) : undefined}
    />
  );

  const renderField = (name: string, translated: boolean): ReactNode => {
    const f = def.fields[name];
    const key = f.tr && translated ? `${name}_${lang}` : name;
    const value = form[key];
    const darija = name.endsWith("_ary");
    const isAr = darija || (f.tr && translated && lang === "ar");
    const err = errors[key];
    const label = (
      <>
        {trNode(f.label)}
        {f.tr && translated && <span className="ms-1.5 text-[11px] font-normal uppercase tracking-wide text-fg/35">{lang}</span>}
      </>
    );
    const required = f.required && (!f.tr || lang === "en");
    const errCls = err ? "!border-brand" : "";
    // Writing help on translated texts and long texts (not on names, URLs or codes; the writer has no Darija).
    const ai = !darija && (f.type === "text" || f.type === "textarea") && (f.tr || f.type === "textarea") ? aiFor(name, f, key, !!(f.tr && translated)) : undefined;
    switch (f.type) {
      case "text":
      case "url":
        return (
          <Field key={name} label={label} hint={trNode(f.hint)} required={required} action={ai}>
            <Input value={String(value ?? "")} onChange={(e) => set(key, e.target.value)} placeholder={f.placeholder} dir={isAr ? "rtl" : "ltr"} type={f.type === "url" ? "url" : "text"} className={errCls} />
            {err && <p className="mt-1 text-xs text-brand-600">{tr("This field is required.")}</p>}
          </Field>
        );
      case "skills":
        return (
          <Field key={name} label={label}>
            <SkillsInput value={String(value ?? "")} onChange={(v) => set(key, v)} known={skills} />
          </Field>
        );
      case "price":
        return (
          <Field key={name} label={label} hint={trNode(f.hint)}>
            <Input type="number" min={0} step={1} value={value ? String(value) : ""} onChange={(e) => set(key, Math.max(0, Math.round(Number(e.target.value)) || 0))} placeholder={f.placeholder} />
          </Field>
        );
      case "textarea":
        return (
          <Field key={name} label={label} hint={trNode(f.hint)} required={required} action={ai}>
            <Textarea value={String(value ?? "")} onChange={(e) => set(key, e.target.value)} rows={f.rows} placeholder={f.placeholder} dir={isAr ? "rtl" : "ltr"} className={errCls} />
          </Field>
        );
      case "toggle":
        return <Toggle key={name} checked={!!value} onChange={(v) => set(key, v)} label={trNode(f.label)} hint={trNode(f.hint)} />;
      case "image":
        return <MediaField key={name} label={trNode(f.label)} value={String(value ?? "")} onChange={(v) => set(key, v)} hint={trNode(f.hint)} aspect={f.aspect} />;
      case "video":
        return <MediaField key={name} label={trNode(f.label)} value={String(value ?? "")} onChange={(v) => set(key, v)} hint={trNode(f.hint)} kind="video" />;
      case "gallery":
        return <GalleryField key={name} label={trNode(f.label)} value={Array.isArray(value) ? (value as string[]) : []} onChange={(v) => set(key, v)} hint={trNode(f.hint)} />;
      case "service":
        return (
          <Field key={name} label={trNode(f.label)}>
            <Select value={value == null ? "" : String(value)} onChange={(e) => set(key, e.target.value ? Number(e.target.value) : null)}>
              <option value="">{tr("— None —")}</option>
              {(services.data?.items ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {String(s.title_en)}
                </option>
              ))}
            </Select>
          </Field>
        );
      case "ref":
        return (
          <Field key={name} label={trNode(f.label)} hint={trNode(f.hint)} required={f.required}>
            <Select value={value == null ? "" : String(value)} onChange={(e) => set(key, e.target.value ? Number(e.target.value) : null)} className={errCls}>
              <option value="">{tr("— Choose —")}</option>
              {(refs.data?.items ?? []).map((r) => (
                <option key={r.id} value={r.id}>
                  {String(r.title_en || r.name || `#${r.id}`)}
                </option>
              ))}
            </Select>
            {err && <p className="mt-1 text-xs text-brand-600">{tr("This field is required.")}</p>}
          </Field>
        );
      case "videolink":
        return <VideoLinkField key={name} label={trNode(f.label)} hint={trNode(f.hint)} form={form} set={set} />;
      case "videos":
        return <ProductionVideosPanel key={name} productionId={isNew ? null : Number(form.id) || null} />;
      case "select":
        return (
          <Field key={name} label={trNode(f.label)} hint={trNode(f.hint)}>
            <Select value={String(value ?? "")} onChange={(e) => set(key, e.target.value)}>
              {(f.options ?? []).map((o) => (
                <option key={o.value} value={o.value}>
                  {trNode(o.label)}
                </option>
              ))}
            </Select>
          </Field>
        );
      case "date":
        return (
          <Field key={name} label={trNode(f.label)}>
            <Input type="date" value={String(value ?? "")} onChange={(e) => set(key, e.target.value || null)} />
          </Field>
        );
      case "icon":
        return (
          <Field key={name} label={trNode(f.label)}>
            <IconPicker value={String(value ?? "")} onChange={(v) => set(key, v)} />
          </Field>
        );
      case "historyicon":
        return (
          <Field key={name} label={trNode(f.label)}>
            <IconPicker value={String(value ?? "")} onChange={(v) => set(key, v)} names={HISTORY_ICON_NAMES} Glyph={HistoryIcon} />
          </Field>
        );
      case "seo":
        return <SeoField key={name} resource={def.key} form={form} lang={lang} set={set} context={aiContext} />;
      case "captions":
        return <CaptionsField key={name} label={trNode(f.label)} hint={trNode(f.hint)} gallery={Array.isArray(form.gallery) ? (form.gallery as string[]) : []} value={value} onChange={(v) => set(key, v)} />;
      case "trtext":
        return <TrTextField key={name} name={name} label={trNode(f.label)} hint={trNode(f.hint)} placeholder={f.placeholder} rows={f.rows} lang={lang} form={form} set={set} action={aiFor(name, f, `${name}_${lang}`, true)} />;
    }
  };

  const renderCard = (c: CardDef) => (
    <Card
      key={trNode(c.title)}
      title={trNode(c.title)}
      actions={c.translated ? <LangTabs value={lang} onChange={setLang} missing={missing} /> : undefined}
    >
      <div className="space-y-5">{c.fields.map((n) => renderField(n, !!c.translated))}</div>
    </Card>
  );

  const viewUrl = !isNew && def.viewUrl && form.active ? def.viewUrl(form as Row, { refs: refs.data?.items ?? [] }) || null : null;

  return (
    <>
      <PageHeader
        back={`/admin/${def.key}`}
        title={isNew ? tr("New {item}", { item: tr(def.singular) }) : def.title(form as Row)}
        actions={
          <>
            {viewUrl && (
              <a href={viewUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm text-fg/60 hover:bg-fg/5 hover:text-fg">
                <Icon name="external" className="h-4 w-4" /> {tr("View on site")}
              </a>
            )}
            <FixItemButton row={form} saves={!isNew} resource={def.key} fields={def.fields} titleOf={(r) => def.title(r as Row)} onApply={applyFixes} />
            {!isNew && (
              <Button variant="danger" icon="trash" onClick={() => void remove()}>
                {tr("Delete")}
              </Button>
            )}
            <Button variant="primary" icon="check" loading={saving} onClick={() => void save(form)} disabled={!dirty && !isNew}>
              {isNew ? tr("Create") : tr("Save")}
            </Button>
          </>
        }
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save(form);
        }}
        className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]"
      >
        <div className="min-w-0 space-y-6">{def.main.map(renderCard)}</div>
        <div className="space-y-6">{def.side.map(renderCard)}</div>
        <button type="submit" className="hidden" />
      </form>
      <SaveBar dirty={dirty && !isNew} saving={saving} onSave={() => void save(form)} onReset={() => setForm(JSON.parse(saved))} />
    </>
  );
}
