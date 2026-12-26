import { ICON_PATHS } from "../admin/icons";
import { cn } from "../lib/utils";

/** Names used here for icons that have another name in the admin. */
const ALIAS: Record<string, string> = { pencil: "edit", language: "languages", users: "clients", user: "team", restore: "history", image: "media" };

/** Icons the admin does not have, drawn on the same 24 px grid and with the same line. */
const PATHS: Record<string, string> = {
  send: "M22 2l-7 20-4-9-9-4ZM22 2 11 13",
  paperclip: "M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48",
  calendarPlus: "M8 2v4M16 2v4M21 13V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8M3 10h18M19 16v6M16 19h6",
  contrast: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM12 18a6 6 0 0 0 0-12v12z",
  spam: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM12 7v6M12 16.5h.01",
  newsletter: "M4 4h13v14a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2ZM17 9h4v9a2 2 0 0 1-4 0M8 8h5M8 12h5M8 16h3",
  snooze: "M12 22a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.500 10h5l-5 6h5M5 3 2 6M22 6l-3-3",
  taskAdd: "M21 11.500V12a9 9 0 1 1-6-8.500M9 11l3 3 9-9M19 16v6M16 19h6",
  mute: "M8.700 3A6 6 0 0 1 18 8c0 2.500.5 4.300 1.100 5.600M17 17H3s3-2 3-9c0-.5.1-1 .2-1.500M10.300 21a2 2 0 0 0 3.400 0M2 2l20 20",
  moveTo: "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.900a2 2 0 0 1-1.700-.9l-.8-1.200A2 2 0 0 0 7.900 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2ZM8 13h8M13 10l3 3-3 3",
  unsubscribe: "M22 12V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h9M22 7l-10 6L2 7M16 18h6",
  archive: "M2 4h20v5H2zM4 9v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9M10 13h4",
  folder: "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z",
  sort: "M3 8l4-4 4 4M7 4v16M21 16l-4 4-4-4M17 20V4",
  chevronLeft: "M15 18l-6-6 6-6",
  rows: "M4 6h16M4 12h16M4 18h16",
  threads: "M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01",
  mailOpen: "M21.2 8.4c.5.38.8.97.8 1.6v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10a2 2 0 0 1 .8-1.6l8-6a2 2 0 0 1 2.4 0ZM22 10l-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 10",
  bold: "M6 4h8a4 4 0 0 1 0 8H6zM6 12h9a4 4 0 0 1 0 8H6z",
  italic: "M19 4h-9M14 20H5M15 4 9 20",
  underline: "M6 4v6a6 6 0 0 0 12 0V4M4 21h16",
  drop: "M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5S12.500 5 12 2.500C11.500 5 10 7.900 8 9.500S5 13 5 15a7 7 0 0 0 7 7z",
  alignLeft: "M3 6h18M3 12h12M3 18h15",
  alignCenter: "M3 6h18M6 12h12M4 18h16",
  alignRight: "M3 6h18M9 12h12M6 18h15",
  listOrdered: "M10 6h11M10 12h11M10 18h11M4 6h1v4M4 10h2M6 18H4c0-1 2-2 2-3s-1-1.500-2-1",
  list: "M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01",
  code: "M16 18l6-6-6-6M8 6l-6 6 6 6",
  eraser: "M7 21l-4.300-4.300a2.400 2.400 0 0 1 0-3.400l9.600-9.600a2.400 2.400 0 0 1 3.400 0l5.600 5.600a2.400 2.400 0 0 1 0 3.400L13 21M22 21H7M5 11l9 9",
};

/** Point "forward" or "back": mirrored in Arabic. Chevrons are turned by the buttons that use them. */
const MIRRORED = new Set(["back", "reply", "logout", "send", "collapse", "expand"]);

/** Icon of Mail and Calendar: the admin's own drawing whenever there is one. */
export function I({ n, className = "h-[18px] w-[18px]", fill = "none" }: { n: string; className?: string; fill?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill={fill} className={cn("shrink-0", className, MIRRORED.has(n) && "rtl:-scale-x-100")} aria-hidden="true">
      <path d={PATHS[n] ?? ICON_PATHS[ALIAS[n] ?? n] ?? ICON_PATHS.file} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
