// @ts-check
/**
 * Answers to the messages of the website's contact form, written in /admin and sent from contact@psiprod.com.
 *
 *   GET  /api/admin/messages/<id>/replies    { from, items }   the e-mails exchanged about this message, oldest first
 *   POST /api/admin/messages/<id>/replies    { text }          send an answer to the client
 *
 * They are ordinary e-mails of that mailbox (its Sent folder and its inbox), so an answer sent from the webmail is
 * listed here too, and nothing is stored twice.
 */
import { one, query, rows } from './db.js';
import { escapeHtml, fail, jsonBody, sendJson, str } from './http.js';
import { WEBSITE_MAILBOX } from './webmail.js';
import { addressList, clip, deliver, htmlToText } from './webmail-messages.js';

/** Words of the e-mails about a contact message, in the client's language. */
export const CONTACT_WORDS = {
  en: { subject: 'Website enquiry', name: 'Name', email: 'Email', phone: 'Phone', company: 'Company', service: 'Service', budget: 'Budget' },
  fr: { subject: 'Demande depuis le site', name: 'Nom', email: 'E-mail', phone: 'Téléphone', company: 'Société', service: 'Service', budget: 'Budget' },
  ar: { subject: 'طلب من الموقع', name: 'الاسم', email: 'البريد الإلكتروني', phone: 'الهاتف', company: 'الشركة', service: 'الخدمة', budget: 'الميزانية' },
};

/** Message-ID given to a contact message: its start says which one it is. */
export const websiteMessageId = (/** @type {number} */ id, /** @type {string} */ unique) => `<website-${id}-${unique}@psiprod.com>`;

/** @param {{ lang?: string | null, service?: string | null }} m */
export const websiteSubject = (m) => [wordsOf(m).subject, m.service].filter(Boolean).join(' - ');

/** @param {{ lang?: string | null }} m */
export const wordsOf = (m) => CONTACT_WORDS[/** @type {keyof typeof CONTACT_WORDS} */ (m.lang)] ?? CONTACT_WORDS.en;

const mailbox = () => one('SELECT id, email, display_name FROM mail_accounts WHERE email = $1 AND is_active = true', [WEBSITE_MAILBOX]);
/** "Re: RE : Hello" -> "hello" */
const topic = (/** @type {unknown} */ s) => str(s).replace(/^(\s*(re|fwd?|tr|رد)\s*:)+/i, '').trim().toLowerCase();

/** Ids of the contact messages that were answered. @returns {Promise<Set<number>>} */
export async function answeredMessages() {
  const list = await rows(
    `SELECT DISTINCT substring(in_reply_to from '^<website-(\\d+)-') AS id FROM mail_messages
     WHERE account_id = (SELECT id FROM mail_accounts WHERE email = $1) AND direction = 'outbound' AND folder NOT IN ('drafts', 'scheduled') AND in_reply_to LIKE '<website-%'`,
    [WEBSITE_MAILBOX],
  );
  return new Set(list.map((r) => Number(r.id)));
}

/** @param {number} accountId @param {Record<string, any>} m */
async function exchanged(accountId, m) {
  const sent = await rows(
    `SELECT id, subject, body_text, created_at FROM mail_messages
     WHERE account_id = $1 AND direction = 'outbound' AND folder NOT IN ('drafts', 'scheduled') AND in_reply_to LIKE $2 ORDER BY id LIMIT 100`,
    [accountId, `<website-${m.id}-%`],
  );
  if (!sent.length) return [];
  // The client's own answers are recognised by the address and the subject; other mails of the client stay in the mailbox.
  const topics = new Set(sent.map((s) => topic(s.subject)));
  const received = await rows(
    `SELECT id, subject, body_text, body_html, created_at FROM mail_messages
     WHERE account_id = $1 AND direction = 'inbound' AND lower(from_address) = lower($2) AND created_at >= $3 AND is_spam = false
       AND COALESCE(message_id, '') NOT LIKE '<website-%' ORDER BY id LIMIT 200`,
    [accountId, m.email, sent[0].created_at],
  );
  return [...sent.map((s) => ({ ...s, mine: true })), ...received.filter((r) => topics.has(topic(r.subject))).map((r) => ({ ...r, mine: false }))]
    .sort((a, b) => a.id - b.id)
    .map((x) => ({ id: x.id, mine: x.mine, created_at: x.created_at, text: ownWords(str(x.body_text) || htmlToText(str(x.body_html))) }));
}

/** The text without the message quoted below it. */
function ownWords(/** @type {string} */ text) {
  const lines = text.split(/\r?\n/);
  const quote = lines.findIndex((l) => /^\s*>/.test(l));
  if (quote < 0) return text.trim();
  // The lines just above the quote ("On ... wrote:") introduce it, up to the empty line before them.
  let end = quote;
  while (end > 0 && !lines[end - 1].trim()) end--;
  if (/:\s*$/.test(lines[end - 1] ?? '')) while (end > 0 && lines[end - 1].trim()) end--;
  return lines.slice(0, end).join('\n').trim() || text.trim();
}

/**
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @param {import('node:http').ServerResponse} res
 * @param {number} id @param {string} method
 */
export async function websiteRepliesRoute(req, res, id, method) {
  if (method !== 'GET' && method !== 'POST') fail(405, 'method_not_allowed');
  const m = await one('SELECT id, name, email, service, message, lang FROM messages WHERE id = $1', [id]);
  if (!m) fail(404, 'not_found');
  const account = await mailbox();
  if (method === 'GET') return sendJson(res, 200, { from: account?.email ?? null, items: account ? await exchanged(account.id, m) : [] });

  if (!account) fail(409, 'no_contact_mailbox');
  const text = clip(str((await jsonBody(req)).text).trim(), 10_000);
  if (!text) fail(422, 'validation', { fields: { text: 'required' } });
  const copy = await one(`SELECT id, message_id FROM mail_messages WHERE account_id = $1 AND direction = 'inbound' AND message_id LIKE $2 ORDER BY id LIMIT 1`, [account.id, `<website-${id}-%`]);
  const signature = str((await one('SELECT html_content FROM mail_signatures WHERE account_id = $1 AND is_default = true ORDER BY id LIMIT 1', [account.id]))?.html_content);
  const wrote = `${m.name}${m.lang === 'fr' ? ' ' : ''}:`;
  const block = (/** @type {string} */ s) => `<div dir="auto" style="white-space:pre-wrap">${escapeHtml(s)}</div>`;
  await deliver(account, {
    to: addressList(m.email),
    subject: `Re: ${websiteSubject(m)}`,
    text: [text, signature && htmlToText(signature), `${wrote}\n${m.message.replace(/^/gm, '> ')}`].filter(Boolean).join('\n\n'),
    html: `${block(text)}${signature ? `<br><div>${signature}</div>` : ''}<br>${block(wrote)}<blockquote style="margin:8px 0 0;padding-inline-start:12px;border-inline-start:3px solid #ddd;color:#666">${block(m.message)}</blockquote>`,
    inReplyTo: copy?.message_id || websiteMessageId(id, 'form'),
  });
  // Answered: no longer new, here and in the mailbox.
  await query('UPDATE messages SET is_read = true WHERE id = $1', [id]);
  if (copy) await query('UPDATE mail_messages SET is_read = true WHERE id = $1', [copy.id]);
  return sendJson(res, 201, { from: account.email, items: await exchanged(account.id, m) });
}
