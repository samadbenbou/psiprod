import { tr, trAll } from "./i18n";
import type { Section } from "./roles";

/**
 * Admin navigation: sidebar groups, command palette entries and quick-create actions.
 * `feature` hides an entry when the API does not implement that module (the PHP back end has none of them).
 */
/** What waits to be dealt with: `counts` of GET /api/admin/notifications. */
export type NavBadge = "messages" | "chat" | "tickets" | "applications" | "orders" | "client_forms" | "crm_tasks" | "overdue" | "stock";
/** Someone is waiting for the team (red badge). The other counts are reminders and stay quiet. */
export const URGENT_BADGES: readonly NavBadge[] = ["messages", "chat", "tickets", "applications", "orders", "client_forms"];

/** How many people are waiting for the team: the red circle on Admin in the mobile app. */
export const waiting = (counts: Partial<Record<NavBadge, number>>) => URGENT_BADGES.reduce((n, b) => n + (counts[b] ?? 0), 0);

/** Pages outside of the admin. On the web, they are not in its router. */
export const isOutside = (to: string) => !to.startsWith("/admin");
/** In the app too, the page of the video meetings has its own router. */
export const isAlone = (to: string) => to === "/meet";

export type NavItem = { to: string; label: string; icon: string; section: Section; end?: boolean; feature?: string; keywords?: string; badge?: NavBadge };
export type NavGroup = { id: string; title?: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    id: "overview",
    items: [
      { to: "/admin", label: "Tableau de bord", icon: "dashboard", section: "open", end: true, keywords: "dashboard home overview" },
      { to: "/chat", label: "Chat de l'équipe", icon: "chat", section: "open", keywords: "team chat messages channels canaux messagerie collègues clickup slack الفريق دردشة" },
      { to: "/meet", label: "Réunions vidéo", icon: "video", section: "open", keywords: "meet video calls appel visio réunion compte rendu report zoom اجتماع فيديو" },
      { to: "/admin/analytics", label: "Analytics", icon: "activity", section: "analytics", feature: "analytics", keywords: "visitors traffic pageviews audience" },
      // Part of the dashboard page (DashboardPage.tsx).
      { to: "/admin#statistics", label: "Statistiques", icon: "bars", section: "reports", feature: "biz", keywords: "statistics reports revenue charts" },
    ],
  },
  {
    id: "crm",
    title: "CRM",
    items: [
      { to: "/admin/crm", label: "Pipeline", icon: "columns", section: "crm", feature: "crm", end: true, keywords: "crm deals affaires opportunités transactions opportunities kanban hubspot zoho صفقات" },
      { to: "/admin/crm/contacts", label: "Contacts", icon: "team", section: "crm", feature: "crm", keywords: "crm people prospects leads personnes جهات الاتصال" },
      { to: "/admin/crm/companies", label: "Sociétés", icon: "briefcase", section: "crm", feature: "crm", keywords: "crm companies entreprises accounts شركات" },
      { to: "/admin/crm/followups", label: "Relances", icon: "bell", section: "crm", feature: "crm", keywords: "crm follow-ups tasks reminders rappels tâches متابعة", badge: "crm_tasks" },
      { to: "/admin/crm/reports", label: "Rapports CRM", icon: "pie", section: "crm", feature: "crm", keywords: "crm reports forecast prévision win rate تقارير" },
    ],
  },
  {
    id: "sales",
    title: "Ventes",
    items: [
      { to: "/admin/sales/quotes", label: "Devis", icon: "quote", section: "biz", feature: "biz", keywords: "quotes estimates عرض سعر" },
      { to: "/admin/sales/invoices", label: "Factures", icon: "invoice", section: "biz", feature: "biz", keywords: "invoices billing فاتورة" },
      { to: "/admin/sales/credit-notes", label: "Avoirs", icon: "credit", section: "biz", feature: "biz", keywords: "credit notes refunds" },
      { to: "/admin/sales/delivery-notes", label: "Bons de livraison", icon: "truck", section: "biz", feature: "biz", keywords: "delivery notes BL" },
      { to: "/admin/sales/contracts", label: "Contrats", icon: "stamp", section: "biz", feature: "biz", keywords: "contracts agreements contrat عقد signature" },
      { to: "/admin/sales/clients", label: "Clients", icon: "clients", section: "biz", feature: "biz", keywords: "customers billing clients زبون عميل", badge: "client_forms" },
      { to: "/admin/meetings", label: "Rendez-vous", icon: "calendar", section: "biz", feature: "calendar", keywords: "calendar meetings appointments booking calendrier réunion rdv client اجتماع موعد" },
      { to: "/admin/sales/payments", label: "Suivi paiements", icon: "wallet", section: "biz", feature: "biz", keywords: "payments collections receivables", badge: "overdue" },
      { to: "/admin/business-settings", label: "Paramètres & Modèles", icon: "palette", section: "bizsettings", feature: "biz", keywords: "invoice template logo stamp watermark numbering tva ice" },
    ],
  },
  {
    id: "purchases",
    title: "Achats & Dépenses",
    items: [
      { to: "/admin/purchases/orders", label: "Bons de commande", icon: "cart", section: "biz", feature: "biz", keywords: "purchase orders" },
      { to: "/admin/purchases/expenses", label: "Dépenses", icon: "receipt", section: "biz", feature: "biz", keywords: "expenses costs مصروف" },
      { to: "/admin/purchases/suppliers", label: "Fournisseurs", icon: "briefcase", section: "biz", feature: "biz", keywords: "suppliers vendors debt" },
    ],
  },
  {
    id: "accounting",
    title: "Comptabilité",
    items: [
      { to: "/admin/accounting", label: "Vue comptable", icon: "coins", section: "accounting", feature: "accounting", end: true, keywords: "accounting accountant comptable comptabilité محاسبة échéances deadlines" },
      { to: "/admin/accounting/entries", label: "Écritures", icon: "table", section: "accounting", feature: "accounting", keywords: "journal entries bookkeeping écritures" },
      { to: "/admin/accounting/ledger", label: "Grand livre et balance", icon: "columns", section: "accounting", feature: "accounting", keywords: "general ledger trial balance accounts comptes" },
      { to: "/admin/accounting/vat", label: "TVA", icon: "percent", section: "accounting", feature: "accounting", keywords: "vat tax return déclaration simpl dgi ضريبة" },
      { to: "/admin/accounting/statements", label: "États financiers", icon: "chart", section: "accounting", feature: "accounting", keywords: "cpc bilan balance sheet income statement profit immobilisations amortissement" },
      { to: "/admin/accounting/liasse", label: "Liasse fiscale et IS", icon: "stamp", section: "accounting", feature: "accounting", keywords: "tax package bilan simpl-is dgi impôt sociétés corporate tax acompte" },
      { to: "/admin/accounting/payroll", label: "Salaires et CNSS", icon: "idcard", section: "accounting", feature: "accounting", keywords: "payroll salaries cnss damancom ir 9421 simpl-ir bulletin paie أجور" },
      { to: "/admin/accounting/bank", label: "Rapprochement bancaire", icon: "wallet", section: "accounting", feature: "accounting", keywords: "bank reconciliation relevé statement" },
      { to: "/admin/accounting/closings", label: "Clôtures", icon: "lock", section: "accounting", feature: "accounting", keywords: "close month clôture" },
      { to: "/admin/accounting/settings", label: "Réglages comptables", icon: "settings", section: "accounting", feature: "accounting", keywords: "chart of accounts plan comptable cgnc" },
    ],
  },
  {
    id: "stock",
    title: "Stock & Catalogue",
    items: [
      { to: "/admin/catalog", label: "Produits & Services", icon: "tag", section: "stock", feature: "biz", keywords: "products services catalog prices" },
      { to: "/admin/stock", label: "Stock", icon: "box", section: "stock", feature: "biz", keywords: "inventory stock", badge: "stock" },
    ],
  },
  {
    id: "people",
    title: "Équipe & Recrutement",
    items: [
      { to: "/admin/staff", label: "Personnel", icon: "idcard", section: "staff", feature: "biz", keywords: "staff employees team hr" },
      { to: "/admin/hr-documents", label: "Documents RH", icon: "file", section: "staff", feature: "biz", keywords: "hr documents attestation certificat travail salaire bulletin fiche de paie payslip stage congé ordre de mission" },
      { to: "/admin/jobs", label: "Job openings", icon: "briefcase", section: "careers", feature: "careers", keywords: "jobs openings careers positions" },
      { to: "/admin/applications", label: "Applications", icon: "userCheck", section: "careers", feature: "careers", keywords: "applications candidates cv resumes", badge: "applications" },
    ],
  },
  {
    id: "content",
    title: "Content",
    items: [
      { to: "/admin/projects", label: "Projects", icon: "projects", section: "content" },
      { to: "/admin/services", label: "Services", icon: "services", section: "content" },
      { to: "/admin/productions", label: "Productions", icon: "video", section: "content" },
      { to: "/admin/production_videos", label: "Videos", icon: "monitor", section: "content", keywords: "youtube episodes channel videos jinan ilham elham podcast documentary" },
      { to: "/admin/artists", label: "Artists", icon: "star", section: "content" },
      { to: "/admin/posts", label: "Blog", icon: "texts", section: "blog", keywords: "articles posts" },
      { to: "/admin/team", label: "Team", icon: "team", section: "content", keywords: "people crew members" },
      { to: "/admin/studio", label: "Studio & tools", icon: "layers", section: "content", feature: "careers", keywords: "software tools adobe blender cinema 4d ccm certificate" },
      { to: "/admin/clients", label: "Client logos", icon: "clients", section: "content", keywords: "partners logos" },
      { to: "/admin/milestones", label: "Timeline", icon: "milestones", section: "content" },
      { to: "/admin/testimonials", label: "Testimonials", icon: "testimonials", section: "content" },
    ],
  },
  {
    id: "offers",
    title: "Offers & leads",
    items: [
      { to: "/admin/orders", label: "Online bookings", icon: "cart", section: "orders", feature: "offers", keywords: "orders bookings réservations commandes services حجوزات", badge: "orders" },
      { to: "/admin/leads", label: "Leads", icon: "userCheck", section: "marketing", feature: "offers", keywords: "prospects emails campaign promotions عملاء محتملون" },
      { to: "/admin/coupons", label: "Coupons", icon: "percent", section: "marketing", feature: "offers", keywords: "promo codes discount réductions تخفيض" },
      { to: "/admin/referrals", label: "Referrals", icon: "share", section: "marketing", feature: "offers", keywords: "refer a friend parrainage إحالة" },
      { to: "/admin/popup", label: "Offer popup", icon: "tag", section: "marketing", feature: "offers", keywords: "popup email welcome discount bienvenue" },
    ],
  },
  {
    id: "marketing",
    title: "Marketing & SEO",
    items: [
      { to: "/admin/social", label: "Réseaux sociaux", icon: "share", section: "social", feature: "social", keywords: "social media facebook instagram linkedin tiktok youtube publish post schedule publier programmer publication نشر منشور" },
      { to: "/admin/seo", label: "SEO", icon: "seo", section: "marketing", feature: "seo", keywords: "meta titles descriptions google audit" },
      { to: "/admin/marketing", label: "Marketing tools", icon: "megaphone", section: "marketing", feature: "marketing", keywords: "google analytics tag manager pixel utm" },
      { to: "/admin/cookies", label: "Cookie banner", icon: "shield", section: "marketing", feature: "offers", keywords: "cookies consent gdpr rgpd privacy tracking pixel analytics" },
      { to: "/admin/subscribers", label: "Newsletter", icon: "mail", section: "marketing", feature: "marketing", keywords: "subscribers emails" },
      { to: "/admin/qr", label: "QR codes", icon: "qr", section: "marketing", feature: "qr", keywords: "qr code generator vcard wifi map link event festival scan analytics" },
    ],
  },
  {
    id: "website",
    title: "Website",
    items: [
      { to: "/admin/pages", label: "Pages", icon: "file", section: "website" },
      { to: "/admin/texts", label: "Website texts", icon: "texts", section: "website" },
      { to: "/admin/faqs", label: "FAQ & chat answers", icon: "messages", section: "website", feature: "chat", keywords: "faq questions answers chat assistant" },
      { to: "/admin/media", label: "Media library", icon: "media", section: "media" },
      { to: "/admin/settings", label: "Settings", icon: "settings", section: "website" },
    ],
  },
  {
    id: "inbox",
    title: "Inbox",
    items: [
      { to: "/admin/messages", label: "Messages", icon: "messages", section: "inbox", badge: "messages" },
      { to: "/admin/chat", label: "Live chat", icon: "chat", section: "inbox", feature: "chat", keywords: "live chat conversations visitors", badge: "chat" },
      { to: "/admin/tickets", label: "Complaints & support", icon: "alert", section: "tickets", feature: "tickets", keywords: "tickets complaints support réclamations شكايات", badge: "tickets" },
      { to: "/admin/mail-accounts", label: "Comptes mail", icon: "mail", section: "users", feature: "mail", keywords: "webmail mailboxes email accounts boîtes mail psiprod mail.psiprod.com" },
    ],
  },
  {
    id: "access",
    title: "Access",
    items: [
      { to: "/admin/users", label: "Users & roles", icon: "users", section: "users" },
      { to: "/admin/account", label: "My account", icon: "account", section: "open" },
    ],
  },
];

/** "+ Nouveau" menu and command palette shortcuts. */
export const QUICK_CREATE: NavItem[] = [
  { to: "/admin/sales/invoices/new", label: "Nouvelle facture", icon: "invoice", section: "biz", feature: "biz" },
  { to: "/admin/sales/quotes/new", label: "Nouveau devis", icon: "quote", section: "biz", feature: "biz" },
  { to: "/admin/sales/clients?new=1", label: "Nouveau client", icon: "clients", section: "biz", feature: "biz" },
  { to: "/admin/purchases/expenses?new=1", label: "Nouvelle dépense", icon: "receipt", section: "biz", feature: "biz" },
  { to: "/admin/sales/payments?new=1", label: "Enregistrer un paiement", icon: "wallet", section: "biz", feature: "biz" },
  { to: "/admin/crm?new=1", label: "Nouvelle affaire", icon: "columns", section: "crm", feature: "crm" },
  { to: "/admin/crm/contacts?new=1", label: "Nouveau contact", icon: "team", section: "crm", feature: "crm" },
  { to: "/admin/meetings?new=1", label: "Nouveau rendez-vous", icon: "calendar", section: "biz", feature: "calendar" },
  { to: "/admin/jobs/new", label: "New job opening", icon: "briefcase", section: "careers", feature: "careers" },
  { to: "/admin/social/new", label: "Nouvelle publication", icon: "share", section: "social", feature: "social" },
  { to: "/admin/posts/new", label: "New blog article", icon: "texts", section: "blog" },
  { to: "/admin/projects/new", label: "New project", icon: "projects", section: "content" },
];

/* ------------------------------------------------------------------ search */

/** Lower case, without accents, Arabic vowel signs or letter variants (أ/ا, ة/ه, ى/ي). */
const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f\u0610-\u061a\u0640\u064b-\u065f\u0670]/g, "")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي");

/** Entries matching every typed word, in any interface language; names starting with the search come first, then the shortest. */
export function searchNav<T extends NavItem & { group: string }>(entries: T[], query: string): T[] {
  const q = fold(query).trim();
  if (!q) return entries;
  const words = q.split(/\s+/);
  const rank = (e: T) => {
    const names = [tr(e.label), ...trAll(e.label).split(" ")].map(fold);
    if (names.some((n) => n.startsWith(q))) return 0;
    const label = fold(trAll(e.label));
    if (words.every((w) => label.includes(w))) return 1;
    return words.every((w) => `${label} ${fold(`${trAll(e.group)} ${e.keywords ?? ""}`)}`.includes(w)) ? 2 : 3;
  };
  return entries
    .map((e) => ({ e, r: rank(e) }))
    .filter((x) => x.r < 3)
    .sort((a, b) => a.r - b.r || tr(a.e.label).split(" ").length - tr(b.e.label).split(" ").length)
    .map((x) => x.e);
}
