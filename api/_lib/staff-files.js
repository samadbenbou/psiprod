// @ts-check
/**
 * Private staff files (CIN recto / verso, RIB scan...). Stored in the database, never in the public media library,
 * served only to signed-in users of the "staff" section with Cache-Control: no-store.
 * Route: /api/admin/staff-files/*
 *
 *   GET    /api/admin/staff-files?staff_id=N   metadata only  → { items: [{ id, staff_id, kind, name, mime, size, created_at, uploaded_by_name }] }
 *   POST   /api/admin/staff-files              { staff_id, kind, name?, mime, data: base64 } → { item }
 *                                              cin_front / cin_back / rib replace the previous file of that kind
 *   GET    /api/admin/staff-files/<id>         the file itself (inline; ?download=1 to save it)
 *   DELETE /api/admin/staff-files/<id>
 */
import { fail, jsonBody, queryOf, sendJson, str } from './http.js';
import { one, query, rows } from './db.js';
import { logActivity } from './activity.js';

export const STAFF_FILE_KINDS = /** @type {const} */ (['cin_front', 'cin_back', 'rib', 'other']);
/** One file per kind, except "other". */
const SINGLE = new Set(['cin_front', 'cin_back', 'rib']);
const KIND_LABEL = /** @type {Record<string, string>} */ ({ cin_front: 'CIN recto', cin_back: 'CIN verso', rib: 'RIB', other: 'Document' });
/** Allowed types, checked against the first bytes of the file (the declared type alone is not trusted). */
const MAGIC = /** @type {Record<string, (b: Buffer) => boolean>} */ ({
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  'application/pdf': (b) => b.subarray(0, 5).toString('latin1') === '%PDF-',
});
const MAX_BYTES = 3 * 1024 * 1024;
const EXT = /** @type {Record<string, string>} */ ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' });

const META = `SELECT f.id, f.staff_id, f.kind, f.name, f.mime, f.size, f.created_at, u.name AS uploaded_by_name
  FROM biz_staff_files f LEFT JOIN users u ON u.id = f.uploaded_by`;

/** Header-safe file name (ASCII for filename=, UTF-8 for filename*=). @param {string} name */
function disposition(name, download = false) {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '');
  return `${download ? 'attachment' : 'inline'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, role: string, name?: string }} me
 * @param {string[]} seg
 * @param {string} method
 */
export async function staffFilesRoute(req, res, me, seg, method) {
  const id = seg[2] && /^\d+$/.test(seg[2]) ? Number(seg[2]) : null;
  if (seg[2] && !id) fail(404, 'not_found');
  if (seg[3]) fail(404, 'not_found');

  if (!id && method === 'GET') {
    const staffId = Number(str(queryOf(req).staff_id)) || 0;
    if (!staffId) fail(422, 'validation', { field: 'staff_id' });
    return sendJson(res, 200, { items: await rows(`${META} WHERE f.staff_id = $1 ORDER BY f.kind, f.created_at DESC, f.id DESC`, [staffId]) }, { 'Cache-Control': 'no-store' });
  }

  if (!id && method === 'POST') {
    const input = await jsonBody(req);
    const staffId = Number(input.staff_id) || 0;
    const staff = staffId ? await one('SELECT id, name FROM biz_staff WHERE id = $1', [staffId]) : null;
    if (!staff) fail(404, 'not_found');
    const kind = STAFF_FILE_KINDS.includes(/** @type {any} */ (str(input.kind))) ? str(input.kind) : 'other';
    const mime = str(input.mime).toLowerCase().trim();
    if (!MAGIC[mime]) fail(422, 'file_type_not_allowed');
    const b64 = str(input.data).replace(/^data:[^,]*,/, '').replace(/\s/g, '');
    if (!b64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) fail(422, 'validation', { field: 'data' });
    if (b64.length > Math.ceil(MAX_BYTES / 3) * 4 + 4) fail(413, 'file_too_large');
    const data = Buffer.from(b64, 'base64');
    if (data.length > MAX_BYTES) fail(413, 'file_too_large');
    if (data.length < 16 || !MAGIC[mime](data)) fail(422, 'file_type_not_allowed');
    const base = str(input.name).replace(/[\\/\r\n\t]/g, ' ').trim().slice(0, 150);
    const name = base || `${KIND_LABEL[kind]} - ${staff.name}.${EXT[mime]}`.slice(0, 190);
    if (SINGLE.has(kind)) await query('DELETE FROM biz_staff_files WHERE staff_id = $1 AND kind = $2', [staffId, kind]);
    const r = await one(
      'INSERT INTO biz_staff_files (staff_id, kind, name, mime, size, data, uploaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
      [staffId, kind, name, mime, data.length, data, me.id],
    );
    await logActivity(me, 'created', 'staff_file', staffId, `${staff.name} — ${KIND_LABEL[kind]}`);
    return sendJson(res, 201, { item: await one(`${META} WHERE f.id = $1`, [r.id]) });
  }

  if (id && method === 'GET') {
    const f = await one('SELECT id, name, mime, size, data FROM biz_staff_files WHERE id = $1', [id]);
    if (!f) fail(404, 'not_found');
    const body = /** @type {Buffer} */ (f.data);
    res.statusCode = 200;
    res.setHeader('Content-Type', MAGIC[f.mime] ? f.mime : 'application/octet-stream');
    res.setHeader('Content-Length', String(body.length));
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (f.mime !== 'application/pdf') res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
    res.setHeader('Content-Disposition', disposition(String(f.name || `file-${id}`), str(queryOf(req).download) === '1'));
    res.end(body);
    return;
  }

  if (id && method === 'DELETE') {
    const f = await one(
      'DELETE FROM biz_staff_files f USING biz_staff s WHERE f.id = $1 AND s.id = f.staff_id RETURNING f.staff_id, f.kind, s.name AS staff_name',
      [id],
    );
    if (!f) fail(404, 'not_found');
    await logActivity(me, 'deleted', 'staff_file', Number(f.staff_id), `${f.staff_name} — ${KIND_LABEL[f.kind] || KIND_LABEL.other}`);
    return sendJson(res, 200, { ok: true });
  }

  fail(405, 'method_not_allowed');
}
