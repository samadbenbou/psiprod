import type { Section } from "./roles";

/**
 * Admin navigation: sidebar groups, command palette entries and quick-create actions.
 * `feature` hides an entry when the API does not implement that module (the PHP back end has none of them).
 */
export type NavItem = { to: string; label: string; icon: string; section: Section; end?: boolean; feature?: string; keywords?: string };
export type NavGroup = { id: string; title?: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    id: "overview",
    items: [
      { to: "/admin", label: "Tableau de bord", icon: "dashboard", section: "open", end: true, keywords: "dashboard home overview" },
      { to: "/admin/analytics", label: "Analytics", icon: "activity", section: "analytics", feature: "analytics", keywords: "visitors traffic pageviews audience" },
    ],
  },
  {
    id: "sales",
    title: "Ventes",
    items: [
      { to: "/admin/sales/quotes", label: "Devis", icon: "quote", section: "biz", feature: "biz", keywords: "quotes estimates" },
      { to: "/admin/sales/invoices", label: "Factures", icon: "invoice", section: "biz", feature: "biz", keywords: "invoices billing" },
      { to: "/admin/sales/credit-notes", label: "Avoirs", icon: "credit", section: "biz", feature: "biz", keywords: "credit notes refunds" },
      { to: "/admin/sales/delivery-notes", label: "Bons de livraison", icon: "truck", section: "biz", feature: "biz", keywords: "delivery notes BL" },
      { to: "/admin/sales/contracts", label: "Contrats", icon: "stamp", section: "biz", feature: "biz", keywords: "contracts agreements contrat عقد signature" },
      { to: "/admin/sales/clients", label: "Clients", icon: "clients", section: "biz", feature: "biz", keywords: "customers billing clients" },
      { to: "/admin/meetings", label: "Rendez-vous", icon: "calendar", section: "biz", feature: "calendar", keywords: "calendar meetings appointments booking calendrier réunion rdv client اجتماع موعد" },
      { to: "/admin/sales/payments", label: "Suivi paiements", icon: "wallet", section: "biz", feature: "biz", keywords: "payments collections receivables" },
    ],
  },
  {
    id: "purchases",
    title: "Achats & Dépenses",
    items: [
      { to: "/admin/purchases/orders", label: "Bons de commande", icon: "cart", section: "biz", feature: "biz", keywords: "purchase orders" },
      { to: "/admin/purchases/expenses", label: "Dépenses", icon: "receipt", section: "biz", feature: "biz", keywords: "expenses costs" },
      { to: "/admin/purchases/suppliers", label: "Fournisseurs", icon: "briefcase", section: "biz", feature: "biz", keywords: "suppliers vendors debt" },
    ],
  },
  {
    id: "stock",
    title: "Stock & Catalogue",
    items: [
      { to: "/admin/catalog", label: "Produits & Services", icon: "tag", section: "stock", feature: "biz", keywords: "products services catalog prices" },
      { to: "/admin/stock", label: "Stock", icon: "box", section: "stock", feature: "biz", keywords: "inventory stock" },
    ],
  },
  {
    id: "people",
    title: "Équipe & Recrutement",
    items: [
      { to: "/admin/staff", label: "Personnel", icon: "idcard", section: "staff", feature: "biz", keywords: "staff employees team hr" },
      { to: "/admin/hr-documents", label: "Documents RH", icon: "file", section: "staff", feature: "biz", keywords: "hr documents attestation certificat travail salaire bulletin fiche de paie payslip stage congé ordre de mission" },
      { to: "/admin/jobs", label: "Job openings", icon: "briefcase", section: "careers", feature: "careers", keywords: "jobs openings careers positions" },
      { to: "/admin/applications", label: "Applications", icon: "userCheck", section: "careers", feature: "careers", keywords: "applications candidates cv resumes" },
    ],
  },
  {
    id: "insights",
    title: "Pilotage",
    items: [
      { to: "/admin/statistics", label: "Statistiques", icon: "bars", section: "reports", feature: "biz", keywords: "statistics reports revenue charts" },
      { to: "/admin/business-settings", label: "Paramètres & Modèles", icon: "palette", section: "bizsettings", feature: "biz", keywords: "invoice template logo stamp watermark numbering tva ice" },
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
      { to: "/admin/orders", label: "Online bookings", icon: "cart", section: "orders", feature: "offers", keywords: "orders bookings réservations commandes services حجوزات" },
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
      { to: "/admin/seo", label: "SEO", icon: "seo", section: "marketing", feature: "seo", keywords: "meta titles descriptions google audit" },
      { to: "/admin/marketing", label: "Marketing tools", icon: "megaphone", section: "marketing", feature: "marketing", keywords: "google analytics tag manager pixel utm" },
      { to: "/admin/cookies", label: "Cookie banner", icon: "shield", section: "marketing", feature: "offers", keywords: "cookies consent gdpr rgpd privacy tracking pixel analytics" },
      { to: "/admin/subscribers", label: "Newsletter", icon: "mail", section: "marketing", feature: "marketing", keywords: "subscribers emails" },
      { to: "/admin/qr", label: "QR codes", icon: "qr", section: "marketing", feature: "qr", keywords: "qr code generator vcard wifi map link event festival badge scan analytics" },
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
      { to: "/admin/messages", label: "Messages", icon: "messages", section: "inbox" },
      { to: "/admin/chat", label: "Live chat", icon: "chat", section: "inbox", feature: "chat", keywords: "live chat conversations visitors" },
      { to: "/admin/tickets", label: "Complaints & support", icon: "alert", section: "tickets", feature: "tickets", keywords: "tickets complaints support réclamations شكايات" },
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
  { to: "/admin/purchases/expenses?new=1", label: "Nouvelle dépense", icon: "receipt", section: "biz", feature: "biz" },
  { to: "/admin/sales/payments?new=1", label: "Enregistrer un paiement", icon: "wallet", section: "biz", feature: "biz" },
  { to: "/admin/meetings?new=1", label: "Nouveau rendez-vous", icon: "calendar", section: "biz", feature: "calendar" },
  { to: "/admin/jobs/new", label: "New job opening", icon: "briefcase", section: "careers", feature: "careers" },
  { to: "/admin/posts/new", label: "New blog article", icon: "texts", section: "blog" },
  { to: "/admin/projects/new", label: "New project", icon: "projects", section: "content" },
];
