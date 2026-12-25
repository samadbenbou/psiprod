/** Admin roles — mirror of api/_lib/roles.js (the API enforces them; the admin only hides what a role cannot use). */

export type Role = "admin" | "finance" | "accountant" | "commercial" | "hr" | "marketing_director" | "editor" | "marketing";

export const ROLES: { value: Role; label: string; text: string }[] = [
  { value: "admin", label: "Administrator", text: "Everything, including users and roles." },
  { value: "finance", label: "Finance / Accounting", text: "Accounting, sales, CRM, purchases, stock, payments, online bookings, statistics and staff." },
  { value: "accountant", label: "Accountant", text: "Accounting, VAT, invoices, expenses, payments, statistics and payslips." },
  { value: "commercial", label: "Commercial", text: "Only sales, CRM, purchases, website messages and live chat." },
  { value: "hr", label: "HR / Recruitment", text: "Job openings, applications, staff and the inbox." },
  { value: "marketing_director", label: "Marketing director", text: "Everything of the digital marketer, plus connecting the social network accounts." },
  { value: "editor", label: "Content writer", text: "Social media posts, projects, blog, pages, website texts and media." },
  { value: "marketing", label: "Digital marketer", text: "Social media posts, content, blog, SEO, marketing tools, CRM, offers, online bookings, analytics and website texts." },
];

export type Section = "open" | "content" | "blog" | "website" | "media" | "inbox" | "tickets" | "chatbot" | "users" | "biz" | "crm" | "accounting" | "stock" | "reports" | "bizsettings" | "staff" | "careers" | "analytics" | "marketing" | "orders" | "social" | "socialaccounts";

const ROLE_SECTIONS: Record<Role, Section[] | ["*"]> = {
  admin: ["*"],
  finance: ["accounting", "biz", "crm", "stock", "reports", "bizsettings", "orders", "staff", "media"],
  accountant: ["accounting", "biz", "reports", "staff", "media"],
  commercial: ["biz", "crm", "inbox"],
  hr: ["careers", "staff", "inbox", "tickets", "chatbot", "media"],
  marketing_director: ["content", "blog", "website", "media", "marketing", "crm", "orders", "analytics", "social", "socialaccounts"],
  editor: ["content", "blog", "website", "media", "social"],
  marketing: ["content", "blog", "website", "media", "marketing", "crm", "orders", "analytics", "social"],
};

export function can(role: string | undefined, section: Section): boolean {
  if (section === "open") return true;
  const list = (ROLE_SECTIONS[(role || "admin") as Role] ?? []) as string[];
  return list.includes("*") || list.includes(section);
}

export const roleLabel = (r?: string) => ROLES.find((x) => x.value === r)?.label ?? "Administrator";
