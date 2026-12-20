import { AnimatePresence, motion } from "motion/react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { Link } from "react-router";
import { api, ApiError } from "../lib/api";
import type { Lang } from "../lib/types";
import { cn } from "../lib/utils";
import { tr, trNode, uiLocale } from "./i18n";

export const ADMIN_LANGS: { code: Lang; label: string; short: string }[] = [
  { code: "en", label: "English", short: "EN" },
  { code: "fr", label: "Français", short: "FR" },
  { code: "ar", label: "العربية", short: "AR" },
];

/* ------------------------------------------------------------------ icons */

const ICON_PATHS: Record<string, string> = {
  dashboard: "M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z",
  texts: "M4 7V4h16v3M9 20h6M12 4v16",
  settings:
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z",
  services: "M12 2 3 7l9 5 9-5-9-5ZM3 17l9 5 9-5M3 12l9 5 9-5",
  projects: "M3 7h18v13H3zM8 7V4h8v3M3 13h18",
  clients: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  milestones: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z",
  team: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
  testimonials: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM8 9h8M8 13h5",
  messages: "M3 5h18v14H3zM3 7l9 6 9-6",
  media: "M3 3h18v18H3zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM21 15l-5-5L5 21",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM19 8v6M22 11h-6",
  account: "M12 2l8 3.5v6c0 5-3.4 9.3-8 10.5-4.6-1.2-8-5.5-8-10.5v-6L12 2Z",
  logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  external: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3",
  plus: "M12 5v14M5 12h14",
  trash: "M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6",
  edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z",
  grip: "M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.3-4.3",
  upload: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12",
  x: "M18 6 6 18M6 6l12 12",
  check: "M20 6 9 17l-5-5",
  menu: "M3 6h18M3 12h18M3 18h18",
  copy: "M9 9h11v11H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1",
  star: "M12 2.5l2.9 6.2 6.6.6-5 4.5 1.5 6.6L12 17l-6 3.4 1.5-6.6-5-4.5 6.6-.6L12 2.5Z",
  back: "M19 12H5M12 19l-7-7 7-7",
  video: "M23 7l-7 5 7 5V7zM1 5h15v14H1z",
  file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6",
  reply: "M9 17l-5-5 5-5M4 12h11a5 5 0 0 1 5 5v2",
  eye: "M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  eyeOff: "M17.9 17.9A10.1 10.1 0 0 1 12 20c-7 0-11-8-11-8a18.5 18.5 0 0 1 5.1-5.9M9.9 4.2A9.1 9.1 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.2 3.2M1 1l22 22M14.1 14.1a3 3 0 1 1-4.2-4.2",
  up: "M18 15l-6-6-6 6",
  down: "M6 9l6 6 6-6",
  globe: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM2 12h20M12 2a15 15 0 0 1 4 10 15 15 0 0 1-4 10 15 15 0 0 1-4-10 15 15 0 0 1 4-10Z",
  inbox: "M22 12h-6l-2 3h-4l-2-3H2M5.5 5h13L22 12v7a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-7l3.5-7Z",
  invoice: "M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h8M9 9h3",
  quote: "M6 2h9l5 5v15H6zM14 2v6h6M9 12h3M9 16h8M15 11.5l1.5 1.5 3-3",
  credit: "M6 2h9l5 5v15H6zM14 2v6h6M9 15h8",
  truck: "M1 4h14v12H1zM15 9h4l3 3v4h-7zM5.5 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18.5 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  cart: "M3 3h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 7H6M10 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM17 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z",
  wallet: "M20 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15v13H5a2 2 0 0 1-2-2V5M16 13.5h.01",
  receipt: "M5 2h14v20l-3-2-2 2-2-2-2 2-2-2-3 2zM9 7h6M9 11h6M9 15h4",
  box: "M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8",
  chart: "M3 3v18h18M7 15l4-4 3 3 6-7",
  bars: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  pie: "M21.2 15.9A10 10 0 1 1 8 2.8M22 12A10 10 0 0 0 12 2v10z",
  briefcase: "M3 7h18v13H3zM8 7V4h8v3M3 13h18",
  userCheck: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM16 11l2 2 4-4",
  idcard: "M2 5h20v14H2zM8 13a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM4.5 17a3.5 3.5 0 0 1 7 0M14 9h5M14 13h4",
  megaphone: "M3 11v3a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1ZM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13",
  seo: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.3-4.3M8 11l2 2 4-4",
  mail: "M3 5h18v14H3zM3 7l9 6 9-6",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z",
  monitor: "M2 3h20v14H2zM8 21h8M12 17v4",
  collapse: "M11 17l-5-5 5-5M18 17l-5-5 5-5",
  expand: "M13 17l5-5-5-5M6 17l5-5-5-5",
  chevronRight: "M9 18l6-6-6-6",
  chevronDown: "M6 9l6 6 6-6",
  printer: "M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z",
  share: "M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8.6 13.5l6.8 4M15.4 6.5l-6.8 4",
  download: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3",
  link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  whatsapp: "M3 21l1.7-5A9 9 0 1 1 8 19.3L3 21ZM9 8.5c0 3.5 3 6.5 6.5 6.5l1.5-1.5-2-1-1 1c-1.2-.5-2.5-1.8-3-3l1-1-1-2L9 8.5Z",
  phone: "M5 4h3.5l1.5 4.5-2.2 1.3a11 11 0 0 0 6.4 6.4l1.3-2.2L20 15.5V19a1.5 1.5 0 0 1-1.6 1.5A16.5 16.5 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4Z",
  bot: "M12 3v3M7 8h10a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-5a3 3 0 0 1 3-3ZM9.5 13h.01M14.5 13h.01M9.5 16.5h5M2 13v2M22 13v2",
  alert: "M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0ZM12 9v4M12 17h.01",
  calendar: "M3 5h18v16H3zM16 3v4M8 3v4M3 10h18",
  filter: "M22 3H2l8 9.5V19l4 2v-8.5z",
  more: "M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM19 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z",
  tag: "M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8ZM7 7h.01",
  coins: "M8 14a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM18.1 10.4A6 6 0 1 1 10.3 18M7 6h1v4M16.7 13.9l.7.7-2.8 2.8",
  trendUp: "M23 6l-9.5 9.5-5-5L1 18M17 6h6v6",
  trendDown: "M23 18l-9.5-9.5-5 5L1 6M17 18h6v-6",
  refresh: "M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15",
  command: "M18 3a3 3 0 0 0-3 3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 0 0 0-6Z",
  layers: "M12 2 2 7l10 5 10-5-10-5ZM2 17l10 5 10-5M2 12l10 5 10-5",
  percent: "M19 5 5 19M6.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM17.5 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 6v6l4 2",
  activity: "M22 12h-4l-3 9L9 3l-3 9H2",
  bell: "M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0",
  chat: "M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 20.5l1.4-5.2A8.5 8.5 0 1 1 21 11.5ZM8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01",
  volume: "M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14",
  sparkles: "M9.94 15.5a2 2 0 0 0-1.44-1.44l-6.13-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.13a.5.5 0 0 1 .96 0l1.58 6.13a2 2 0 0 0 1.44 1.44l6.13 1.58a.5.5 0 0 1 0 .96l-6.13 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.13a.5.5 0 0 1-.96 0zM20 3v4M22 5h-4",
  wand: "M15 4V2M15 16v-2M8 9h2M20 9h2M17.8 11.8 19 13M17.8 6.2 19 5M3 21l9-9M12.2 6.2 11 5",
  languages: "M5 8l6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6",
  volumeOff: "M11 5 6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6",
  duplicate: "M8 8h12v12H8zM4 16V4h12",
  convert: "M17 1l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3",
  stamp: "M5 22h14M5 18h14v-3a2 2 0 0 0-2-2h-3l1-6a3 3 0 1 0-6 0l1 6H7a2 2 0 0 0-2 2z",
  palette: "M12 22a10 10 0 1 1 10-10c0 2.2-1.8 3-4 3h-2a2 2 0 0 0-1.5 3.3A2 2 0 0 1 12 22ZM7.5 11a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM11 7.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM16 8.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z",
  hash: "M4 9h16M4 15h16M10 3 8 21M16 3l-2 18",
  columns: "M3 3h18v18H3zM9 3v18M15 3v18",
  table: "M3 3h18v18H3zM3 9h18M3 15h18M9 3v18",
  graduation: "M22 10 12 5 2 10l10 5 10-5ZM6 12v5c3 3 9 3 12 0v-5",
  pin: "M12 22s7-6.3 7-12a7 7 0 1 0-14 0c0 5.7 7 12 7 12ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  utm: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  shield: "M12 2l8 3.5v6c0 5-3.4 9.3-8 10.5-4.6-1.2-8-5.5-8-10.5v-6L12 2ZM9 12l2 2 4-4",
  key: "M15.5 7.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM14.5 10.4 21 17v3h-3v-2h-2v-2h-2l-1.6-1.6M2 21l7.3-7.3",
  lock: "M5 11h14v10H5zM8 11V7a4 4 0 1 1 8 0v4M12 15v2",
  faceid: "M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9v1.5M15 9v1.5M12 9v4h-1M9.5 16a4 4 0 0 0 5 0",
  devices: "M3 5h13v10H3zM1 19h17M18 9h4v11h-4z",
  history: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2",
  qr: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM18 18h3v3h-3zM14 20h2M20 14v2",
};

/** Icons that point "forward" or "back": mirrored when the admin is in Arabic (right to left). */
const MIRRORED = new Set(["back", "chevronRight", "reply", "collapse", "expand", "logout", "convert"]);

export function Icon({ name, className = "h-[18px] w-[18px]" }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={MIRRORED.has(name) ? cn(className, "rtl:-scale-x-100") : className} aria-hidden="true">
      <path
        d={ICON_PATHS[name] || ICON_PATHS.file}
        stroke="currentColor"
        strokeWidth={name === "grip" ? 3 : 1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/* ---------------------------------------------------------------- buttons */

type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "dark";

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  icon,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md"; loading?: boolean; icon?: string }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      className={cn(
        "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-sm",
        variant === "primary" && "bg-brand text-white hover:bg-brand-600",
        variant === "dark" && "bg-ink text-white hover:bg-ink-4",
        variant === "secondary" && "border border-fg/10 bg-surface text-fg hover:bg-fg/[0.03]",
        variant === "ghost" && "text-fg/70 hover:bg-fg/5 hover:text-fg",
        variant === "danger" && "border border-brand/20 bg-surface text-brand-600 hover:bg-brand hover:text-white",
        className,
      )}
    >
      {loading ? <Spinner className="h-4 w-4" /> : icon ? <Icon name={icon} className={size === "sm" ? "h-4 w-4" : "h-[18px] w-[18px]"} /> : null}
      {children}
    </button>
  );
}

export function IconButton({ icon, label, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: string; label: string }) {
  return (
    <button
      type="button"
      title={tr(label)}
      aria-label={tr(label)}
      {...rest}
      className={cn("grid h-8 w-8 place-items-center rounded-lg text-fg/55 transition-colors hover:bg-fg/5 hover:text-fg disabled:opacity-30", className)}
    >
      <Icon name={icon} className="h-4 w-4" />
    </button>
  );
}

export function Spinner({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("animate-spin", className)} aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-24 text-sm text-fg/50">
      <Spinner /> {tr(label)}
    </div>
  );
}

export function Empty({ icon = "inbox", title, text, action }: { icon?: string; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-fg/10 px-6 py-16 text-center">
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-fg/[0.04] text-fg/40">
        <Icon name={icon} className="h-6 w-6" />
      </div>
      <p className="font-semibold">{tr(title)}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-fg/50">{tr(text)}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "red" | "green" | "amber" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
        tone === "neutral" && "bg-fg/[0.06] text-fg/60",
        tone === "red" && "bg-brand/10 text-brand-600",
        tone === "green" && "bg-emerald-500/10 text-emerald-700",
        tone === "amber" && "bg-amber-500/15 text-amber-700",
      )}
    >
      {trNode(children)}
    </span>
  );
}

/* ------------------------------------------------------------------ layout */

export function PageHeader({ title, description, actions, back }: { title: string; description?: string; actions?: ReactNode; back?: string }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back && (
          <Link to={back} className="mb-3 inline-flex items-center gap-1.5 text-sm text-fg/50 hover:text-fg">
            <Icon name="back" className="h-4 w-4" /> {tr("Back")}
          </Link>
        )}
        <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">{tr(title)}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-fg/55">{tr(description)}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, description, actions, children, className, padded = true }: { title?: string; description?: string; actions?: ReactNode; children: ReactNode; className?: string; padded?: boolean }) {
  return (
    <section className={cn("rounded-2xl border border-fg/[0.07] bg-surface shadow-[0_1px_2px_rgba(0,0,0,0.03)]", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-fg/[0.06] px-5 py-4 sm:px-6">
          <div>
            {title && <h2 className="font-semibold">{tr(title)}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-fg/50">{tr(description)}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className={padded ? "p-5 sm:p-6" : ""}>{children}</div>
    </section>
  );
}

/* ------------------------------------------------------------------ fields */

export function Field({ label, hint, required, children, className, htmlFor, action }: { label?: ReactNode; hint?: ReactNode; required?: boolean; children: ReactNode; className?: string; htmlFor?: string; action?: ReactNode }) {
  const labelEl = label && (
    <label htmlFor={htmlFor} className={cn("block text-[13px] font-medium text-fg/75", action ? "min-w-0 flex-1" : "mb-1.5")}>
      {trNode(label)}
      {required && <span className="ms-0.5 text-brand">*</span>}
    </label>
  );
  return (
    <div className={cn("min-w-0", className)}>
      {action ? (
        <div className="mb-1.5 flex min-h-[26px] items-center gap-2">
          {labelEl || <span className="flex-1" />}
          {action}
        </div>
      ) : (
        labelEl
      )}
      {children}
      {hint && <p className="mt-1.5 text-xs text-fg/45">{trNode(hint)}</p>}
    </div>
  );
}

const inputBase =
  "w-full rounded-lg border border-fg/[0.12] bg-surface px-3 text-sm text-fg outline-none transition-[border-color,box-shadow] placeholder:text-fg/30 focus:border-brand focus:shadow-[0_0_0_3px_rgba(237,33,35,0.12)] disabled:bg-fg/[0.03]";

/** `cn` does not merge Tailwind classes: drop the default `w-full` when the caller sets its own width. */
const sized = (className?: string) => (className && /(^|\s)w-/.test(className) ? inputBase.replace("w-full ", "") : inputBase);

export function Input({ className, dir, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...rest} dir={dir} className={cn(sized(className), "h-10", dir === "rtl" && "font-arabic", className)} />;
}

export function Textarea({ className, dir, rows = 4, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...rest} dir={dir} rows={rows} className={cn(inputBase, "resize-y py-2.5 leading-relaxed", dir === "rtl" && "font-arabic", className)} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...rest} className={cn(sized(className), "h-10 appearance-none bg-[length:16px] bg-[right_10px_center] bg-no-repeat pe-9", className)} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E\")" }}>
      {children}
    </select>
  );
}

export function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={show ? "text" : "password"} className="pe-10" />
      <button type="button" onClick={() => setShow((s) => !s)} className="absolute inset-y-0 end-0 grid w-10 place-items-center text-fg/40 hover:text-fg" aria-label={show ? tr("Hide password") : tr("Show password")}>
        <Icon name={show ? "eyeOff" : "eye"} className="h-4 w-4" />
      </button>
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn("relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors", checked ? "bg-brand" : "bg-fg/15")}
      >
        <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[inset-inline-start]", checked ? "start-[18px]" : "start-0.5")} />
      </button>
      <span>
        <span className="block text-sm font-medium">{trNode(label)}</span>
        {hint && <span className="block text-xs text-fg/45">{trNode(hint)}</span>}
      </span>
    </label>
  );
}

/** Language tabs used by every translated form. `missing` shows how many fields are empty per language. */
export function LangTabs({ value, onChange, missing }: { value: Lang; onChange: (l: Lang) => void; missing?: Partial<Record<Lang, number>> }) {
  return (
    <div className="inline-flex rounded-xl bg-fg/[0.05] p-1" role="tablist">
      {ADMIN_LANGS.map((l) => (
        <button
          key={l.code}
          type="button"
          role="tab"
          aria-selected={value === l.code}
          onClick={() => onChange(l.code)}
          className={cn(
            "relative flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors",
            value === l.code ? "bg-surface text-fg shadow-sm" : "text-fg/55 hover:text-fg",
          )}
        >
          <span className={l.code === "ar" ? "font-arabic" : ""}>{l.label}</span>
          {!!missing?.[l.code] && (
            <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-amber-400/25 px-1 text-[10px] font-bold text-amber-800" title={tr("{n} empty field(s)", { n: missing[l.code] ?? 0 })}>
              {missing[l.code]}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ modal */

export function Modal({ open, onClose, title, children, footer, size = "md" }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; size?: "sm" | "md" | "lg" | "xl" }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[100] flex items-end justify-center p-0 sm:items-center sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={{ y: 24, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 24, opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className={cn(
              "relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-surface shadow-2xl sm:rounded-2xl",
              size === "sm" && "sm:max-w-md",
              size === "md" && "sm:max-w-xl",
              size === "lg" && "sm:max-w-3xl",
              size === "xl" && "sm:max-w-6xl",
            )}
          >
            <header className="flex items-center justify-between gap-4 border-b border-fg/[0.06] px-5 py-4">
              <h3 className="font-semibold">{trNode(title)}</h3>
              <IconButton icon="x" label={tr("Close")} onClick={onClose} />
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
            {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-fg/[0.06] bg-fg/[0.015] px-5 py-3">{footer}</footer>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ---------------------------------------------------- toasts + confirm */

type Toast = { id: number; tone: "success" | "error"; text: string };
type ConfirmState = { title: string; text?: string; confirmLabel?: string; danger?: boolean; resolve: (v: boolean) => void } | null;

const FeedbackCtx = createContext<{
  success: (text: string) => void;
  error: (e: unknown) => void;
  confirm: (o: { title: string; text?: string; confirmLabel?: string; danger?: boolean }) => Promise<boolean>;
} | null>(null);

const ERRORS: Record<string, string> = {
  invalid_credentials: "Wrong e-mail or password.",
  too_many_attempts: "Too many attempts. Please wait 15 minutes and try again.",
  too_many_requests: "Too many requests. Please wait a moment.",
  unauthorized: "Your session has expired. Please sign in again.",
  csrf_check_failed: "Security check failed. Reload the page and try again.",
  validation: "Please fill in all required fields correctly.",
  email_taken: "This e-mail address is already used by another account.",
  password_too_short: "The password must contain at least 8 characters.",
  invalid_current_password: "Your current password is not correct.",
  cannot_delete_self: "You cannot delete your own account.",
  file_type_not_allowed: "This file type is not allowed. Use JPG, PNG, WEBP, GIF, AVIF, MP4, WEBM or PDF.",
  upload_failed: "The upload failed. The file may be larger than the server limit.",
  upload_dir_not_writable: "The uploads folder is not writable on the server.",
  database_unavailable: "The database is not reachable.",
  database_not_configured: "No database is connected yet. In Vercel, open the project → Storage → connect a Neon Postgres database, then redeploy.",
  setup_required: "No admin account exists yet. In Vercel → Settings → Environment Variables, add ADMIN_EMAIL and ADMIN_PASSWORD, then redeploy.",
  storage_not_configured: "Aucun stockage de fichiers n'est connecté. Sur Vercel : projet → Storage → connectez un Blob store ou un stockage S3 compatible, puis redéployez. Le bouton « Tester le stockage » de la médiathèque indique ce qui manque.",
  storage_upload_failed: "Le stockage a refusé le fichier. Ouvrez « Tester le stockage » dans la médiathèque pour voir le détail.",
  storage_bucket_missing: "Aucun bucket n'est disponible dans le stockage S3. Créez-en un ou ajoutez la variable S3_BUCKET sur Vercel.",
  storage_cors: "Ce fichier dépasse 4 Mo et le stockage refuse l'envoi direct depuis le navigateur (CORS). Autorisez votre domaine dans la règle CORS du bucket ou réduisez le fichier.",
  file_too_large: "This file is too large.",
  not_found: "This item no longer exists.",
  forbidden: "Your role does not give access to this section.",
  last_admin: "At least one user must keep the Administrator role.",
  duplicate_number: "Ce numéro de document existe déjà. Choisissez-en un autre.",
  mail_not_configured: "L'envoi d'e-mails n'est pas configuré (variables SMTP_* sur Vercel).",
  client_required: "Choisissez un client.",
  supplier_required: "Choisissez un fournisseur.",
  invalid_lines: "Ajoutez au moins une ligne (article ou prestation).",
  amount_exceeds_balance: "Le montant dépasse le reste à payer.",
  invalid_amount: "Saisissez un montant supérieur à zéro.",
  not_payable: "Ce document ne peut pas recevoir de paiement (brouillon ou annulé).",
  has_payments: "Ce document a des paiements enregistrés. Supprimez-les d'abord.",
  in_use: "Ce document est lié à d'autres documents (avoirs…).",
  not_convertible: "Cette conversion n'est pas possible pour ce document.",
  already_invoiced: "Ce bon de livraison est déjà facturé.",
  mixed_clients: "Les bons de livraison sélectionnés doivent appartenir au même client.",
  mixed_currencies: "Les bons de livraison sélectionnés doivent être dans la même devise.",
  nothing_selected: "Sélectionnez au moins un élément.",
  invalid_email: "Adresse e-mail invalide.",
  invalid_attachment: "La pièce jointe PDF est invalide ou trop lourde.",
  invalid_quantity: "Quantité invalide.",
  field_required: "Champ obligatoire manquant",
  document_required: "Choisissez un document.",
  invalid_rate: "Taux invalide.",
  invalid_code: "Code incorrect. Vérifiez l'heure de votre téléphone et réessayez.",
  mfa_expired: "La vérification a expiré. Saisissez à nouveau votre mot de passe.",
  setup_expired: "La configuration a expiré. Recommencez.",
  passkey_invalid: "Face ID / clé d'accès non reconnue. Réessayez ou utilisez votre mot de passe.",
  passkey_unknown: "Aucun compte ne correspond à cette clé d'accès sur ce site.",
  passkey_exists: "Cette clé d'accès est déjà enregistrée.",
  challenge_expired: "La demande a expiré. Réessayez.",
  bad_origin: "Adresse du site non reconnue pour les clés d'accès.",
  passkeys_need_domain: "Face ID / clés d'accès nécessitent un nom de domaine (pas une adresse IP).",
  link_expired: "Ce lien a expiré ou a déjà été utilisé. Demandez un nouveau lien.",
  password_too_long: "Le mot de passe est trop long (200 caractères maximum).",
  cannot_change_own_role: "Vous ne pouvez pas modifier votre propre rôle.",
  "2fa_not_enabled": "La double authentification n'est pas activée.",
  ai_disabled: "L'assistant IA n'est pas configuré (clé ANTHROPIC_API_KEY manquante).",
  ai_key_invalid: "La clé de l'assistant IA est refusée. Vérifiez ANTHROPIC_API_KEY.",
  ai_busy: "L'assistant IA est très sollicité. Réessayez dans un instant.",
  ai_failed: "L'assistant IA n'a pas pu répondre. Réessayez.",
  ai_refused: "L'assistant IA a refusé cette demande. Reformulez-la.",
  ai_too_long: "Le texte demandé est trop long. Essayez sur une partie du texte.",
  ai_timeout: "L'assistant IA a mis trop de temps à répondre. Réessayez.",
  ai_unreachable: "Impossible de joindre l'assistant IA.",
  ai_empty: "Écrivez d'abord un texte dans ce champ.",
  invalid_iban: "IBAN invalide : vérifiez le format (MA + 26 chiffres) et la clé de contrôle.",
  invalid_swift: "Code SWIFT / BIC invalide (8 ou 11 caractères).",
  server_error: "Server error. Please try again.",
};

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    const code = String(e.data?.error || "");
    if (code === "validation" && e.data?.reason === "reserved") {
      return tr("This URL is already used by a section of the website. Choose another URL slug.");
    }
    const base = ERRORS[code] ? tr(ERRORS[code]) : code ? code.replace(/_/g, " ") : tr("Request failed (HTTP {status}).", { status: e.status });
    const field = e.data?.field ? ` (${String(e.data.field).replace(/_(en|fr|ar)$/, " – $1").replace(/_/g, " ")})` : "";
    return base + field;
  }
  if (e instanceof Error) return e.message === "Failed to fetch" ? tr("Network error. Check your connection.") : tr(e.message);
  return tr("Something went wrong.");
}

export function FeedbackProvider({ children, onUnauthorized }: { children: ReactNode; onUnauthorized?: () => void }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState>(null);
  const seq = useRef(0);

  const push = useCallback((tone: Toast["tone"], text: string) => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-3), { id, tone, text }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "error" ? 6000 : 3200);
  }, []);

  const value = {
    success: (text: string) => push("success", text),
    error: (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) onUnauthorized?.();
      push("error", errorMessage(e));
    },
    confirm: (o: { title: string; text?: string; confirmLabel?: string; danger?: boolean }) => new Promise<boolean>((resolve) => setConfirmState({ ...o, resolve })),
  };

  const closeConfirm = (v: boolean) => {
    confirmState?.resolve(v);
    setConfirmState(null);
  };

  return (
    <FeedbackCtx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[200] flex flex-col items-center gap-2 px-4 sm:items-end sm:pe-6">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              className={cn(
                "pointer-events-auto flex max-w-sm items-start gap-3 rounded-xl px-4 py-3 text-sm shadow-xl",
                t.tone === "success" ? "bg-ink text-white" : "bg-brand text-white",
              )}
              role="status"
            >
              <Icon name={t.tone === "success" ? "check" : "x"} className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{tr(t.text)}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <Modal
        open={!!confirmState}
        onClose={() => closeConfirm(false)}
        title={confirmState ? tr(confirmState.title) : ""}
        size="sm"
        footer={
          <>
            <Button onClick={() => closeConfirm(false)}>{tr("Cancel")}</Button>
            <Button variant={confirmState?.danger ? "primary" : "dark"} onClick={() => closeConfirm(true)} autoFocus>
              {tr(confirmState?.confirmLabel || "Confirm")}
            </Button>
          </>
        }
      >
        <p className="text-sm text-fg/65">{confirmState?.text ? tr(confirmState.text) : null}</p>
      </Modal>
    </FeedbackCtx.Provider>
  );
}

export function useFeedback() {
  const ctx = useContext(FeedbackCtx);
  if (!ctx) throw new Error("FeedbackProvider missing");
  return ctx;
}

/* ------------------------------------------------------------------ hooks */

/** Load JSON from the admin API with loading / error state. */
export function useLoad<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(!!path);
  const [error, setError] = useState<unknown>(null);
  const fb = useFeedback();
  const fbRef = useRef(fb);
  fbRef.current = fb;

  const reload = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    setError(null);
    try {
      setData(await api<T>(path));
    } catch (e) {
      setError(e);
      fbRef.current.error(e);
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, setData, loading, error, reload };
}

let unsavedForms = 0;
/** Is a form of the current page holding unsaved changes? (checked before switching the interface language) */
export const hasUnsavedChanges = () => unsavedForms > 0;

/** Warn before leaving the page with unsaved changes. */
export function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    unsavedForms++;
    const release = () => {
      unsavedForms = Math.max(0, unsavedForms - 1);
    };
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => {
      release();
      window.removeEventListener("beforeunload", h);
    };
  }, [dirty]);
}

/** Sticky bar shown at the bottom when a form has unsaved changes. */
export function SaveBar({ dirty, saving, onSave, onReset, label = "You have unsaved changes" }: { dirty: boolean; saving: boolean; onSave: () => void; onReset?: () => void; label?: string }) {
  return (
    <AnimatePresence>
      {dirty && (
        <motion.div
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="sticky bottom-4 z-40 mt-8 flex items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-3 text-white shadow-2xl sm:px-5"
        >
          <span className="flex items-center gap-2 text-sm">
            <span className="h-2 w-2 animate-pulse rounded-full bg-brand" /> {tr(label)}
          </span>
          <div className="flex gap-2">
            {onReset && (
              <button type="button" onClick={onReset} className="h-9 rounded-lg px-3 text-sm text-white/70 hover:bg-white/10 hover:text-white">
                {tr("Discard")}
              </button>
            )}
            <Button variant="primary" loading={saving} onClick={onSave} icon="check" className="h-9">
              {tr("Save changes")}
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function formatDate(s?: string | null, withTime = true) {
  if (!s) return "—";
  const d = new Date(s.replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleString(uiLocale(), { day: "2-digit", month: "short", year: "numeric", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}) });
}

export function formatBytes(n: number) {
  if (!n) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
