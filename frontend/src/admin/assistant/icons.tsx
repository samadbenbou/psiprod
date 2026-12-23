import { cn } from "../../lib/utils";
import { Icon } from "../ui";

/** Icons of the assistant that the admin icon set does not have (same 24 px stroke style). */
const PATHS: Record<string, string> = {
  mic: "M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3ZM19 10v2a7 7 0 0 1-14 0v-2M12 19v3M8 22h8",
  camera: "M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
  image: "M3 3h18v18H3zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM21 15l-5-5L5 21",
  send: "M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z",
  stop: "M7 7h10v10H7z",
  paperclip: "M21.4 11.1 12.2 20.3a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5",
  scan: "M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10",
  power: "M18.4 6.6a9 9 0 1 1-12.8 0M12 2v10",
  newchat: "M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 20.5l1.4-5.2A8.5 8.5 0 1 1 21 11.5ZM12 8v7M8.5 11.5h7",
  keyboard: "M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M18 10h.01M8 14h8",
  pencil: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z",
  grow: "M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7",
  dock: "M3 4h18v16H3zM14 4v16",
  arrowEnd: "M5 12h14M13 6l6 6-6 6",
};

export function AIcon({ name, className = "h-[18px] w-[18px]" }: { name: string; className?: string }) {
  const d = PATHS[name];
  if (!d) return <Icon name={name} className={className} />;
  return (
    <svg viewBox="0 0 24 24" fill="none" className={cn(className, name === "arrowEnd" && "rtl:-scale-x-100")} aria-hidden="true">
      <path d={d} stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
