// @ts-check
/** First-party, cookie-less website analytics (page views + conversions) and the admin reports. */
import { fail, sendJson } from './http.js';

/**
 * Public beacon: POST /api/track
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {string} method
 */
export async function trackRoute(req, res, method) {
  void req; void method;
  return sendJson(res, 202, { ok: true });
}

/**
 * Server-side conversion event (contact form sent, job application, newsletter sign-up…).
 * @param {import('node:http').IncomingMessage} req @param {string} type @param {string} [path]
 */
export async function recordEvent(req, type, path = '') {
  void req; void type; void path;
}

/**
 * Admin reports: GET /api/admin/analytics
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, name: string, role?: string }} me
 * @param {string[]} seg
 * @param {string} method
 */
export async function analyticsAdminRoute(req, res, me, seg, method) {
  void req; void res; void me; void seg; void method;
  fail(404, 'not_found');
}
