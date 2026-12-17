// @ts-check
/** Marketing tools: newsletter sign-ups (public) and subscriber management (admin). */
import { fail } from './http.js';

/**
 * Public: POST /api/newsletter
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {string} method
 */
export async function newsletterRoute(req, res, method) {
  void req; void res; void method;
  fail(404, 'not_found');
}

/**
 * Admin: /api/admin/subscribers/... and /api/admin/marketing/...
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, name: string, role?: string }} me
 * @param {string[]} seg
 * @param {string} method
 */
export async function marketingAdminRoute(req, res, me, seg, method) {
  void req; void res; void me; void seg; void method;
  fail(404, 'not_found');
}
