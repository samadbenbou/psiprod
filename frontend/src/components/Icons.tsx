import type { SVGProps } from "react";

/** Brand four-point star (from the portfolio). */
export function Star({ className = "", ...rest }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true" {...rest}>
      <path d="M50 0 C53 34 66 47 100 50 C66 53 53 66 50 100 C47 66 34 53 0 50 C34 47 47 34 50 0Z" fill="currentColor" />
    </svg>
  );
}

/** Diagonal arrow ↗ — mirrored automatically in Arabic. */
export function ArrowUpRight({ className = "", strokeWidth = 2 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={`rtl:-scale-x-100 ${className}`} aria-hidden="true">
      <path d="M6 18 18 6M8 6h10v10" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="square" />
    </svg>
  );
}

/** The same arrow for very large sizes: square corner, clean ends. */
export function BigArrow({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" fill="none" className={`rtl:-scale-x-100 ${className}`} aria-hidden="true">
      <path d="M7 93 88 12M14 9h77v77" stroke="currentColor" strokeWidth="18" />
    </svg>
  );
}

export function ArrowRight({ className = "", strokeWidth = 2 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={`rtl:-scale-x-100 ${className}`} aria-hidden="true">
      <path d="M3 12h17M14 6l6 6-6 6" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="square" />
    </svg>
  );
}

export function PlayIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M8 5.5v13l11-6.5-11-6.5Z" fill="currentColor" />
    </svg>
  );
}

export const SERVICE_ICON_NAMES = ["branding", "uxui", "media", "events", "3d", "web", "marketing"];

const ICONS: Record<string, string> = {
  branding: "M12 3l2.4 5.6L20 11l-5.6 2.4L12 19l-2.4-5.6L4 11l5.6-2.4L12 3Z",
  uxui: "M3 5h18v12H3zM8 21h8M12 17v4M7 9h5M7 12h3",
  media: "M3 6h12v12H3zM15 10l6-3v10l-6-3",
  events: "M4 20V9l8-5 8 5v11M9 20v-6h6v6M2 20h20",
  "3d": "M12 2 3 7v10l9 5 9-5V7l-9-5ZM3 7l9 5 9-5M12 12v10",
  web: "M3 4h18v16H3zM3 8h18M7 12l-2 2 2 2M17 12l2 2-2 2M13 11l-2 6",
  marketing: "M3 11v2l13 5V6L3 11ZM16 9a3 3 0 0 1 0 6M6 14l1.5 5H10l-1-4",
};

export function ServiceIcon({ name, className = "" }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d={ICONS[name] || ICONS.branding} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

const SOCIAL: Record<string, { label: string; d: string }> = {
  instagram: { label: "Instagram", d: "M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5Zm5 5.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Zm5.25-1.25a1 1 0 1 0 0 2 1 1 0 0 0 0-2ZM12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Z" },
  facebook: { label: "Facebook", d: "M14 8h3V4h-3c-2.8 0-4.5 1.9-4.5 4.6V11H7v4h2.5v8h4v-8H17l.5-4h-4V8.9c0-.6.3-.9.9-.9Z" },
  linkedin: { label: "LinkedIn", d: "M4.5 3a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM3 9h3v12H3V9Zm6 0h3v1.7c.6-1 1.8-2 3.8-2 3.5 0 4.2 2.2 4.2 5.2V21h-3v-6.2c0-1.5 0-3.3-2.1-3.3s-2.4 1.6-2.4 3.2V21H9V9Z" },
  tiktok: { label: "TikTok", d: "M16.5 3c.3 2.3 1.8 3.9 4 4v3.2c-1.5 0-2.8-.4-4-1.2v6.2a5.8 5.8 0 1 1-5.8-5.8c.3 0 .6 0 .9.1v3.3a2.6 2.6 0 1 0 1.7 2.4V3h3.2Z" },
  x: { label: "X", d: "M17.8 3h3.2l-7 8 8.2 10h-6.4l-5-6.2L5 21H1.8l7.5-8.6L1.5 3H8l4.5 5.7L17.8 3Zm-1.1 16.2h1.8L7.4 4.7H5.5l11.2 14.5Z" },
  youtube: { label: "YouTube", d: "M22 8.2c-.2-1.7-1.1-2.9-2.8-3C16.8 5 12 5 12 5s-4.8 0-7.2.2C3.1 5.3 2.2 6.5 2 8.2 1.8 10 1.8 12 1.8 12s0 2 .2 3.8c.2 1.7 1.1 2.9 2.8 3 2.4.2 7.2.2 7.2.2s4.8 0 7.2-.2c1.7-.1 2.6-1.3 2.8-3 .2-1.8.2-3.8.2-3.8s0-2-.2-3.8ZM10 15.2V8.8l5.5 3.2-5.5 3.2Z" },
  pinterest: { label: "Pinterest", d: "M12 2a10 10 0 0 0-3.6 19.3c-.1-.8-.2-2 0-2.9l1.3-5.4s-.3-.7-.3-1.6c0-1.5.9-2.7 2-2.7.9 0 1.4.7 1.4 1.6 0 1-.6 2.4-.9 3.7-.3 1.1.6 2 1.7 2 2 0 3.5-2.1 3.5-5.2 0-2.7-2-4.6-4.8-4.6-3.3 0-5.2 2.5-5.2 5 0 1 .4 2.1.9 2.7.1.1.1.2.1.3l-.3 1.4c-.1.2-.2.3-.4.2-1.5-.7-2.4-2.8-2.4-4.6 0-3.7 2.7-7.2 7.9-7.2 4.1 0 7.3 2.9 7.3 6.9 0 4.1-2.6 7.4-6.2 7.4-1.2 0-2.4-.6-2.7-1.4l-.8 2.8c-.3 1.1-1 2.4-1.5 3.2A10 10 0 1 0 12 2Z" },
  whatsapp: { label: "WhatsApp", d: "M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.5 14.1c-.2.6-1.3 1.2-1.8 1.3-.5.1-1 .1-3.3-.8-2.8-1.1-4.5-3.9-4.7-4.1-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.6-.4.8-.4h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.3 0 .5l-.3.5-.4.5c-.1.1-.3.3-.1.6.1.3.6 1.1 1.4 1.8 1 .9 1.8 1.1 2 1.3.3.1.4.1.6-.1l.8-1c.2-.3.4-.2.6-.1l2 .9c.3.1.4.2.5.3.1.2.1.7-.1 1.4Z" },
};

export function SocialIcon({ name, className = "" }: { name: string; className?: string }) {
  const s = SOCIAL[name];
  if (!s) return null;
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d={s.d} fill="currentColor" />
    </svg>
  );
}
export const socialLabel = (name: string) => SOCIAL[name]?.label || name;
export const SOCIAL_ORDER = ["instagram", "facebook", "linkedin", "tiktok", "x", "youtube", "pinterest"];
