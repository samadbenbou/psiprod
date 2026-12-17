// @ts-check
/** Commercial module (PSIPROD SARL AU): sales, purchases, stock, staff, payments, statistics. */
import { fail } from './http.js';

/**
 * Admin: /api/admin/biz/...
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, name: string, role?: string }} me
 * @param {string[]} seg
 * @param {string} method
 */
export async function bizRoute(req, res, me, seg, method) {
  void req; void res; void me; void seg; void method;
  fail(404, 'not_found');
}

/**
 * Public read-only shared document: GET /api/doc/<token>
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string[]} seg
 * @param {string} method
 */
export async function publicDocRoute(req, res, seg, method) {
  void req; void res; void seg; void method;
  fail(404, 'not_found');
}
