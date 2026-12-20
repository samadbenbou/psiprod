import { cn } from "../../lib/utils";
import { Icon } from "../ui";

/** Icons of the QR studio that the shared icon set does not have (24×24, stroke). */
const PATHS: Record<string, string> = {
  vcard: "M3 5h18v14H3zM8.5 12.5a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4ZM5.5 16.5a3 3 0 0 1 6 0M14 9.5h4.5M14 13h3.5",
  event: "M3 5h18v16H3zM16 3v4M8 3v4M3 10h18M8 14h3v3H8z",
  links: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  images: "M3 5h14v12H3zM7 21h14V9M7.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM17 14l-4-4-8 7",
  pdf: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h2a1.5 1.5 0 0 1 0 3H8v-5M14 11v5M17 11h-1.5v5",
  app: "M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM11 18h2",
  sms: "M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 20.5l1.4-5.2A8.5 8.5 0 1 1 21 11.5ZM8 10h8M8 13.5h5",
  wifi: "M2 8.8a15 15 0 0 1 20 0M5 12.6a10 10 0 0 1 14 0M8.5 16.1a5 5 0 0 1 7 0M12 20h.01",
  text: "M4 7V4h16v3M9 20h6M12 4v16",
  dots: "M6 6h.01M12 6h.01M18 6h.01M6 12h.01M12 12h.01M18 12h.01M6 18h.01M12 18h.01M18 18h.01",
  eye: "M4 4h16v16H4zM9.5 9.5h5v5h-5z",
  frame: "M4 3h16v14H4zM4 17v4h16v-4M8 19.5h8",
  shield: "M12 2l8 3.5v6c0 5-3.4 9.3-8 10.5-4.6-1.2-8-5.5-8-10.5v-6L12 2Z",
  swap: "M7 16V4M3 8l4-4 4 4M17 8v12M21 16l-4 4-4-4",
  ruler: "M3 17 17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2",
  logo: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  flip: "M12 3v18M3 7l6 5-6 5zM21 7l-6 5 6 5z",
  user: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
  scan: "M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M7 12h10",
};

/** Icon by name: QR studio icons first, then the shared admin icons. */
export function QIcon({ name, className = "h-[18px] w-[18px]" }: { name: string; className?: string }) {
  const d = PATHS[name];
  if (!d) return <Icon name={name} className={className} />;
  return (
    <svg viewBox="0 0 24 24" fill="none" className={cn(className)} aria-hidden="true">
      <path d={d} stroke="currentColor" strokeWidth={name === "dots" ? 3 : 1.7} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
