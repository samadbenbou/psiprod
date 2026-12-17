// @ts-check
/**
 * Careers: public job applications (CV + cover letter upload) and the HR applications pipeline.
 * Job openings themselves are a generic resource (RESOURCES.jobs in resources.js).
 */
import { fail } from './http.js';

/**
 * Public routes: /api/careers/...
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {string[]} seg
 * @param {string} method
 */
export async function careersPublicRoute(req, res, seg, method) {
  void req; void res; void seg; void method;
  fail(404, 'not_found');
}

/**
 * Admin routes: /api/admin/applications/...
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, name: string, role?: string }} me
 * @param {string[]} seg
 * @param {string} method
 */
export async function applicationsAdminRoute(req, res, me, seg, method) {
  void req; void res; void me; void seg; void method;
  fail(404, 'not_found');
}
