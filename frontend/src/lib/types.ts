export type Lang = "en" | "fr" | "ar";
export const LANGS: Lang[] = ["en", "fr", "ar"];
export const LANG_LABELS: Record<Lang, string> = { en: "EN", fr: "FR", ar: "ع" };
export const LANG_NAMES: Record<Lang, string> = { en: "English", fr: "Français", ar: "العربية" };

type Tr<K extends string> = { [P in `${K}_${Lang}`]: string };

export type Service = { id: number; slug: string; icon: string; image: string; sort: number; active: boolean } & Tr<
  "title" | "summary" | "body" | "deliverables"
>;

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
} & Tr<"title" | "location" | "summary" | "body">;

export type Client = { id: number; name: string; logo: string; url: string; sort: number; active: boolean };
export type Milestone = { id: number; year: string; sort: number; active: boolean } & Tr<"place" | "text">;
export type TeamMember = { id: number; name: string; photo: string; sort: number; active: boolean } & Tr<"role" | "bio">;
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
export type Artist = { id: number; name: string; photo: string; url: string; sort: number; active: boolean } & Tr<"genre">;
export type Post = {
  id: number;
  slug: string;
  service_id: number | null;
  cover: string;
  published_at: string | null;
  sort: number;
  active: boolean;
} & Tr<"title" | "excerpt" | "body">;
export type Page = { id: number; slug: string; sort: number; active: boolean } & Tr<"title" | "body">;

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
  [key: string]: unknown;
};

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
};
