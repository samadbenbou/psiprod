import type { Category, MailFolder } from "./types";

/** Each folder has its colour, in the menu and on the button that moves a message there. */
export const FOLDER_COLOR: Record<Exclude<MailFolder, "custom">, string> = {
  inbox: "text-brand-600",
  starred: "text-amber-500",
  drafts: "text-sky-600 dark:text-sky-400",
  snoozed: "text-cyan-600 dark:text-cyan-400",
  scheduled: "text-violet-600 dark:text-violet-400",
  sent: "text-blue-600 dark:text-blue-400",
  archive: "text-emerald-600 dark:text-emerald-400",
  spam: "text-orange-600 dark:text-orange-400",
  trash: "text-rose-700 dark:text-rose-300",
};

/** Tabs of the inbox. */
export const CATEGORIES: { id: Category; label: string; icon: string; color: string }[] = [
  { id: "primary", label: "Primary", icon: "inbox", color: "text-brand-600" },
  { id: "promotions", label: "Promotions", icon: "tag", color: "text-emerald-600 dark:text-emerald-400" },
  { id: "social", label: "Social", icon: "users", color: "text-blue-600 dark:text-blue-400" },
];

const LABELS = ["text-teal-600 dark:text-teal-400", "text-fuchsia-600 dark:text-fuchsia-400", "text-lime-700 dark:text-lime-400", "text-indigo-600 dark:text-indigo-400", "text-yellow-600 dark:text-yellow-400", "text-pink-600 dark:text-pink-400"];

/** Colour of a folder made by the user: always the same one for the same folder. */
export const labelColor = (id: number) => LABELS[id % LABELS.length];
