import { Reorder, useDragControls } from "motion/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { SERVICE_ICON_NAMES, ServiceIcon } from "../components/Icons";
import { api } from "../lib/api";
import type { Lang } from "../lib/types";
import { cn } from "../lib/utils";
import { CaptionsField, SeoField, TrTextField } from "./marketing/fields";
import { GalleryField, MediaField, MediaThumb } from "./media";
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

type Row = Record<string, unknown> & { id: number };

type FieldType = "text" | "textarea" | "url" | "toggle" | "image" | "video" | "gallery" | "service" | "icon" | "date" | "select" | "seo" | "captions" | "trtext";

type FieldDef = {
  label: string;
  type: FieldType;
  /** Choices of a "select" field. */
  options?: { value: string; label: string }[];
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
  subtitle?: (r: Row, ctx: { services: Row[] }) => string;
  image?: (r: Row) => string;
  imageFit?: "cover" | "contain";
  viewUrl?: (r: Row) => string;
  /** Module required on the API (see AdminCtx.has). */
  feature?: string;
};

const tr = (name: string) => ADMIN_LANGS.map((l) => `${name}_${l.code}`);
const trDefaults = (...names: string[]) => Object.fromEntries(names.flatMap((n) => tr(n).map((k) => [k, ""])));

/**
 * Optional translated fields edited by a custom field ("seo", "trtext"): stored as plain per-language
 * fields so they are saved, but never counted as missing translations.
 */
const hiddenTr = (...names: string[]): Record<string, FieldDef> => Object.fromEntries(names.flatMap((n) => tr(n).map((k) => [k, { label: k, type: "text" as FieldType }])));
/** SEO card fields: meta title + description per language, edited by the "seo" field. */
const SEO_FIELDS: Record<string, FieldDef> = {
  seo: { label: "Search engine (SEO)", type: "seo" },
  ...hiddenTr("seo_title", "seo_description"),
};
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
      tools: { label: "Tools & software", type: "text", placeholder: "Illustrator, Photoshop, Cinema 4D, Blender", hint: "Comma-separated, shown as tags." },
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
    defaults: { slug: "", service_id: null, client: "", year: String(new Date().getFullYear()), cover: "", gallery: [], gallery_captions: {}, video_url: "", tools: "", behance_url: "", featured: false, active: true, ...trDefaults("title", "location", "summary", "body", "scope", "seo_title", "seo_description") },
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
      ...SEO_FIELDS,
    },
    main: [{ title: "Content", fields: ["title", "summary", "body", "deliverables"], translated: true }, SEO_CARD],
    side: [
      { title: "Publishing", fields: ["active", "slug"] },
      { title: "Appearance", fields: ["icon", "image"] },
    ],
    defaults: { slug: "", icon: "branding", image: "", active: true, ...trDefaults("title", "summary", "body", "deliverables", "seo_title", "seo_description") },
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
      channel_url: { label: "Channel link", type: "url", placeholder: "https://www.youtube.com/@…", hint: "Shows a “Visit the channel” button." },
      cover: { label: "Cover image", type: "image" },
      logo: { label: "Logo", type: "image", aspect: "aspect-[2/1]", hint: "Optional." },
      video_url: { label: "Featured video", type: "video", hint: "YouTube or Vimeo link, or an uploaded MP4." },
      gallery: { label: "Gallery", type: "gallery" },
      ...SEO_FIELDS,
    },
    main: [
      { title: "Content", fields: ["title", "kind", "summary", "body"], translated: true },
      { title: "Video & gallery", fields: ["video_url", "gallery"] },
      SEO_CARD,
    ],
    side: [
      { title: "Publishing", fields: ["active", "slug", "channel_url"] },
      { title: "Images", fields: ["cover", "logo"] },
    ],
    defaults: { slug: "", cover: "", logo: "", channel_url: "", video_url: "", gallery: [], active: true, ...trDefaults("title", "kind", "summary", "body", "seo_title", "seo_description") },
    title: (r) => String(r.title_en || "Untitled"),
    subtitle: (r) => [r.kind_en, r.summary_en].filter(Boolean).join(" — ").slice(0, 120),
    image: (r) => String(r.cover || ""),
    viewUrl: (r) => `/en/productions/${r.slug}`,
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
      body: { label: "Article", type: "textarea", tr: true, rows: 16, hint: "Formatting: “## ” at the start of a line makes a heading (2 headings or more add a table of contents), “- ” makes a bullet point, an empty line starts a new paragraph." },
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
    defaults: { slug: "", service_id: null, cover: "", author: "", tags: "", featured: false, published_at: new Date().toISOString().slice(0, 10), active: true, ...trDefaults("title", "excerpt", "body", "seo_title", "seo_description") },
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
    description: "Simple text pages such as Join us, Privacy policy and Terms of use. Each page is available at /en/<slug>.",
    fields: {
      title: { label: "Title", type: "text", tr: true, required: true },
      body: { label: "Text", type: "textarea", tr: true, rows: 22, hint: "Formatting: “## ” at the start of a line makes a heading, “- ” makes a bullet point, an empty line starts a new paragraph. E-mail addresses become links." },
      slug: { label: "URL slug", type: "text", hint: "Leave empty to generate it from the English title. The footer links use join-us, privacy-policy and terms-and-use." },
      active: { label: "Published", type: "toggle" },
    },
    main: [{ title: "Page", fields: ["title", "body"], translated: true }],
    side: [{ title: "Publishing", fields: ["active", "slug"] }],
    defaults: { slug: "", active: true, ...trDefaults("title", "body") },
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
      active: { label: "Published", type: "toggle" },
    },
    main: [{ title: "Milestone", fields: ["place", "text"], translated: true }],
    side: [{ title: "Details", fields: ["year", "active"] }],
    defaults: { year: "", active: true, ...trDefaults("place", "text") },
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
      skills: { label: "Skills & tools", type: "text", placeholder: "Cinema 4D, Blender, After Effects", hint: "Comma-separated." },
      linkedin: { label: "LinkedIn", type: "url", placeholder: "https://www.linkedin.com/in/…" },
      portfolio: { label: "Portfolio", type: "url", placeholder: "https://www.behance.net/…" },
      photo: { label: "Photo", type: "image", aspect: "aspect-square" },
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
      ...trDefaults("title", "summary", "body", "requirements", "benefits", "seo_title", "seo_description"),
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
    main: [{ title: "Question & answer", fields: ["question", "answer"], translated: true }],
    side: [
      { title: "Publishing", fields: ["active", "category"] },
      { title: "Matching", description: "Test how the assistant answers in Live chat → Settings.", fields: ["keywords", "link"] },
    ],
    defaults: { category: "", keywords: "", link: "", active: true, ...trDefaults("question", "answer") },
    title: (r) => String(r.question_en || "Untitled"),
    subtitle: (r) => [r.category, Number(r.hits) ? `answered ${r.hits}×` : "", String(r.answer_en || "").slice(0, 80)].filter(Boolean).join(" · "),
  },
};

/* ================================================================== list */

function ListRow({ def, row, services, canDrag, onDragEnd, onToggle, onDelete }: { def: ResourceDef; row: Row; services: Row[]; canDrag: boolean; onDragEnd: () => void; onToggle: () => void; onDelete: () => void }) {
  const controls = useDragControls();
  const img = def.image?.(row);
  const sub = def.subtitle?.(row, { services });
  return (
    <Reorder.Item
      value={row}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDragEnd}
      className="relative flex items-center gap-3 border-b border-fg/[0.06] bg-surface px-3 py-2.5 last:border-b-0 sm:gap-4 sm:px-4"
      whileDrag={{ scale: 1.01, boxShadow: "0 12px 30px rgba(0,0,0,0.12)", zIndex: 10 }}
    >
      {canDrag && (
        <button type="button" className="hidden cursor-grab touch-none text-fg/25 hover:text-fg/60 active:cursor-grabbing sm:block" onPointerDown={(e) => controls.start(e)} aria-label="Drag to reorder">
          <Icon name="grip" className="h-5 w-5" />
        </button>
      )}
      {def.image && (
        <Link to={`/admin/${def.key}/${row.id}`} className={cn("block h-12 w-16 shrink-0 overflow-hidden rounded-lg", def.imageFit === "contain" ? "bg-ink p-1.5" : "bg-fg/5")}>
          {img ? <img src={img} alt="" loading="lazy" className={cn("h-full w-full", def.imageFit === "contain" ? "object-contain" : "object-cover")} /> : <MediaThumb path="" className="h-full w-full" />}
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
          {row.featured === true && <Badge tone="red">Featured</Badge>}
          {row.active === false && <Badge>Hidden</Badge>}
        </span>
        {sub && <span className="mt-0.5 block truncate text-[13px] text-fg/45">{sub}</span>}
      </Link>
      <div className="flex shrink-0 items-center">
        <IconButton icon={row.active ? "eye" : "eyeOff"} label={row.active ? "Hide from website" : "Publish on website"} onClick={onToggle} />
        <Link to={`/admin/${def.key}/${row.id}`} title="Edit" className="grid h-8 w-8 place-items-center rounded-lg text-fg/55 hover:bg-fg/5 hover:text-fg">
          <Icon name="edit" className="h-4 w-4" />
        </Link>
        <IconButton icon="trash" label="Delete" onClick={onDelete} className="hover:text-brand" />
      </div>
    </Reorder.Item>
  );
}

export function ResourceList({ def }: { def: ResourceDef }) {
  const fb = useFeedback();
  const { data, setData, loading } = useLoad<{ items: Row[] }>(`admin/${def.key}`);
  const services = useLoad<{ items: Row[] }>(def.key === "projects" ? "admin/services" : null);
  const [q, setQ] = useState("");
  const [serviceFilter, setServiceFilter] = useState("");
  const items = data?.items ?? [];
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter((r) => {
      if (serviceFilter && String(r.service_id ?? "") !== serviceFilter) return false;
      if (!needle) return true;
      return Object.values(r).some((v) => typeof v === "string" && v.toLowerCase().includes(needle));
    });
  }, [items, q, serviceFilter]);
  const canDrag = !q && !serviceFilter;

  const persistOrder = async () => {
    try {
      await api(`admin/${def.key}/reorder`, { method: "POST", json: { ids: itemsRef.current.map((r) => r.id) } });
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

  const remove = async (row: Row) => {
    const ok = await fb.confirm({ title: `Delete this ${def.singular}?`, text: `“${def.title(row)}” will be permanently deleted. This cannot be undone.`, confirmLabel: "Delete", danger: true });
    if (!ok) return;
    try {
      await api(`admin/${def.key}/${row.id}`, { method: "DELETE" });
      setData({ items: items.filter((x) => x.id !== row.id) });
      fb.success("Deleted");
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <>
      <PageHeader
        title={def.label}
        description={def.description}
        actions={
          <Link to={`/admin/${def.key}/new`} className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-600">
            <Icon name="plus" /> New {def.singular}
          </Link>
        }
      />
      {loading && !data ? (
        <Loading />
      ) : items.length === 0 ? (
        <Empty icon={def.icon} title={`No ${def.label.toLowerCase()} yet`} action={<Link to={`/admin/${def.key}/new`} className="text-sm font-semibold text-brand">Create the first one →</Link>} />
      ) : (
        <>
          {items.length > 6 && (
            <div className="mb-4 flex flex-wrap gap-3">
              <div className="relative min-w-[200px] flex-1">
                <Icon name="search" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg/35" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${def.label.toLowerCase()}…`} className="ps-9" />
              </div>
              {def.key === "projects" && (
                <Select value={serviceFilter} onChange={(e) => setServiceFilter(e.target.value)} className="w-auto min-w-[200px]">
                  <option value="">All services</option>
                  {(services.data?.items ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {String(s.title_en)}
                    </option>
                  ))}
                </Select>
              )}
            </div>
          )}
          <div className="overflow-hidden rounded-2xl border border-fg/[0.07] bg-surface">
            {canDrag ? (
              <Reorder.Group axis="y" values={items} onReorder={(next) => setData({ items: next })} as="div">
                {items.map((row) => (
                  <ListRow key={row.id} def={def} row={row} services={services.data?.items ?? []} canDrag onDragEnd={() => void persistOrder()} onToggle={() => void toggle(row)} onDelete={() => void remove(row)} />
                ))}
              </Reorder.Group>
            ) : filtered.length ? (
              <Reorder.Group axis="y" values={filtered} onReorder={() => {}} as="div">
                {filtered.map((row) => (
                  <ListRow key={row.id} def={def} row={row} services={services.data?.items ?? []} canDrag={false} onDragEnd={() => {}} onToggle={() => void toggle(row)} onDelete={() => void remove(row)} />
                ))}
              </Reorder.Group>
            ) : (
              <p className="px-4 py-10 text-center text-sm text-fg/45">No result.</p>
            )}
          </div>
          <p className="mt-3 text-xs text-fg/40">
            {items.length} {items.length === 1 ? def.singular : def.label.toLowerCase()}
            {canDrag && items.length > 1 ? " · drag the handle to change the order on the website" : ""}
          </p>
        </>
      )}
    </>
  );
}

/* ================================================================ editor */

function IconPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {SERVICE_ICON_NAMES.map((n) => (
        <button
          key={n}
          type="button"
          title={n}
          onClick={() => onChange(n)}
          className={cn("grid aspect-square place-items-center rounded-xl border transition-colors", value === n ? "border-brand bg-brand text-white" : "border-fg/10 text-fg/60 hover:border-fg/30 hover:text-fg")}
        >
          <ServiceIcon name={n} className="h-6 w-6" />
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
  }
  return out;
}

export function ResourceEditor({ def }: { def: ResourceDef }) {
  const { id } = useParams();
  const isNew = id === "new";
  const navigate = useNavigate();
  const fb = useFeedback();
  const [form, setForm] = useState<Record<string, unknown> | null>(isNew ? newDefaults(def) : null);
  const [saved, setSaved] = useState<string>(isNew ? JSON.stringify(def.defaults) : "");
  const [lang, setLang] = useState<Lang>("en");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const services = useLoad<{ items: Row[] }>(Object.values(def.fields).some((f) => f.type === "service") ? "admin/services" : null);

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

  const save = async () => {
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
      fb.error(new Error("Please fill in the required fields (marked with *)."));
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
      fb.success(isNew ? `${def.singular[0].toUpperCase()}${def.singular.slice(1)} created` : "Changes saved");
      if (isNew) navigate(`/admin/${def.key}/${r.item.id}`, { replace: true });
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!form || isNew) return;
    const ok = await fb.confirm({ title: `Delete this ${def.singular}?`, text: "This cannot be undone.", confirmLabel: "Delete", danger: true });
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

  const renderField = (name: string, translated: boolean): ReactNode => {
    const f = def.fields[name];
    const key = f.tr && translated ? `${name}_${lang}` : name;
    const value = form[key];
    const isAr = f.tr && translated && lang === "ar";
    const err = errors[key];
    const label = (
      <>
        {f.label}
        {f.tr && translated && <span className="ms-1.5 text-[11px] font-normal uppercase tracking-wide text-fg/35">{lang}</span>}
      </>
    );
    const required = f.required && (!f.tr || lang === "en");
    const errCls = err ? "!border-brand" : "";
    switch (f.type) {
      case "text":
      case "url":
        return (
          <Field key={name} label={label} hint={f.hint} required={required}>
            <Input value={String(value ?? "")} onChange={(e) => set(key, e.target.value)} placeholder={f.placeholder} dir={isAr ? "rtl" : undefined} type={f.type === "url" ? "url" : "text"} className={errCls} />
            {err && <p className="mt-1 text-xs text-brand-600">This field is required.</p>}
          </Field>
        );
      case "textarea":
        return (
          <Field key={name} label={label} hint={f.hint} required={required}>
            <Textarea value={String(value ?? "")} onChange={(e) => set(key, e.target.value)} rows={f.rows} placeholder={f.placeholder} dir={isAr ? "rtl" : undefined} className={errCls} />
          </Field>
        );
      case "toggle":
        return <Toggle key={name} checked={!!value} onChange={(v) => set(key, v)} label={f.label} hint={f.hint} />;
      case "image":
        return <MediaField key={name} label={f.label} value={String(value ?? "")} onChange={(v) => set(key, v)} hint={f.hint} aspect={f.aspect} />;
      case "video":
        return <MediaField key={name} label={f.label} value={String(value ?? "")} onChange={(v) => set(key, v)} hint={f.hint} kind="video" />;
      case "gallery":
        return <GalleryField key={name} label={f.label} value={Array.isArray(value) ? (value as string[]) : []} onChange={(v) => set(key, v)} hint={f.hint} />;
      case "service":
        return (
          <Field key={name} label={f.label}>
            <Select value={value == null ? "" : String(value)} onChange={(e) => set(key, e.target.value ? Number(e.target.value) : null)}>
              <option value="">— None —</option>
              {(services.data?.items ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {String(s.title_en)}
                </option>
              ))}
            </Select>
          </Field>
        );
      case "select":
        return (
          <Field key={name} label={f.label} hint={f.hint}>
            <Select value={String(value ?? "")} onChange={(e) => set(key, e.target.value)}>
              {(f.options ?? []).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
        );
      case "date":
        return (
          <Field key={name} label={f.label}>
            <Input type="date" value={String(value ?? "")} onChange={(e) => set(key, e.target.value || null)} />
          </Field>
        );
      case "icon":
        return (
          <Field key={name} label={f.label}>
            <IconPicker value={String(value ?? "")} onChange={(v) => set(key, v)} />
          </Field>
        );
      case "seo":
        return <SeoField key={name} resource={def.key} form={form} lang={lang} set={set} />;
      case "captions":
        return <CaptionsField key={name} label={f.label} hint={f.hint} gallery={Array.isArray(form.gallery) ? (form.gallery as string[]) : []} value={value} onChange={(v) => set(key, v)} />;
      case "trtext":
        return <TrTextField key={name} name={name} label={f.label} hint={f.hint} placeholder={f.placeholder} rows={f.rows} lang={lang} form={form} set={set} />;
    }
  };

  const renderCard = (c: CardDef) => (
    <Card
      key={c.title}
      title={c.title}
      actions={c.translated ? <LangTabs value={lang} onChange={setLang} missing={missing} /> : undefined}
    >
      <div className="space-y-5">{c.fields.map((n) => renderField(n, !!c.translated))}</div>
    </Card>
  );

  const viewUrl = !isNew && def.viewUrl && form.active ? def.viewUrl(form as Row) : null;

  return (
    <>
      <PageHeader
        back={`/admin/${def.key}`}
        title={isNew ? `New ${def.singular}` : def.title(form as Row)}
        actions={
          <>
            {viewUrl && (
              <a href={viewUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm text-fg/60 hover:bg-fg/5 hover:text-fg">
                <Icon name="external" className="h-4 w-4" /> View on site
              </a>
            )}
            {!isNew && (
              <Button variant="danger" icon="trash" onClick={() => void remove()}>
                Delete
              </Button>
            )}
            <Button variant="primary" icon="check" loading={saving} onClick={() => void save()} disabled={!dirty && !isNew}>
              {isNew ? "Create" : "Save"}
            </Button>
          </>
        }
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]"
      >
        <div className="min-w-0 space-y-6">{def.main.map(renderCard)}</div>
        <div className="space-y-6">{def.side.map(renderCard)}</div>
        <button type="submit" className="hidden" />
      </form>
      <SaveBar dirty={dirty && !isNew} saving={saving} onSave={() => void save()} onReset={() => setForm(JSON.parse(saved))} />
    </>
  );
}
