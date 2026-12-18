// @ts-check
/**
 * PSIPROD REST API (Vercel function). vercel.json rewrites /api/* here with ?__route=...
 *
 * Public:  GET  /api/site           all website content (3 languages)
 *          POST /api/contact        contact form
 *          POST /api/track          first-party analytics beacon
 *          POST /api/newsletter     newsletter sign-up
 *          /api/careers/...         job applications (CV upload + form)
 *          GET  /api/doc/<token>    shared commercial document (read-only link)
 *          GET  /sitemap.xml
 * Auth:    POST /api/auth/login | /api/auth/logout, GET /api/auth/me
 * Admin:   /api/admin/...           (session cookie + X-Requested-With: psiprod)
 */
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { waitUntil } from '@vercel/functions';
import { currentUser, endSession, requireAuth, startSession } from './_lib/auth.js';
import { one, query, rateLimit, rateLimitClear, rows, scalar, settingSet, settingsAll } from './_lib/db.js';
import { HttpError, LANGS, charLength, clientIp, escapeHtml, fail, header, isEmail, jsonBody, originOf, queryOf, sendJson, str } from './_lib/http.js';
import { mailConfigured, sendMail } from './_lib/mail.js';
import { blobToken, localUpload, mediaDelete, mediaList, registerUpload, uploadMode } from './_lib/media.js';
import { RESOURCES, createRow, deleteRow, getRow, listRows, normalizeRow, publicSitePayload, reorderRows, updateRow } from './_lib/resources.js';
import { FEATURES, can, isRole, requireSection } from './_lib/roles.js';
import { logActivity, recentActivity } from './_lib/activity.js';
import { bizRoute, publicDocRoute } from './_lib/business.js';
import { applicationsAdminRoute, careersPublicRoute } from './_lib/careers.js';
import { analyticsAdminRoute, recordEvent, trackRoute } from './_lib/analytics.js';
import { marketingAdminRoute, newsletterRoute } from './_lib/marketing.js';
import { chatAdminRoute, chatPublicRoute } from './_lib/chat.js';

const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/** Route path without the /api/ prefix, e.g. "admin/projects/3". */
function routeOf(req) {
  const q = queryOf(req);
  let route = str(q.__route);
  if (!route) {
    const p = new URL(req.url || '/', 'http://x').pathname;
    route = p.replace(/^\/api\/(main\/?)?/, '');
  }
  return route.replace(/^\/+|\/+$/g, '');
}

/**
 * @param {import('node:http').IncomingMessage & { body?: unknown, query?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 */
export default async function handler(req, res) {
  try {
    await route(req, res);
  } catch (e) {
    if (e instanceof HttpError) {
      sendJson(res, e.status, { error: e.code, ...e.extra });
    } else {
      console.error('PSIPROD API error:', e);
      sendJson(res, 500, { error: 'server_error' });
    }
  }
}

/**
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 */
async function route(req, res) {
  const method = req.method || 'GET';
  const path = routeOf(req);
  const seg = path === '' ? [] : path.split('/');

  // ------------------------------------------------------------ public
  if (path === 'site' && method === 'GET') {
    const json = JSON.stringify(await publicSitePayload());
    const etag = `"${crypto.createHash('md5').update(json).digest('hex')}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'no-cache');
    if (header(req, 'if-none-match').trim() === etag) {
      res.statusCode = 304;
      res.end();
      return;
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(json);
    return;
  }

  if (path === 'sitemap' && method === 'GET') return sitemap(req, res);
  if (path === 'track') return trackRoute(req, res, method);
  if (path === 'newsletter') return newsletterRoute(req, res, method);
  if (seg[0] === 'careers') return careersPublicRoute(req, res, seg, method);
  if (seg[0] === 'doc') return publicDocRoute(req, res, seg, method);
  if (seg[0] === 'chat') return chatPublicRoute(req, res, seg, method);

  if (path === 'contact' && method === 'POST') {
    const input = await jsonBody(req);
    if (input.website) return sendJson(res, 200, { ok: true }); // honeypot
    const name = str(input.name).trim();
    const email = str(input.email).trim();
    const message = str(input.message).trim();
    /** @type {Record<string, string>} */
    const errors = {};
    if (charLength(name) < 2 || charLength(name) > 190) errors.name = 'invalid';
    if (!isEmail(email)) errors.email = 'invalid';
    if (charLength(message) < 10 || charLength(message) > 5000) errors.message = 'invalid';
    if (Object.keys(errors).length) fail(422, 'validation', { fields: errors });
    const ip = clientIp(req);
    if (!(await rateLimit('contact', ip, 5, 3600))) fail(429, 'too_many_requests');
    const clean = (/** @type {string} */ k, /** @type {number} */ len) => [...str(input[k]).trim()].slice(0, len).join('');
    const lang = LANGS.includes(/** @type {any} */ (input.lang)) ? String(input.lang) : 'en';
    const row = { phone: clean('phone', 60), company: clean('company', 190), service: clean('service', 190), budget: clean('budget', 60) };
    await query(
      'INSERT INTO messages (name, email, phone, company, service, budget, message, lang, ip) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [name, email, row.phone, row.company, row.service, row.budget, message, lang, ip],
    );
    if (mailConfigured()) {
      const settings = await settingsAll();
      const to = str(settings.notify_email || settings.contact_email);
      if (isEmail(to)) {
        const text = `Name: ${name}\nEmail: ${email}\nPhone: ${row.phone}\nCompany: ${row.company}\nService: ${row.service}\nBudget: ${row.budget}\nLanguage: ${lang}\n\n${message}\n`;
        waitUntil(sendMail({ to, subject: `New website enquiry - ${name}`, text, replyTo: email }).catch((e) => console.error('PSIPROD mail failed:', e?.message)));
      }
    }
    waitUntil(recordEvent(req, 'contact', '/contact').catch(() => {}));
    return sendJson(res, 201, { ok: true });
  }

  // ------------------------------------------------------------ auth
  if (seg[0] === 'auth') {
    const action = seg[1] || '';
    if (action === 'login' && method === 'POST') {
      const input = await jsonBody(req);
      const email = str(input.email).trim().toLowerCase();
      const password = str(input.password);
      const ip = clientIp(req);
      if (Number(await scalar('SELECT COUNT(*) FROM users')) === 0) fail(503, 'setup_required');
      if (!(await rateLimit('login', ip, 8, 900))) fail(429, 'too_many_attempts');
      const user = await one('SELECT * FROM users WHERE email = $1', [email]);
      if (!user || !(await bcrypt.compare(password, user.password_hash))) {
        await sleep(300);
        fail(401, 'invalid_credentials');
      }
      await rateLimitClear('login', ip);
      await query('UPDATE users SET last_login_at = LOCALTIMESTAMP(0) WHERE id = $1', [user.id]);
      await startSession(req, res, user);
      return sendJson(res, 200, { user: { id: user.id, name: user.name, email: user.email, role: user.role }, features: FEATURES });
    }
    if (action === 'logout' && method === 'POST') {
      endSession(req, res);
      return sendJson(res, 200, { ok: true });
    }
    if (action === 'me' && method === 'GET') {
      const user = await currentUser(req, res);
      return user ? sendJson(res, 200, { user, features: FEATURES }) : fail(401, 'unauthorized');
    }
    fail(404, 'not_found');
  }

  // ------------------------------------------------------------ admin
  if (seg[0] === 'admin') {
    const me = await requireAuth(req, res);
    requireSection(me, seg, method);
    const res2 = seg[1] || '';
    const id = seg[2] && /^\d+$/.test(seg[2]) ? Number(seg[2]) : null;

    // Modules with their own routers (they read the request body themselves).
    if (res2 === 'biz') return bizRoute(req, res, me, seg, method);
    if (res2 === 'applications') return applicationsAdminRoute(req, res, me, seg, method);
    if (res2 === 'analytics') return analyticsAdminRoute(req, res, me, seg, method);
    if (res2 === 'subscribers' || res2 === 'marketing') return marketingAdminRoute(req, res, me, seg, method);
    if (res2 === 'chat') return chatAdminRoute(req, res, me, seg, method);
    const input = method === 'GET' || method === 'DELETE' || (res2 === 'media' && seg[2] === 'local') ? {} : await jsonBody(req);

    switch (res2) {
      case 'stats': {
        const count = async (/** @type {string} */ sql) => Number(await scalar(sql));
        return sendJson(res, 200, {
          projects: await count('SELECT COUNT(*) FROM projects'),
          services: await count('SELECT COUNT(*) FROM services'),
          clients: await count('SELECT COUNT(*) FROM clients'),
          messages: await count('SELECT COUNT(*) FROM messages'),
          // Contact messages are personal data: only roles with the inbox see them.
          unread: can(me.role, 'inbox') ? await count('SELECT COUNT(*) FROM messages WHERE is_read = false') : 0,
          media: await count('SELECT COUNT(*) FROM media'),
          recent: can(me.role, 'inbox') ? (await rows('SELECT * FROM messages ORDER BY created_at DESC, id DESC LIMIT 5')).map((r) => normalizeRow('messages', r)) : [],
        });
      }

      case 'activity': {
        // Audit trail, limited to what the user's role can see.
        /** @type {Record<string, string>} */
        const sectionOfEntity = {
          invoice: 'biz', quote: 'biz', credit: 'biz', delivery: 'biz', purchase: 'biz', payment: 'biz', expense: 'biz',
          client: 'biz', supplier: 'biz', item: 'biz', stock: 'biz', staff: 'staff', job: 'careers', application: 'careers',
        };
        const list = (await recentActivity(60)).filter((a) => can(me.role, sectionOfEntity[a.entity] || 'content')).slice(0, 25);
        return sendJson(res, 200, { items: list });
      }

      case 'texts':
        if (method === 'GET') return sendJson(res, 200, { items: await rows(`SELECT * FROM texts ORDER BY sort ASC, "key" ASC`) });
        if (method === 'PUT') {
          let n = 0;
          for (const item of Array.isArray(input.items) ? input.items : []) {
            if (!item || typeof item !== 'object' || item.key === undefined) continue;
            await query(`UPDATE texts SET en = $1, fr = $2, ar = $3 WHERE "key" = $4`, [str(item.en), str(item.fr), str(item.ar), str(item.key)]);
            n++;
          }
          return sendJson(res, 200, { ok: true, updated: n });
        }
        break;

      case 'settings':
        if (method === 'GET') return sendJson(res, 200, { settings: await settingsAll() });
        if (method === 'PUT') {
          const s = input.settings && typeof input.settings === 'object' ? input.settings : {};
          for (const [k, v] of Object.entries(s)) if (/^[a-z0-9_.]{1,100}$/.test(k)) await settingSet(k, v);
          return sendJson(res, 200, { settings: await settingsAll() });
        }
        break;

      case 'media':
        if (method === 'GET') return sendJson(res, 200, { items: await mediaList(), upload: { mode: uploadMode() } });
        if (method === 'POST' && seg[2] === 'blob') return sendJson(res, 200, await blobToken(req, input));
        if (method === 'POST' && seg[2] === 'local') return sendJson(res, 201, { item: await localUpload(req) });
        if (method === 'POST' && !seg[2]) return sendJson(res, 201, { item: await registerUpload(input) });
        if (method === 'DELETE' && id) {
          await mediaDelete(id);
          return sendJson(res, 200, { ok: true });
        }
        break;

      case 'account':
        if (method === 'PUT') {
          const user = await one('SELECT * FROM users WHERE id = $1', [me.id]);
          if (!(await bcrypt.compare(str(input.current_password), user.password_hash))) fail(403, 'invalid_current_password');
          const name = str(input.name ?? user.name).trim();
          const email = str(input.email ?? user.email).trim().toLowerCase();
          if (!name || !isEmail(email)) fail(422, 'validation');
          if (Number(await scalar('SELECT COUNT(*) FROM users WHERE email = $1 AND id <> $2', [email, me.id])) > 0) fail(409, 'email_taken');
          const next = str(input.new_password);
          if (next !== '' && next.length < 8) fail(422, 'password_too_short');
          await query('UPDATE users SET name = $1, email = $2 WHERE id = $3', [name, email, me.id]);
          if (next !== '') {
            const hash = await bcrypt.hash(next, 12);
            await query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, me.id]);
            await startSession(req, res, { id: me.id, password_hash: hash }); // other sessions are signed out
          }
          const fresh = await one('SELECT id, name, email, role, last_login_at FROM users WHERE id = $1', [me.id]);
          return sendJson(res, 200, { user: fresh });
        }
        break;

      case 'users':
        if (method === 'GET') return sendJson(res, 200, { items: await rows('SELECT id, name, email, role, last_login_at, created_at FROM users ORDER BY id') });
        if (method === 'POST') {
          const name = str(input.name).trim();
          const email = str(input.email).trim().toLowerCase();
          const pw = str(input.password);
          const role = isRole(input.role) ? str(input.role) : 'admin';
          if (!name || !isEmail(email)) fail(422, 'validation');
          if (pw.length < 8) fail(422, 'password_too_short');
          if (Number(await scalar('SELECT COUNT(*) FROM users WHERE email = $1', [email])) > 0) fail(409, 'email_taken');
          await query('INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4)', [name, email, await bcrypt.hash(pw, 12), role]);
          return sendJson(res, 201, { ok: true });
        }
        if ((method === 'PUT' || method === 'PATCH') && id) {
          // Change a user's role. The last administrator cannot lose the admin role.
          if (!isRole(input.role)) fail(422, 'validation', { field: 'role' });
          const target = await one('SELECT id, role FROM users WHERE id = $1', [id]);
          if (!target) fail(404, 'not_found');
          if (target.role === 'admin' && input.role !== 'admin' && Number(await scalar(`SELECT COUNT(*) FROM users WHERE role = 'admin'`)) <= 1) fail(400, 'last_admin');
          await query('UPDATE users SET role = $1 WHERE id = $2', [str(input.role), id]);
          await logActivity(me, 'role', 'user', id, `${str(input.role)}`);
          return sendJson(res, 200, { item: await one('SELECT id, name, email, role, last_login_at, created_at FROM users WHERE id = $1', [id]) });
        }
        if (method === 'DELETE' && id) {
          if (id === Number(me.id)) fail(400, 'cannot_delete_self');
          await query('DELETE FROM users WHERE id = $1', [id]);
          return sendJson(res, 200, { ok: true });
        }
        break;

      default: {
        const def = RESOURCES[res2];
        if (!def) fail(404, 'not_found');
        if (seg[2] === 'reorder' && method === 'POST') {
          await reorderRows(res2, Array.isArray(input.ids) ? input.ids : []);
          return sendJson(res, 200, { items: await listRows(res2) });
        }
        if (method === 'GET' && id === null) return sendJson(res, 200, { items: await listRows(res2) });
        if (method === 'GET' && id !== null) {
          const row = await getRow(res2, id);
          return row ? sendJson(res, 200, { item: row }) : fail(404, 'not_found');
        }
        if (method === 'POST' && id === null) {
          if (def.no_create) fail(405, 'method_not_allowed');
          return sendJson(res, 201, { item: await createRow(res2, input) });
        }
        if ((method === 'PUT' || method === 'PATCH') && id !== null) return sendJson(res, 200, { item: await updateRow(res2, id, input) });
        if (method === 'DELETE' && id !== null) {
          await deleteRow(res2, id);
          return sendJson(res, 200, { ok: true });
        }
      }
    }
    fail(405, 'method_not_allowed');
  }

  fail(404, 'not_found');
}

/** Dynamic XML sitemap with hreflang alternates. */
async function sitemap(req, res) {
  const origin = originOf(req);
  const paths = ['', '/about', '/team', '/services', '/works', '/productions', '/artists', '/blog', '/careers', '/clients', '/contact'];
  try {
    const add = async (/** @type {string} */ sql, /** @type {string} */ prefix) => {
      for (const r of await rows(sql)) paths.push(prefix + encodeURIComponent(r.slug));
    };
    await add('SELECT slug FROM services WHERE active = true ORDER BY sort', '/services/');
    await add('SELECT slug FROM projects WHERE active = true ORDER BY sort', '/works/');
    await add('SELECT slug FROM productions WHERE active = true ORDER BY sort', '/productions/');
    await add('SELECT slug FROM posts WHERE active = true ORDER BY published_at DESC NULLS LAST', '/blog/');
    await add('SELECT slug FROM jobs WHERE active = true AND (deadline IS NULL OR deadline >= CURRENT_DATE) ORDER BY sort', '/careers/');
    await add('SELECT slug FROM pages WHERE active = true ORDER BY sort', '/');
  } catch {
    /* no database yet: static pages only */
  }
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n';
  for (const p of paths) {
    for (const l of LANGS) {
      xml += `  <url><loc>${escapeHtml(`${origin}/${l}${p}`)}</loc>`;
      for (const alt of LANGS) xml += `<xhtml:link rel="alternate" hreflang="${alt}" href="${escapeHtml(`${origin}/${alt}${p}`)}"/>`;
      xml += '</url>\n';
    }
  }
  xml += '</urlset>';
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400');
  res.end(xml);
}
