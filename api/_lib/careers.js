// @ts-check
/**
 * Careers: public job applications (CV + cover letter upload) and the HR applications pipeline.
 * Job openings themselves are a generic resource (RESOURCES.jobs in resources.js).
 *
 * Public:  POST /api/careers/upload     raw file body (≤ 4 MB, PDF / DOC / DOCX) → { token }
 *          POST /api/careers/apply      JSON application referencing the uploaded file tokens
 * Admin:   GET    /api/admin/applications                list (?job_id=&status=&q=)
 *          GET    /api/admin/applications/summary        dashboard widget data
 *          GET    /api/admin/applications/export         CSV (same filters as the list)
 *          GET    /api/admin/applications/files/:fileId  CV / letter download (?inline=1 for PDF preview)
 *          GET|PUT /api/admin/applications/settings       notification e-mail + candidate auto-reply
 *          GET|PUT|DELETE /api/admin/applications/:id
 *
 * Files are stored privately in Postgres (application_files.data, BYTEA), never in the public
 * Blob store: CVs contain personal data and are only reachable by signed-in HR / admin users.
 */
import crypto from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { pushToAdmins } from './push.js';
import { getSessionSecret, one, query, rateLimit, rows, scalar, settingSet, settingsAll } from './db.js';
import { LANGS, charLength, clientIp, fail, header, isEmail, jsonBody, originOf, queryOf, readRaw, sendJson, str } from './http.js';
import { mailConfigured, sendMail } from './mail.js';
import { logActivity } from './activity.js';
import { recordEvent } from './analytics.js';

/** Vercel rejects request bodies above ~4.5 MB, so files are capped a little below. */
export const MAX_CV_BYTES = 4 * 1024 * 1024;

export const APPLICATION_STATUSES = ['new', 'reviewing', 'shortlisted', 'interview', 'offer', 'hired', 'rejected'];

/** Allowed documents, recognised by their first bytes (the declared type is never trusted). */
const DOC_TYPES = {
  pdf: { mime: 'application/pdf', ext: 'pdf' },
  doc: { mime: 'application/msword', ext: 'doc' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: 'docx' },
};

/** @param {Buffer} buf @returns {keyof typeof DOC_TYPES | null} */
export function sniffDocument(buf) {
  if (buf.length < 8) return null;
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (buf.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))) return 'doc';
  // DOCX = ZIP container whose entries (names are stored uncompressed) include word/…
  if (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04 && buf.includes('word/', 0, 'latin1')) return 'docx';
  return null;
}

/* ------------------------------------------------------------------ file tokens */

/** @param {number} id */
async function signFile(id) {
  const mac = crypto.createHmac('sha256', await getSessionSecret()).update(`cv-file:${id}`).digest('base64url').slice(0, 32);
  return `${id}.${mac}`;
}

/** @param {unknown} token @returns {Promise<number | null>} */
async function verifyFileToken(token) {
  const t = str(token);
  const m = t.match(/^(\d{1,10})\.([\w-]{32})$/);
  if (!m) return null;
  const expected = (await signFile(Number(m[1]))).split('.')[1];
  if (!crypto.timingSafeEqual(Buffer.from(m[2]), Buffer.from(expected))) return null;
  return Number(m[1]);
}

/** Keep a short, safe display name for the uploaded file. @param {string} name @param {string} ext */
function cleanFileName(name, ext) {
  let base = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim();
  base = base.replace(/\.[a-z0-9]{1,5}$/i, '').slice(0, 120) || 'document';
  return `${base}.${ext}`;
}

/** Text limited to n characters (by code points). @param {unknown} v @param {number} n */
const clip = (v, n) => [...str(v).trim()].slice(0, n).join('');

/** http(s) links only. @param {unknown} v */
function cleanUrl(v) {
  let u = clip(v, 255);
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  try {
    const url = new URL(u);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString().slice(0, 255) : '';
  } catch {
    return '';
  }
}

/* ------------------------------------------------------------------ public routes */

/**
 * Public routes: /api/careers/...
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {string[]} seg
 * @param {string} method
 */
export async function careersPublicRoute(req, res, seg, method) {
  const action = seg[1] || '';
  if (action === 'upload' && method === 'POST') return uploadFile(req, res);
  if (action === 'apply' && method === 'POST') return apply(req, res);
  fail(404, 'not_found');
}

/**
 * Raw upload of one CV or cover-letter file. The client sends Content-Type: application/octet-stream
 * (Vercel then hands the body over as a Buffer) and X-File-Name (URI-encoded), X-Kind: cv | letter.
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 */
async function uploadFile(req, res) {
  const declared = Number(header(req, 'content-length') || 0);
  if (declared > MAX_CV_BYTES) fail(413, 'file_too_large', { max: MAX_CV_BYTES });
  /** @type {Buffer} */
  let data;
  let body;
  try {
    body = req.body; // Vercel: Buffer for application/octet-stream; undefined locally
  } catch {
    body = undefined;
  }
  if (Buffer.isBuffer(body)) data = body;
  else data = /** @type {Buffer} */ (await readRaw(req, MAX_CV_BYTES));
  if (data.length > MAX_CV_BYTES) fail(413, 'file_too_large', { max: MAX_CV_BYTES });
  if (!data.length) fail(400, 'upload_failed');
  const kind = sniffDocument(data);
  if (!kind) fail(415, 'file_type_not_allowed');
  const ip = clientIp(req);
  if (!(await rateLimit('cv_upload', ip, 12, 3600))) fail(429, 'too_many_requests');

  let name = 'document';
  try {
    name = decodeURIComponent(header(req, 'x-file-name')) || name;
  } catch {
    /* keep default */
  }
  const fileKind = header(req, 'x-kind') === 'letter' ? 'letter' : 'cv';
  const type = DOC_TYPES[kind];
  // Files never attached to an application are removed after a day.
  await query(`DELETE FROM application_files WHERE application_id IS NULL AND created_at < LOCALTIMESTAMP - INTERVAL '24 hours'`);
  const r = await one('INSERT INTO application_files (kind, name, mime, size, data, ip) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [
    fileKind,
    cleanFileName(name, type.ext),
    type.mime,
    data.length,
    data,
    ip,
  ]);
  return sendJson(res, 201, { token: await signFile(r.id), name: cleanFileName(name, type.ext), size: data.length, type: kind });
}

/**
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 */
async function apply(req, res) {
  const input = await jsonBody(req);
  if (input.website) return sendJson(res, 201, { ok: true }); // honeypot

  const name = clip(input.name, 190);
  const email = clip(input.email, 190).toLowerCase();
  const phone = clip(input.phone, 60);
  /** @type {Record<string, string>} */
  const errors = {};
  if (charLength(name) < 2) errors.name = 'invalid';
  if (!isEmail(email)) errors.email = 'invalid';
  if (phone.replace(/[^\d]/g, '').length < 6) errors.phone = 'invalid';
  if (charLength(str(input.cover_letter)) > 8000) errors.cover_letter = 'too_long';
  if (input.consent !== true) errors.consent = 'required';
  const cvId = await verifyFileToken(input.cv_token);
  if (!cvId) errors.cv = 'required';
  const letterId = input.letter_token ? await verifyFileToken(input.letter_token) : null;
  if (input.letter_token && !letterId) errors.letter = 'invalid';

  /** @type {any} */
  let job = null;
  const jobId = Number.parseInt(str(input.job_id), 10) || 0;
  if (jobId) {
    job = await one('SELECT id, slug, title_en, active, deadline FROM jobs WHERE id = $1', [jobId]);
    const today = new Date().toISOString().slice(0, 10);
    if (!job || !job.active || (job.deadline && String(job.deadline) < today)) errors.job = 'closed';
  }
  if (cvId && !(await one('SELECT id FROM application_files WHERE id = $1 AND application_id IS NULL', [cvId]))) errors.cv = 'expired';
  if (Object.keys(errors).length) fail(422, 'validation', { fields: errors });

  const ip = clientIp(req);
  if (!(await rateLimit('apply', ip, 5, 3600))) fail(429, 'too_many_requests');

  const lang = LANGS.includes(/** @type {any} */ (input.lang)) ? String(input.lang) : 'en';
  // Spontaneous applications may name the field the candidate is interested in (design, film, 3D…).
  const area = clip(input.area, 80);
  const jobTitle = job ? String(job.title_en || '') : `Spontaneous application${area ? ` — ${area}` : ''}`;
  const values = {
    job_id: job ? job.id : null,
    job_title: jobTitle.slice(0, 190),
    name,
    email,
    phone,
    city: clip(input.city, 120),
    linkedin: cleanUrl(input.linkedin),
    portfolio: cleanUrl(input.portfolio),
    experience: clip(input.experience, 60),
    availability: clip(input.availability, 120),
    salary_expectation: clip(input.salary_expectation, 120),
    cover_letter: clip(input.cover_letter, 8000),
    lang,
    ip,
    source: clip(input.source, 60),
  };
  const cols = Object.keys(values);
  const app = await one(
    `INSERT INTO applications (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
    Object.values(values),
  );
  const linked = await query(`UPDATE application_files SET application_id = $1, kind = 'cv' WHERE id = $2 AND application_id IS NULL`, [app.id, cvId]);
  if (!linked.rowCount) {
    await query('DELETE FROM applications WHERE id = $1', [app.id]);
    fail(422, 'validation', { fields: { cv: 'expired' } });
  }
  if (letterId) await query(`UPDATE application_files SET application_id = $1, kind = 'letter' WHERE id = $2 AND application_id IS NULL`, [app.id, letterId]);

  await logActivity(null, 'created', 'application', app.id, `${name} — ${jobTitle}`);
  waitUntil(recordEvent(req, 'apply', `/careers/${job ? job.slug : 'spontaneous'}`).catch(() => {}));
  pushToAdmins('careers', 'application', { name, text: jobTitle, url: `/admin/applications?id=${app.id}`, tag: `app-${app.id}` });
  if (mailConfigured()) waitUntil(notify(req, app.id, values, !!letterId).catch((e) => console.error('PSIPROD mail failed:', e?.message)));
  return sendJson(res, 201, { ok: true, id: app.id });
}

/**
 * E-mail to HR + acknowledgement to the candidate (texts editable in /admin/texts, group Careers).
 * @param {import('node:http').IncomingMessage} req @param {number} id @param {Record<string, any>} a @param {boolean} hasLetter
 */
async function notify(req, id, a, hasLetter) {
  const settings = await settingsAll();
  const to = str(settings.careers_email || settings.notify_email || settings.contact_email);
  if (isEmail(to)) {
    const lines = [
      `Position: ${a.job_title}`,
      `Name: ${a.name}`,
      `Email: ${a.email}`,
      `Phone: ${a.phone}`,
      a.city && `City: ${a.city}`,
      a.experience && `Experience: ${a.experience}`,
      a.availability && `Availability: ${a.availability}`,
      a.salary_expectation && `Salary expectation: ${a.salary_expectation}`,
      a.linkedin && `LinkedIn: ${a.linkedin}`,
      a.portfolio && `Portfolio: ${a.portfolio}`,
      `Files: CV${hasLetter ? ' + cover letter' : ''}\n`,
      a.cover_letter && `Cover letter:\n${a.cover_letter}\n`,
      `Open in the dashboard: ${originOf(req)}/admin/applications?id=${id}`,
    ].filter(Boolean);
    await sendMail({ to, subject: `New application — ${a.job_title} — ${a.name}`, text: lines.join('\n'), replyTo: a.email });
  }
  if (settings.careers_autoreply === false) return;
  const t = /** @type {Record<string, any>} */ ({});
  for (const r of await rows(`SELECT "key", en, fr, ar FROM texts WHERE "key" IN ('careers.mail.subject', 'careers.mail.body')`)) t[r.key] = r;
  const pick = (/** @type {string} */ k) => str(t[k]?.[a.lang] || t[k]?.en);
  const subject = pick('careers.mail.subject');
  const body = pick('careers.mail.body');
  if (!subject || !body) return;
  const fill = (/** @type {string} */ s) => s.replace(/\{name\}/g, a.name).replace(/\{position\}/g, a.job_title);
  await sendMail({ to: a.email, subject: fill(subject), text: fill(body), replyTo: isEmail(to) ? to : undefined });
}

/* ------------------------------------------------------------------ admin routes */

/** @param {any} r */
function normalizeApplication(r) {
  return {
    ...r,
    id: Number(r.id),
    job_id: r.job_id == null ? null : Number(r.job_id),
    rating: Number(r.rating) || 0,
    files: r.files || [],
  };
}

/** @param {number[]} ids */
async function filesFor(ids) {
  if (!ids.length) return {};
  /** @type {Record<number, any[]>} */
  const out = {};
  for (const f of await rows('SELECT id, application_id, kind, name, mime, size, created_at FROM application_files WHERE application_id = ANY($1) ORDER BY kind, id', [ids])) {
    (out[f.application_id] ||= []).push({ id: Number(f.id), kind: f.kind, name: f.name, mime: f.mime, size: Number(f.size), created_at: f.created_at });
  }
  return out;
}

/** WHERE clause from ?job_id=&status=&q= @param {Record<string, any>} q */
function filters(q) {
  /** @type {string[]} */
  const where = [];
  /** @type {unknown[]} */
  const params = [];
  const job = str(q.job_id);
  if (job === 'spontaneous') where.push('a.job_id IS NULL');
  else if (/^\d+$/.test(job)) {
    params.push(Number(job));
    where.push(`a.job_id = $${params.length}`);
  }
  const status = str(q.status);
  if (APPLICATION_STATUSES.includes(status)) {
    params.push(status);
    where.push(`a.status = $${params.length}`);
  }
  const needle = str(q.q).trim().toLowerCase();
  if (needle) {
    params.push(`%${needle.replace(/[%_\\]/g, (m) => `\\${m}`)}%`);
    where.push(`(LOWER(a.name) LIKE $${params.length} OR LOWER(a.email) LIKE $${params.length} OR LOWER(a.city) LIKE $${params.length} OR LOWER(a.job_title) LIKE $${params.length})`);
  }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

const LIST_SQL = `SELECT a.id, a.job_id, a.job_title, a.name, a.email, a.phone, a.city, a.linkedin, a.portfolio, a.experience, a.availability,
  a.salary_expectation, a.cover_letter, a.status, a.rating, a.notes, a.lang, a.source, a.created_at, a.updated_at,
  j.slug AS job_slug, j.title_en AS job_current_title, j.active AS job_active
  FROM applications a LEFT JOIN jobs j ON j.id = a.job_id`;

/**
 * Admin routes: /api/admin/applications/...
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ id: number, name: string, role?: string }} me
 * @param {string[]} seg
 * @param {string} method
 */
export async function applicationsAdminRoute(req, res, me, seg, method) {
  const sub = seg[2] || '';
  const q = queryOf(req);

  if (sub === '' && method === 'GET') {
    const f = filters(q);
    const list = (await rows(`${LIST_SQL} ${f.sql} ORDER BY a.created_at DESC, a.id DESC LIMIT 1000`, f.params)).map(normalizeApplication);
    const files = await filesFor(list.map((a) => a.id));
    for (const a of list) a.files = files[a.id] || [];
    /** @type {Record<string, number>} */
    const counts = Object.fromEntries(APPLICATION_STATUSES.map((s) => [s, 0]));
    for (const r of await rows('SELECT status, COUNT(*)::int AS n FROM applications GROUP BY status')) counts[r.status] = Number(r.n);
    const jobs = (
      await rows(`SELECT j.id, j.slug, j.title_en, j.active, j.city, j.deadline, COUNT(a.id)::int AS applications
        FROM jobs j LEFT JOIN applications a ON a.job_id = j.id GROUP BY j.id ORDER BY j.active DESC, j.sort ASC, j.id DESC`)
    ).map((j) => ({ ...j, id: Number(j.id), applications: Number(j.applications) }));
    const spontaneous = Number(await scalar('SELECT COUNT(*) FROM applications WHERE job_id IS NULL'));
    return sendJson(res, 200, { items: list, counts, total: Object.values(counts).reduce((s, n) => s + n, 0), jobs, spontaneous });
  }

  if (sub === 'summary' && method === 'GET') {
    /** @type {Record<string, number>} */
    const byStatus = Object.fromEntries(APPLICATION_STATUSES.map((s) => [s, 0]));
    for (const r of await rows('SELECT status, COUNT(*)::int AS n FROM applications GROUP BY status')) byStatus[r.status] = Number(r.n);
    const recent = (await rows('SELECT id, name, job_title, status, rating, created_at FROM applications ORDER BY created_at DESC, id DESC LIMIT 5')).map((r) => ({
      ...r,
      id: Number(r.id),
      rating: Number(r.rating) || 0,
    }));
    const last30 = Number(await scalar(`SELECT COUNT(*) FROM applications WHERE created_at > LOCALTIMESTAMP - INTERVAL '30 days'`));
    const openJobs = Number(await scalar('SELECT COUNT(*) FROM jobs WHERE active = true AND (deadline IS NULL OR deadline >= CURRENT_DATE)'));
    return sendJson(res, 200, {
      total: Object.values(byStatus).reduce((s, n) => s + n, 0),
      new: byStatus.new,
      last30,
      open_jobs: openJobs,
      by_status: byStatus,
      recent,
    });
  }

  if (sub === 'export' && method === 'GET') {
    const f = filters(q);
    const list = await rows(`${LIST_SQL} ${f.sql} ORDER BY a.created_at DESC, a.id DESC`, f.params);
    const head = ['ID', 'Date', 'Position', 'Name', 'Email', 'Phone', 'City', 'LinkedIn', 'Portfolio', 'Experience', 'Availability', 'Salary expectation', 'Status', 'Rating', 'Notes', 'Language', 'Source'];
    const cell = (/** @type {unknown} */ v) => {
      let s = v == null ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // no formula injection in Excel
      return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const body = [head, ...list.map((a) => [a.id, a.created_at, a.job_title, a.name, a.email, a.phone, a.city, a.linkedin, a.portfolio, a.experience, a.availability, a.salary_expectation, a.status, a.rating, a.notes, a.lang, a.source])]
      .map((r) => r.map(cell).join(','))
      .join('\r\n');
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="psiprod-applications-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(`\uFEFF${body}\r\n`);
    return;
  }

  if (sub === 'files' && method === 'GET') {
    const fileId = /^\d+$/.test(seg[3] || '') ? Number(seg[3]) : 0;
    const f = fileId ? await one('SELECT id, name, mime, size, data FROM application_files WHERE id = $1 AND application_id IS NOT NULL', [fileId]) : null;
    if (!f) fail(404, 'not_found');
    const inline = str(q.inline) === '1' && f.mime === 'application/pdf';
    const ascii = String(f.name).replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
    res.statusCode = 200;
    res.setHeader('Content-Type', f.mime || 'application/octet-stream');
    res.setHeader('Content-Length', String(f.data.length));
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(f.data);
    return;
  }

  // Recruitment e-mail settings, editable by HR (who cannot open the website settings).
  if (sub === 'settings') {
    if (method === 'PUT') {
      const input = await jsonBody(req);
      if ('careers_email' in input) {
        const email = str(input.careers_email).trim().toLowerCase();
        if (email && !isEmail(email)) fail(422, 'validation', { field: 'careers_email' });
        await settingSet('careers_email', email);
      }
      if ('careers_autoreply' in input) await settingSet('careers_autoreply', input.careers_autoreply !== false);
    } else if (method !== 'GET') fail(405, 'method_not_allowed');
    const s = await settingsAll();
    return sendJson(res, 200, {
      careers_email: str(s.careers_email),
      careers_autoreply: s.careers_autoreply !== false,
      fallback_email: str(s.notify_email || s.contact_email),
      mail_configured: mailConfigured(),
    });
  }

  const id = /^\d+$/.test(sub) ? Number(sub) : 0;
  if (!id) fail(404, 'not_found');
  const current = await one(`${LIST_SQL} WHERE a.id = $1`, [id]);
  if (!current) fail(404, 'not_found');

  if (method === 'GET') {
    const item = normalizeApplication(current);
    item.files = (await filesFor([id]))[id] || [];
    return sendJson(res, 200, { item });
  }

  if (method === 'PUT') {
    const input = await jsonBody(req);
    /** @type {Record<string, unknown>} */
    const values = {};
    if ('status' in input) {
      if (!APPLICATION_STATUSES.includes(str(input.status))) fail(422, 'validation', { field: 'status' });
      values.status = str(input.status);
    }
    if ('rating' in input) values.rating = Math.max(0, Math.min(5, Number.parseInt(str(input.rating), 10) || 0));
    if ('notes' in input) values.notes = clip(input.notes, 10000);
    const cols = Object.keys(values);
    if (cols.length) {
      await query(`UPDATE applications SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_at = LOCALTIMESTAMP(0) WHERE id = $${cols.length + 1}`, [
        ...Object.values(values),
        id,
      ]);
      if (values.status && values.status !== current.status) {
        await logActivity(me, 'status', 'application', id, `${current.name} — ${current.job_title} → ${values.status}`);
      }
    }
    const item = normalizeApplication(await one(`${LIST_SQL} WHERE a.id = $1`, [id]));
    item.files = (await filesFor([id]))[id] || [];
    return sendJson(res, 200, { item });
  }

  if (method === 'DELETE') {
    await query('DELETE FROM application_files WHERE application_id = $1', [id]);
    await query('DELETE FROM applications WHERE id = $1', [id]);
    await logActivity(me, 'deleted', 'application', id, `${current.name} — ${current.job_title}`);
    return sendJson(res, 200, { ok: true });
  }

  fail(405, 'method_not_allowed');
}
