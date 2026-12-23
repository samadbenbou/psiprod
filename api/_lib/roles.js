// @ts-check
/**
 * Admin roles. Each role opens a set of sections; every /api/admin/* route belongs to one section.
 * Keep in sync with frontend/src/admin/roles.ts.
 *
 *   admin      everything, including users
 *   finance    commercial module (sales, purchases, stock, payments, statistics), staff
 *   hr         recruitment (job openings, applications), staff, inbox
 *   editor     content writer: website content, blog, pages, texts
 *   marketing  blog, website texts & pages, SEO, marketing tools, offers, analytics, inbox
 *   sales      inbox only: live chat, tickets, website messages; cannot delete them or change the chat assistant
 *
 * Services booked online (orders) are open to finance and marketing.
 */
import { HttpError } from './http.js';

export const ROLES = /** @type {const} */ (['admin', 'finance', 'hr', 'editor', 'marketing', 'sales']);

/** @type {Record<string, string[]>} */
export const ROLE_SECTIONS = {
  admin: ['*'],
  finance: ['biz', 'orders', 'staff', 'media'],
  hr: ['careers', 'staff', 'inbox', 'media'],
  editor: ['content', 'blog', 'website', 'media'],
  marketing: ['content', 'blog', 'website', 'media', 'marketing', 'orders', 'analytics', 'inbox'],
  sales: ['inbox'],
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
  tickets: 'inbox',
  faqs: 'website',
  qr: 'marketing',
  'staff-files': 'staff',
  'mail-accounts': 'users',
});

export const isRole = (/** @type {unknown} */ r) => typeof r === 'string' && /** @type {readonly string[]} */ (ROLES).includes(r);

/** @param {string | undefined | null} role @param {string} section */
export function can(role, section) {
  const list = ROLE_SECTIONS[role && isRole(role) ? role : 'admin'] || [];
  return list.includes('*') || list.includes(section);
}

/**
 * Section of an admin route, e.g. ['admin','biz','staff'] => 'staff'.
 * @param {string[]} seg
 */
export function sectionOf(seg) {
  const first = seg[1] || '';
  if (OPEN.has(first)) return 'open';
  // Staff and HR documents (attestations, payslips) are open to finance and HR; contracts stay in "biz".
  if (first === 'biz' && (seg[2] === 'staff' || seg[2] === 'hr-documents')) return 'staff';
  // Reading the media library is needed by every role that picks an image.
  return SECTION_OF[first] || 'admin';
}

/**
 * Throws 403 when the user's role cannot use this route.
 * GET media is open to every role (image pickers); staff is reachable from both finance and HR.
 * @param {{ role?: string }} user @param {string[]} seg @param {string} method
 */
export function requireSection(user, seg, method) {
  const section = sectionOf(seg);
  if (section === 'open') return;
  if (section === 'media' && method === 'GET') return;
  if (!can(user.role, section)) throw new HttpError(403, 'forbidden', { section });
  const assistant = seg[1] === 'chat' && (seg[2] === 'settings' || seg[2] === 'unanswered');
  if (user.role === 'sales' && (method === 'DELETE' || assistant)) throw new HttpError(403, 'forbidden', { section });
}

/** Modules this API implements: the admin hides the others (the PHP API has none of them). */
export const FEATURES = ['roles', 'biz', 'careers', 'analytics', 'marketing', 'seo', 'chat', 'security', 'ai', 'qr', 'assistant', 'mail', 'calendar', 'offers', 'tickets'];
