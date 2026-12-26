// @ts-check
/**
 * PSIPROD REST API (Vercel function). vercel.json rewrites /api/* here with ?__route=...
 *
 * Public:  GET  /api/site           all website content (3 languages), articles without their text
 *          GET  /api/site/posts[/<slug>]  texts of the articles
 *          GET  /api/socials        links to PSIPROD's social networks
 *          POST /api/contact        contact form
 *          POST /api/track          first-party analytics beacon
 *          POST /api/newsletter     newsletter sign-up
 *          /api/popup, /api/orders, /api/referral, /api/unsubscribe   offers and online bookings (_lib/promo*.js)
 *          /api/careers/...         job applications (CV upload + form)
 *          GET  /api/doc/<token>    shared commercial document (read-only link)
 *          /api/calendar/...        calendar app, booking pages, .ics feeds (_lib/calendar.js)
 *          /api/meet/...            video meetings, their tickets and reports (_lib/meet.js)
 *          /api/team-chat           chat between colleagues, admin users and mailboxes (_lib/team-chat.js)
 *          /api/push                notifications of this device, for the sessions open on it (_lib/push.js)
 *          POST /api/social/due     publishes the social posts that are due (_lib/social.js)
 *          GET  /sitemap.xml
 *          POST /api/auth|mail/continue and /logout, POST /api/auth/pair   one sign-in for the admin and Mail (_lib/one-login.js)
 * Auth:    POST /api/auth/login, GET /api/auth/me, two-step codes, passkeys,
 *          forgot / reset password (_lib/security.js)
 * Admin:   /api/admin/...           (session cookie + X-Requested-With: psiprod)
 */
import crypto from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { currentUser, requireAuth } from './_lib/auth.js';
import { query, rateLimit, rows, scalar, settingSet, settingsAll } from './_lib/db.js';
import { HttpError, LANGS, charLength, clientIp, escapeHtml, fail, header, isEmail, jsonBody, originOf, queryOf, sendJson, str } from './_lib/http.js';
import { answeredMessages, websiteMessageId, websiteRepliesRoute, websiteSubject, wordsOf } from './_lib/website-replies.js';
import { mailConfigured, sendMail } from './_lib/mail.js';
import { blobToken, localUpload, mediaDelete, mediaList, registerUpload, s3FileRoute, s3ProxyUpload, s3Slot, storageDiagnostics, uploadMode } from './_lib/media.js';
import { RESOURCES, createRow, deleteRow, getRow, listRows, normalizeRow, publicPostBodies, publicSitePayload, reorderRows, updateRow } from './_lib/resources.js';
import { FEATURES, can, requireSection } from './_lib/roles.js';
import { recentActivity } from './_lib/activity.js';
import { accountingRoute } from './_lib/accounting.js';
import { bizRoute, publicDocRoute } from './_lib/business.js';
import { crmRoute } from './_lib/crm.js';
import { applicationsAdminRoute, careersPublicRoute } from './_lib/careers.js';
import { analyticsAdminRoute, recordEvent, trackRoute } from './_lib/analytics.js';
import { marketingAdminRoute, newsletterRoute } from './_lib/marketing.js';
import { ticketsAdminRoute, ticketsPublicRoute } from './_lib/tickets.js';
import { chatAdminRoute, chatPublicRoute } from './_lib/chat.js';
import { notificationsRoute } from './_lib/notifications.js';
import { aiCheckRoute, aiRoute } from './_lib/ai.js';
import { accountRoute, authRoute, usersRoute } from './_lib/security.js';
import { videosAdminRoute } from './_lib/videos.js';
import { qrAdminRoute } from './_lib/qr.js';
import { assistantRoute } from './_lib/assistant.js';
import { staffFilesRoute } from './_lib/staff-files.js';
import { calendarAdminRoute, calendarRoute } from './_lib/calendar.js';
import { cookiesAdminRoute, couponsAdminRoute, popupAdminRoute, referralPublicRoute, referralsAdminRoute } from './_lib/promo-admin.js';
import { leadsAdminRoute, popupRoute, unsubscribeRoute } from './_lib/promo-leads.js';
import { ordersAdminRoute, ordersPublicRoute } from './_lib/promo-orders.js';
import { INDEXED, announceChanges, sitemapPages } from './_lib/sitemap.js';
import { currentAccount, mailAccountsRoute, mailRoute, receiveWebsiteMessage } from './_lib/webmail.js';
import { socialAdminRoute, socialPublicRoute, socialTick } from './_lib/social.js';
import { oneLoginRoute } from './_lib/one-login.js';
import { myPhotoRoute } from './_lib/my-photo.js';
import { pushRoute, pushToAdmins } from './_lib/push.js';
import { teamChatRoute } from './_lib/team-chat.js';
import { meetRoute } from './_lib/meet.js';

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
  // /api/site/posts and /api/site/posts/<slug>: the texts of the articles. Under /api/site, which robots.txt allows.
  const bodies = path === 'site/posts' || (seg.length === 3 && path.startsWith('site/posts/'));
  if ((path === 'site' || bodies) && method === 'GET') {
    const json = JSON.stringify(bodies ? await publicPostBodies(seg[2] ?? null) : await publicSitePayload());
    const etag = `"${crypto.createHash('md5').update(json).digest('hex')}"`;
    res.setHeader('ETag', etag);
    // Kept at Vercel's edge like the pages (api/render.js), so visitors do not wait for the database.
    // A device that has just changed something in the admin asks for ?fresh=..., which is another address.
    res.setHeader('Cache-Control', queryOf(req).fresh ? 'no-store' : 'public, max-age=0, s-maxage=60, stale-while-revalidate=600');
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

  // The site's social networks alone, for the settings of the app (the whole site is much heavier).
  if (path === 'socials' && method === 'GET') {
    const { socials } = await settingsAll();
    const links = { socials: Object.fromEntries(Object.entries(socials && typeof socials === 'object' ? socials : {}).filter(([, url]) => /^https?:\/\//i.test(String(url)))) };
    return sendJson(res, 200, links, { 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=600' });
  }

  // Lets the installed iPhone app use the passkeys of psiprod.com (Apple reads /.well-known/apple-app-site-association).
  if (path === 'apple-app' && method === 'GET') {
    const team = (process.env.APPLE_TEAM_ID || '').trim();
    if (!team) fail(404, 'not_found');
    return sendJson(res, 200, { webcredentials: { apps: [`${team}.com.psiprod.app`] } });
  }
  if (path === 'sitemap' && method === 'GET') return sitemap(req, res);
  if (path === 'track') return trackRoute(req, res, method);
  if (path === 'newsletter') return newsletterRoute(req, res, method);
  if (path === 'popup') return popupRoute(req, res, method);
  if (seg[0] === 'orders') return ordersPublicRoute(req, res, seg, method);
  if (seg[0] === 'referral') return referralPublicRoute(req, res, seg, method);
  if (seg[0] === 'unsubscribe') return unsubscribeRoute(req, res, seg, method);
  if (seg[0] === 'careers') return careersPublicRoute(req, res, seg, method);
  if (seg[0] === 'doc') return publicDocRoute(req, res, seg, method);
  if (seg[0] === 'chat') return chatPublicRoute(req, res, seg, method);
  if (seg[0] === 'tickets') return ticketsPublicRoute(req, res, seg, method);
  if ((seg[0] === 'auth' || seg[0] === 'mail') && (await oneLoginRoute(req, res, seg, method))) return;
  if ((seg[0] === 'auth' || seg[0] === 'mail') && seg[1] === 'photo' && !seg[2]) return myPhotoRoute(req, res, seg[0], method);
  if (seg[0] === 'mail') return mailRoute(req, res, seg, method);
  if (seg[0] === 'push') return pushRoute(req, res, seg, method, async () => ({ account: await currentAccount(req, res), user: await currentUser(req, res) }));
  if (seg[0] === 'social') return socialPublicRoute(req, res, seg, method);
  if (seg[0] === 'meet') return meetRoute(req, res, seg, method);
  if (seg[0] === 'team-chat') return teamChatRoute(req, res, seg, method);
  if (seg[0] === 'calendar') return calendarRoute(req, res, seg, method);
  // Uploaded files on S3-compatible storage: /api/media/f/<key> (pictures, or a signed redirect).
  if (seg[0] === 'media' && seg[1] === 'f') return s3FileRoute(req, res, seg.slice(2).join('/'));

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
    const saved = await query(
      'INSERT INTO messages (name, email, phone, company, service, budget, message, lang, ip) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',
      [name, email, row.phone, row.company, row.service, row.budget, message, lang, ip],
    );
    const id = saved.rows[0].id;
    pushToAdmins('inbox', row.service || row.budget ? 'quote' : 'message', { name, text: [[row.service, row.budget].filter(Boolean).join(' · '), message].filter(Boolean).join('\n'), url: `/admin/messages?id=${id}`, tag: `msg-${id}` });
    // In the inbox of contact@psiprod.com too. The words are in the client's language: they are quoted in the answer.
    const messageId = websiteMessageId(id, crypto.randomUUID());
    const words = wordsOf({ lang });
    const details = [[words.name, name], [words.email, email], [words.phone, row.phone], [words.company, row.company], [words.service, row.service], [words.budget, row.budget]];
    try {
      await receiveWebsiteMessage({
        from: email, fromName: name, messageId, subject: websiteSubject({ lang, service: row.service }),
        text: `${message}\n\n--\n${details.filter(([, v]) => v).map((d) => d.join(': ')).join('\n')}\n`,
      });
    } catch (e) {
      console.error('PSIPROD contact message not put in the mailbox:', /** @type {Error} */ (e)?.message); // it is in the admin
    }
    if (mailConfigured()) {
      const settings = await settingsAll();
      const to = str(settings.notify_email || settings.contact_email);
      if (isEmail(to)) {
        const text = `Name: ${name}\nEmail: ${email}\nPhone: ${row.phone}\nCompany: ${row.company}\nService: ${row.service}\nBudget: ${row.budget}\nLanguage: ${lang}\n\n${message}\n`;
        waitUntil(sendMail({ to, subject: `New website enquiry - ${name}`, text, replyTo: email, messageId }).catch((e) => console.error('PSIPROD mail failed:', e?.message)));
      }
    }
    waitUntil(recordEvent(req, 'contact', '/contact').catch(() => {}));
    return sendJson(res, 201, { ok: true });
  }

  // ------------------------------------------------------------ auth
  if (seg[0] === 'auth') {
    const action = seg[1] || '';
    if (action === 'me' && method === 'GET') {
      const user = await currentUser(req, res);
      return user ? sendJson(res, 200, { user, features: FEATURES }) : fail(401, 'unauthorized');
    }
    // login (+ two-step code), passkeys, forgot / reset password: see _lib/security.js
    return authRoute(req, res, seg, method);
  }

  // ------------------------------------------------------------ admin
  if (seg[0] === 'admin') {
    const me = await requireAuth(req, res);
    requireSection(me, seg, method);
    const res2 = seg[1] || '';
    const id = seg[2] && /^\d+$/.test(seg[2]) ? Number(seg[2]) : null;

    // Modules with their own routers (they read the request body themselves).
    if (res2 === 'biz') return bizRoute(req, res, me, seg, method);
    if (res2 === 'crm') return crmRoute(req, res, me, seg, method);
    if (res2 === 'accounting') return accountingRoute(req, res, me, seg, method);
    if (res2 === 'applications') return applicationsAdminRoute(req, res, me, seg, method);
    if (res2 === 'analytics') return analyticsAdminRoute(req, res, me, seg, method);
    if (res2 === 'subscribers' || res2 === 'marketing') return marketingAdminRoute(req, res, me, seg, method);
    if (res2 === 'cookies') return cookiesAdminRoute(req, res, method);
    if (res2 === 'popup') return popupAdminRoute(req, res, method);
    if (res2 === 'leads') return leadsAdminRoute(req, res, me, seg, method);
    if (res2 === 'coupons') return couponsAdminRoute(req, res, me, seg, method);
    if (res2 === 'referrals') return referralsAdminRoute(req, res, me, seg, method);
    if (res2 === 'orders') return ordersAdminRoute(req, res, me, seg, method);
    if (res2 === 'chat') return chatAdminRoute(req, res, me, seg, method);
    if (res2 === 'messages' && id && seg[3] === 'replies') return websiteRepliesRoute(req, res, id, method);
    if (res2 === 'tickets') return ticketsAdminRoute(req, res, me, seg, method);
    if (res2 === 'account') return accountRoute(req, res, me, seg, method);
    if (res2 === 'users') return usersRoute(req, res, me, seg, method);
    if (res2 === 'notifications' && method === 'GET') {
      socialTick(); // the open admin asks every 20 seconds
      return notificationsRoute(req, res, me);
    }
    if (res2 === 'ai' && seg[2] === 'check' && !seg[3]) return aiCheckRoute(req, res, me, method);
    if (res2 === 'ai' && !seg[2]) return aiRoute(req, res, me, method);
    if (res2 === 'production_videos' && (seg[2] === 'import' || seg[2] === 'oembed')) return videosAdminRoute(req, res, me, seg, method);
    if (res2 === 'qr') return qrAdminRoute(req, res, me, seg, method);
    if (res2 === 'assistant') return assistantRoute(req, res, me, seg, method);
    if (res2 === 'social') return socialAdminRoute(req, res, me, seg, method);
    if (res2 === 'staff-files') return staffFilesRoute(req, res, me, seg, method);
    if (res2 === 'calendar') return calendarAdminRoute(req, res, me, seg, method);
    if (res2 === 'mail-accounts') return mailAccountsRoute(req, res, me, seg, method);
    const input = method === 'GET' || method === 'DELETE' || (res2 === 'media' && (seg[2] === 'local' || seg[2] === 's3-proxy')) ? {} : await jsonBody(req);

    switch (res2) {
      case 'stats': {
        const count = async (/** @type {string} */ sql) => Number(await scalar(sql));
        return sendJson(res, 200, {
          projects: await count('SELECT COUNT(*) FROM projects'),
          services: await count('SELECT COUNT(*) FROM services'),
          clients: await count('SELECT COUNT(*) FROM clients'),
          messages: await count('SELECT COUNT(*) FROM messages'),
          // Contact messages are personal data: only roles with the inbox see them.
          unread: can(me.role, 'inbox') ? await count('SELECT COUNT(*) FROM messages WHERE is_read = false AND is_archived = false') : 0,
          media: await count('SELECT COUNT(*) FROM media'),
          recent: can(me.role, 'inbox') ? (await rows('SELECT * FROM messages WHERE is_archived = false ORDER BY created_at DESC, id DESC LIMIT 5')).map((r) => normalizeRow('messages', r)) : [],
        });
      }

      case 'activity': {
        // Audit trail, limited to what the user's role can see.
        /** @type {Record<string, string>} */
        const sectionOfEntity = {
          invoice: 'biz', quote: 'biz', credit: 'biz', delivery: 'biz', purchase: 'biz', payment: 'biz', expense: 'biz',
          client: 'biz', supplier: 'biz', item: 'stock', stock: 'stock', biz_settings: 'bizsettings', email: 'biz', staff: 'staff', job: 'careers', application: 'careers', user: 'users',
          contract: 'biz', hr_document: 'staff', hr_settings: 'staff', qr: 'marketing', staff_file: 'staff', meeting: 'biz', accounting: 'accounting', contact: 'crm', deal: 'crm',
          order: 'orders', coupon: 'marketing', lead: 'marketing', referral: 'marketing', ticket: 'tickets', social: 'social',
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
        if (method === 'GET' && seg[2] === 'diagnostics') {
          if (!can(me.role, 'users')) fail(403, 'forbidden');
          return sendJson(res, 200, await storageDiagnostics(req));
        }
        if (method === 'GET') return sendJson(res, 200, { items: await mediaList(), upload: { mode: uploadMode() } });
        if (method === 'POST' && seg[2] === 'blob') return sendJson(res, 200, await blobToken(req, input));
        if (method === 'POST' && seg[2] === 'local') return sendJson(res, 201, { item: await localUpload(req) });
        if (method === 'POST' && seg[2] === 's3') return sendJson(res, 200, await s3Slot(req, input));
        if (method === 'POST' && seg[2] === 's3-proxy') return sendJson(res, 200, await s3ProxyUpload(req, str(queryOf(req).key)));
        if (method === 'POST' && !seg[2]) return sendJson(res, 201, { item: await registerUpload(input) });
        if (method === 'DELETE' && id) {
          await mediaDelete(id);
          return sendJson(res, 200, { ok: true });
        }
        break;

      case 'messages':
        if (method === 'GET' && !seg[2]) {
          const answered = await answeredMessages();
          return sendJson(res, 200, { items: (await listRows('messages')).map((m) => ({ ...m, is_answered: answered.has(m.id) })) });
        }
      // falls through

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
          const item = await createRow(res2, input);
          if (INDEXED.has(res2)) announceChanges();
          return sendJson(res, 201, { item });
        }
        if ((method === 'PUT' || method === 'PATCH') && id !== null) {
          const item = await updateRow(res2, id, input);
          if (INDEXED.has(res2)) announceChanges();
          return sendJson(res, 200, { item });
        }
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
  const pages = await sitemapPages();
  announceChanges(); // content added by an update of the website
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n';
  for (const { path: p, lastmod } of pages) {
    for (const l of LANGS) {
      xml += `  <url><loc>${escapeHtml(`${origin}/${l}${p}`)}</loc>${lastmod && `<lastmod>${lastmod}</lastmod>`}`;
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
