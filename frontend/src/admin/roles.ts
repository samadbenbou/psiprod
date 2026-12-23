/** Admin roles — mirror of api/_lib/roles.js (the API enforces them; the admin only hides what a role cannot use). */

export type Role = "admin" | "finance" | "hr" | "editor" | "marketing" | "sales";

export const ROLES: { value: Role; label: string; text: string }[] = [
  { value: "admin", label: "Administrator", text: "Everything, including users and roles." },
  { value: "finance", label: "Finance / Commercial", text: "Sales, purchases, stock, payments, online bookings, statistics and staff." },
  { value: "hr", label: "HR / Recruitment", text: "Job openings, applications, staff and the inbox." },
  { value: "editor", label: "Content writer", text: "Projects, blog, pages, website texts and media." },
  { value: "marketing", label: "Marketing", text: "Blog, SEO, marketing tools, offers, online bookings, analytics, website texts and the inbox." },
  { value: "sales", label: "Sales team", text: "Live chat, complaint tickets and website messages only." },
];

export type Section = "open" | "content" | "blog" | "website" | "media" | "inbox" | "users" | "biz" | "staff" | "careers" | "analytics" | "marketing" | "orders";

const ROLE_SECTIONS: Record<Role, Section[] | ["*"]> = {
  admin: ["*"],
  finance: ["biz", "orders", "staff", "media"],
  hr: ["careers", "staff", "inbox", "media"],
  editor: ["content", "blog", "website", "media"],
  marketing: ["content", "blog", "website", "media", "marketing", "orders", "analytics", "inbox"],
  sales: ["inbox"],
};

export function can(role: string | undefined, section: Section): boolean {
  if (section === "open") return true;
  const list = (ROLE_SECTIONS[(role as Role) in ROLE_SECTIONS ? (role as Role) : "admin"] ?? []) as string[];
  return list.includes("*") || list.includes(section);
}

/** Deleting conversations, tickets and messages, and the chat assistant's settings, are closed to the sales team. */
export const canManageInbox = (role?: string) => role !== "sales";

export const roleLabel = (r?: string) => ROLES.find((x) => x.value === r)?.label ?? "Administrator";
