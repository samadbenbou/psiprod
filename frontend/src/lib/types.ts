export type Lang = "en" | "fr" | "ar";
export const LANGS: Lang[] = ["en", "fr", "ar"];
export const LANG_LABELS: Record<Lang, string> = { en: "EN", fr: "FR", ar: "ع" };
export const LANG_NAMES: Record<Lang, string> = { en: "English", fr: "Français", ar: "العربية" };

type Tr<K extends string> = { [P in `${K}_${Lang}`]: string };

export type Service = { id: number; slug: string; icon: string; image: string; sort: number; active: boolean; /** Fixed price in MAD for online bookings; 0 = on quote. */ online_price?: number } & Tr<
  "title" | "summary" | "body" | "deliverables"
> &
  Partial<Tr<"seo_title">>;

export type Project = {
  id: number;
  slug: string;
  service_id: number | null;
  client: string;
  year: string;
  cover: string;
  gallery: string[];
  video_url: string;
  featured: boolean;
  sort: number;
  active: boolean;
  /** Per-image captions keyed by gallery path: { "/media/x.webp": { en, fr, ar } }. */
  gallery_captions?: Record<string, Partial<Record<Lang, string>> | string>;
  behance_url?: string;
  /** Comma-separated software / tools used on the project. */
  tools?: string;
} & Tr<"title" | "location" | "summary" | "body"> &
  Partial<Tr<"scope" | "seo_title" | "seo_description">>;

export type Client = { id: number; name: string; logo: string; url: string; sort: number; active: boolean };
export type Milestone = { id: number; year: string; /** Name in HistoryIcons.tsx. */ icon?: string; sort: number; active: boolean } & Tr<"place" | "text">;
export type TeamMember = {
  id: number;
  name: string;
  photo: string;
  /** Discipline on the Team page: direction, design, development, film, 3d, content, sound, marketing, sales, events, production. */
  department?: string;
  linkedin?: string;
  portfolio?: string;
  /** Comma-separated skills / tools. */
  skills?: string;
  featured?: boolean;
  sort: number;
  active: boolean;
} & Tr<"role" | "bio">;

export type Job = {
  id: number;
  slug: string;
  department: string;
  city: string;
  location_type: "onsite" | "hybrid" | "remote" | string;
  contract: "cdi" | "cdd" | "freelance" | "internship" | "part_time" | string;
  experience: string;
  salary: string;
  deadline: string | null;
  featured: boolean;
  sort: number;
  active: boolean;
  created_at?: string;
  updated_at?: string;
} & Tr<"title" | "summary" | "body" | "requirements" | "benefits"> &
  Partial<Tr<"seo_title" | "seo_description">>;

/** Software shown on the Team / About pages (settings.tools). */
export type Tool = { name: string; short?: string; category?: string; logo?: string };

/** Filming authorization and other official credentials (settings.credentials). */
export type Credential = {
  enabled?: boolean;
  authority?: string;
  city?: string;
  number?: string;
  year?: string;
  document?: string;
} & Partial<Tr<"title" | "text">>;
export type Testimonial = { id: number; name: string; company: string; photo: string; sort: number; active: boolean } & Tr<"quote">;

export type Production = {
  id: number;
  slug: string;
  cover: string;
  logo: string;
  channel_url: string;
  video_url: string;
  gallery: string[];
  sort: number;
  active: boolean;
} & Tr<"title" | "kind" | "summary" | "body">;
/** A video (episode) of a production, played on its channel page. video_url: YouTube, Vimeo or an uploaded MP4/WebM. */
export type ProductionVideo = {
  id: number;
  production_id: number;
  slug: string;
  video_url: string;
  /** Poster image; YouTube videos default to the YouTube thumbnail. */
  thumbnail: string;
  /** Free text such as "12:34". */
  duration: string;
  published_at: string | null;
  featured: boolean;
  sort: number;
} & Tr<"title" | "description">;
export type Artist = { id: number; name: string; photo: string; url: string; sort: number; active: boolean } & Tr<"genre">;
export type Post = {
  id: number;
  slug: string;
  service_id: number | null;
  cover: string;
  published_at: string | null;
  sort: number;
  active: boolean;
  author?: string;
  /** Comma-separated tags. */
  tags?: string;
  featured?: boolean;
  created_at?: string;
  updated_at?: string;
  /** Number of words of the text in each language (the text itself is loaded apart: lib/post-body.ts). */
  words?: Record<Lang, number>;
} & Tr<"title" | "excerpt"> &
  Partial<Tr<"body" | "seo_title" | "seo_description">>;
export type Page = {
  id: number;
  slug: string;
  sort: number;
  active: boolean;
  /** With a cover, the page is shown as a landing page. */
  cover?: string;
  service_id?: number | null;
} & Tr<"title" | "body"> &
  Partial<Tr<"seo_title">>;

export type Settings = {
  site_name?: string;
  contact_email?: string;
  phones?: string[];
  whatsapp?: string;
  address?: Partial<Record<Lang, string>>;
  map_query?: string;
  social_handle?: string;
  socials?: Record<string, string>;
  showreel_url?: string;
  hero_video?: string;
  default_lang?: Lang;
  tools?: Tool[];
  credentials?: { ccm?: Credential; [key: string]: Credential | undefined };
  marketing?: MarketingSettings;
  promo?: PromoSettings;
  [key: string]: unknown;
};

/** settings.marketing: tracking tags (loaded only after cookie consent), verification codes, SEO defaults. */
export type MarketingSettings = {
  ga4_id?: string;
  gtm_id?: string;
  meta_pixel_id?: string;
  linkedin_partner_id?: string;
  tiktok_pixel_id?: string;
  clarity_id?: string;
  hotjar_id?: string;
  google_site_verification?: string;
  bing_site_verification?: string;
  facebook_domain_verification?: string;
  pinterest_verification?: string;
  newsletter?: boolean;
  noindex?: boolean;
  og_image?: string;
  twitter_handle?: string;
  keywords?: Partial<Record<Lang, string>>;
};

export type CookieCategory = "analytics" | "marketing";
export type CopyByLang = Partial<Record<Lang, Record<string, string>>>;

/** settings.promo: cookie banner, offer popup, referral programme and online bookings (Node API only). */
export type PromoSettings = {
  cookies: { enabled: boolean; position: "bar" | "corner"; color_bg: string; color_text: string; color_button: string; copy: CopyByLang; categories: Record<string, CookieCategory> };
  popup: { trigger: "delay" | "scroll" | "exit"; delay_seconds: number; scroll_percent: number; discount_type: "percent" | "fixed"; discount_value: number; copy: CopyByLang } | null;
  referral: { friend_percent: number; reward_percent: number } | null;
  orders: boolean;
};

/** FAQ entry, managed in /admin/faqs. */
export type Faq = { id: number; category: string; link: string; sort: number } & Tr<"question" | "answer">;

export type TextsMap = Record<string, Partial<Record<Lang, string>>>;

export type SiteData = {
  settings: Settings;
  texts: TextsMap;
  services: Service[];
  projects: Project[];
  clients: Client[];
  milestones: Milestone[];
  team: TeamMember[];
  testimonials: Testimonial[];
  productions: Production[];
  artists: Artist[];
  posts: Post[];
  pages: Page[];
  jobs: Job[];
  /** General questions (also answered by the live chat assistant). Absent on the PHP API. */
  faqs?: Faq[];
  /** Videos of the productions (channel pages), in display order. Absent on the PHP API. */
  production_videos?: ProductionVideo[];
};
