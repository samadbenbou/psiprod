// @ts-check
/**
 * Admin roles. Each role opens a set of sections; every /api/admin/* route belongs to one section.
 * Keep in sync with frontend/src/admin/roles.ts.
 *
 *   admin      everything, including users
 *   finance    commercial module (sales, CRM, purchases, stock, payments, statistics, settings), accounting, staff
 *   accountant accounting, sales, purchases, statistics, staff and payslips; no stock, company settings or bookings
 *   commercial salesperson: sales, CRM, purchases, website messages and live chat, nothing else
 *   hr         recruitment (job openings, applications), staff, inbox
 *   marketing_director  everything of marketing, and the social network accounts themselves (connect, remove)
 *   editor     content writer: website content, blog, pages, texts, social posts
 *   marketing  digital marketer: social posts, content, blog, website texts & pages, SEO, marketing tools, CRM, offers, analytics
 *
 * The commercial module has four sections: "biz" (sales and purchases), "stock" (catalogue and stock),
 * "reports" (statistics, revenue and profit) and "bizsettings" (company settings and templates).
 * The inbox has three: "inbox" (messages and live chat), "tickets" (complaints) and "chatbot" (chat assistant settings).
 *
 * Services booked online (orders) are open to finance and marketing.
 */
import { HttpError } from './http.js';

export const ROLES = /** @type {const} */ (['admin', 'finance', 'accountant', 'commercial', 'hr', 'marketing_director', 'editor', 'marketing']);

/** @type {Record<string, string[]>} */
export const ROLE_SECTIONS = {
  admin: ['*'],
  finance: ['accounting', 'biz', 'crm', 'stock', 'reports', 'bizsettings', 'orders', 'staff', 'media'],
  accountant: ['accounting', 'biz', 'reports', 'staff', 'media'],
  commercial: ['biz', 'crm', 'inbox'],
  hr: ['careers', 'staff', 'inbox', 'tickets', 'chatbot', 'media'],
  marketing_director: ['content', 'blog', 'website', 'media', 'marketing', 'crm', 'orders', 'analytics', 'social', 'socialaccounts'],
  editor: ['content', 'blog', 'website', 'media', 'social'],
  marketing: ['content', 'blog', 'website', 'media', 'marketing', 'crm', 'orders', 'analytics', 'social'],
};

/** Sections every signed-in user can use. */
const OPEN = new Set(['stats', 'account', 'activity', 'me', 'notifications', 'ai', 'assistant']);

/** /api/admin/<first segment> => section */
const SECTION_OF = /** @type {Record<string, string>} */ ({
  projects: 'content',
  services: 'content',
  productions: 'content',
  production_videos: 'content',
  artists: 'content',
  clients: 'content',
  milestones: 'content',
  team: 'content',
  testimonials: 'content',
  posts: 'blog',
  pages: 'website',
  texts: 'website',
  settings: 'website',
  media: 'media',
  messages: 'inbox',
  users: 'users',
  biz: 'biz',
  crm: 'crm',
  accounting: 'accounting',
  calendar: 'biz',
  jobs: 'careers',
  applications: 'careers',
  analytics: 'analytics',
  marketing: 'marketing',
  subscribers: 'marketing',
  cookies: 'marketing',
  popup: 'marketing',
  leads: 'marketing',
  coupons: 'marketing',
  referrals: 'marketing',
  orders: 'orders',
  chat: 'inbox',
  tickets: 'tickets',
  faqs: 'website',
  qr: 'marketing',
  social: 'social',
  'staff-files': 'staff',
  'mail-accounts': 'users',
});

export const isRole = (/** @type {unknown} */ r) => typeof r === 'string' && /** @type {readonly string[]} */ (ROLES).includes(r);

/** @param {string | undefined | null} role @param {string} section */
export function can(role, section) {
  // Accounts from before the roles have none: administrators. A role this version does not know opens nothing.
  const list = ROLE_SECTIONS[role || 'admin'] || [];
  return list.includes('*') || list.includes(section);
}

/**
 * Section of an admin route, e.g. ['admin','biz','staff'] => 'staff'.
 * @param {string[]} seg @param {string} [method]
 */
export function sectionOf(seg, method = 'GET') {
  const first = seg[1] || '';
  if (OPEN.has(first)) return 'open';
  // Staff and HR documents (attestations, payslips) are open to finance and HR; contracts stay in "biz".
  if (first === 'biz' && (seg[2] === 'staff' || seg[2] === 'hr-documents')) return 'staff';
  // Quotes and invoices read the catalogue and the settings: only the pages that change them are closed.
  if (first === 'biz' && seg[2] === 'items' && (method !== 'GET' || seg[3])) return 'stock';
  if (first === 'biz' && seg[2] === 'settings' && method !== 'GET') return 'bizsettings';
  if (first === 'biz' && seg[2] === 'stats') return 'reports';
  // Writing posts is open to the marketing team; connecting and removing the accounts is not.
  if (first === 'social' && (['connect', 'accounts', 'clients'].includes(seg[2]))) return 'socialaccounts';
  if (first === 'chat' && ['settings', 'unanswered', 'test'].includes(seg[2])) return 'chatbot';
  // Reading the media library is needed by every role that picks an image.
  return SECTION_OF[first] || 'admin';
}

/**
 * Throws 403 when the user's role cannot use this route.
 * GET media is open to every role (image pickers) and sales can add files (expense receipts); staff is reachable from both finance and HR.
 * @param {{ role?: string }} user @param {string[]} seg @param {string} method
 */
export function requireSection(user, seg, method) {
  const section = sectionOf(seg, method);
  if (section === 'open') return;
  if (section === 'media' && (method === 'GET' || (method === 'POST' && can(user.role, 'biz')))) return;
  if (!can(user.role, section)) throw new HttpError(403, 'forbidden', { section });
}

/** Modules this API implements: the admin hides the others (the PHP API has none of them). */
export const FEATURES = ['roles', 'biz', 'crm', 'accounting', 'careers', 'analytics', 'marketing', 'seo', 'chat', 'security', 'ai', 'qr', 'assistant', 'mail', 'calendar', 'offers', 'tickets', 'social'];
