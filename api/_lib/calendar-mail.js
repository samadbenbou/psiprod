// @ts-check
/**
 * Calendar e-mails (invitations, changes, cancellations, bookings, reminders) in French, English and Arabic.
 * Sent through Resend from the organiser's mailbox, or through SMTP when only that is configured.
 */
import { escapeHtml, isEmail } from './http.js';
import { mailConfigured, sendMail } from './mail.js';
import { DEFAULT_TZ, wallMs } from './calendar-time.js';

/** @typedef {'en' | 'fr' | 'ar'} Lang */
export const mailLang = (/** @type {unknown} */ l) => /** @type {Lang} */ (l === 'en' || l === 'ar' ? l : 'fr');
const LOCALES = { en: 'en-GB', fr: 'fr-FR', ar: 'ar-MA' };

const T = {
  en: {
    invite: 'Invitation: {title}', update: 'Updated: {title}', cancel: 'Cancelled: {title}', booked: 'Confirmed: {title}', moved: 'New time: {title}', host: 'New booking: {title}', hostCancel: 'Booking cancelled: {title}', hostMoved: 'Booking moved: {title}', reminder: 'Reminder: {title}',
    inviteText: '{host} invites you to this event.', updateText: '{host} changed this event.', cancelText: 'This event has been cancelled.', bookedText: 'Your meeting with {host} is confirmed.', movedText: 'Your meeting with {host} has a new time.',
    hostText: '{guest} booked a meeting with you.', hostCancelText: '{guest} cancelled this meeting.', hostMovedText: '{guest} chose a new time.', reminderText: 'This event is coming up.',
    when: 'When', where: 'Where', video: 'Video call', guest: 'Guest', phone: 'Phone', company: 'Company', notes: 'Notes', join: 'Join the call', yes: 'Yes', maybe: 'Maybe', no: 'No', going: 'Will you attend?', manage: 'Change or cancel', allDay: 'All day', repeats: 'Repeating event',
  },
  fr: {
    invite: 'Invitation : {title}', update: 'Modifié : {title}', cancel: 'Annulé : {title}', booked: 'Confirmé : {title}', moved: 'Nouvel horaire : {title}', host: 'Nouvelle réservation : {title}', hostCancel: 'Réservation annulée : {title}', hostMoved: 'Réservation déplacée : {title}', reminder: 'Rappel : {title}',
    inviteText: '{host} vous invite à cet événement.', updateText: '{host} a modifié cet événement.', cancelText: 'Cet événement a été annulé.', bookedText: 'Votre rendez-vous avec {host} est confirmé.', movedText: 'Votre rendez-vous avec {host} a un nouvel horaire.',
    hostText: '{guest} a réservé un rendez-vous avec vous.', hostCancelText: '{guest} a annulé ce rendez-vous.', hostMovedText: '{guest} a choisi un nouvel horaire.', reminderText: 'Cet événement approche.',
    when: 'Date', where: 'Lieu', video: 'Appel vidéo', guest: 'Invité', phone: 'Téléphone', company: 'Société', notes: 'Notes', join: 'Rejoindre l’appel', yes: 'Oui', maybe: 'Peut-être', no: 'Non', going: 'Serez-vous présent ?', manage: 'Modifier ou annuler', allDay: 'Toute la journée', repeats: 'Événement récurrent',
  },
  ar: {
    invite: 'دعوة: {title}', update: 'تم التعديل: {title}', cancel: 'تم الإلغاء: {title}', booked: 'تم التأكيد: {title}', moved: 'موعد جديد: {title}', host: 'حجز جديد: {title}', hostCancel: 'تم إلغاء الحجز: {title}', hostMoved: 'تم تغيير موعد الحجز: {title}', reminder: 'تذكير: {title}',
    inviteText: 'يدعوك {host} إلى هذا الحدث.', updateText: 'قام {host} بتعديل هذا الحدث.', cancelText: 'تم إلغاء هذا الحدث.', bookedText: 'تم تأكيد موعدك مع {host}.', movedText: 'تم تغيير وقت موعدك مع {host}.',
    hostText: 'حجز {guest} موعداً معك.', hostCancelText: 'ألغى {guest} هذا الموعد.', hostMovedText: 'اختار {guest} وقتاً جديداً.', reminderText: 'هذا الحدث يقترب.',
    when: 'التاريخ', where: 'المكان', video: 'مكالمة فيديو', guest: 'الضيف', phone: 'الهاتف', company: 'الشركة', notes: 'ملاحظات', join: 'الانضمام إلى المكالمة', yes: 'نعم', maybe: 'ربما', no: 'لا', going: 'هل ستحضر؟', manage: 'تغيير أو إلغاء', allDay: 'طوال اليوم', repeats: 'حدث متكرر',
  },
};
const fill = (/** @type {string} */ s, /** @type {Record<string, string>} */ v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');

/**
 * "Thursday 24 December 2026, 15:00 – 16:00 (Africa/Casablanca)".
 * @param {{ start: number, end: number, all_day: boolean, start_wall?: string }} e @param {string} wallStart local start @param {string} wallEnd local end @param {string} tz @param {Lang} lang
 */
export function whenText(e, wallStart, wallEnd, tz, lang) {
  const day = (/** @type {number} */ ms) => new Intl.DateTimeFormat(LOCALES[lang], { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(ms);
  const s = wallMs(wallStart);
  const n = wallMs(wallEnd);
  if (e.all_day) {
    const last = n - 86_400_000;
    return last > s ? `${day(s)} – ${day(last)}` : `${day(s)} (${T[lang].allDay})`;
  }
  const time = (/** @type {string} */ w) => w.slice(11, 16);
  const zone = `(${tz === DEFAULT_TZ ? 'Casablanca' : tz.replace(/_/g, ' ')})`;
  return wallStart.slice(0, 10) === wallEnd.slice(0, 10) ? `${day(s)}, ${time(wallStart)} – ${time(wallEnd)} ${zone}` : `${day(s)}, ${time(wallStart)} – ${day(n)}, ${time(wallEnd)} ${zone}`;
}

/**
 * @typedef {'invite' | 'update' | 'cancel' | 'booked' | 'moved' | 'host' | 'hostCancel' | 'hostMoved' | 'reminder'} MailKind
 * @param {{ kind: MailKind, lang: Lang, title: string, host: string, when: string, repeats?: boolean, location?: string, video?: string, description?: string,
 *   guest?: { name: string, email: string, phone?: string, company?: string, notes?: string }, rsvp?: string, manage?: string }} m
 */
export function renderMail(m) {
  const t = T[m.lang];
  const vars = { title: m.title, host: m.host, guest: m.guest?.name || '' };
  const subject = fill(t[m.kind], vars).replace(/[\r\n]+/g, ' ').slice(0, 240);
  const intro = fill(t[/** @type {'inviteText'} */ (`${m.kind}Text`)], vars);
  /** @type {Array<[string, string]>} */
  const facts = [[t.when, m.when + (m.repeats ? ` · ${t.repeats}` : '')]];
  if (m.location) facts.push([t.where, m.location]);
  if (m.video) facts.push([t.video, m.video]);
  if (m.guest) {
    facts.push([t.guest, `${m.guest.name} <${m.guest.email}>`]);
    if (m.guest.phone) facts.push([t.phone, m.guest.phone]);
    if (m.guest.company) facts.push([t.company, m.guest.company]);
    if (m.guest.notes) facts.push([t.notes, m.guest.notes]);
  }
  const live = m.kind !== 'cancel' && m.kind !== 'hostCancel';
  /** @type {string[]} */
  const text = [intro, '', m.title, ...facts.map(([k, v]) => `${k}: ${v}`)];
  if (m.description) text.push('', m.description);
  if (live && m.rsvp) text.push('', `${t.going} ${m.rsvp}`);
  if (live && m.manage) text.push('', `${t.manage}: ${m.manage}`);

  const rtl = m.lang === 'ar';
  const button = (/** @type {string} */ href, /** @type {string} */ label, solid = false) =>
    `<a href="${escapeHtml(href)}" style="display:inline-block;margin:0 6px 6px 0;padding:10px 18px;border-radius:8px;font-weight:600;text-decoration:none;${solid ? 'background:#ed2123;color:#ffffff' : 'background:#f1f1f4;color:#17181b'}">${escapeHtml(label)}</a>`;
  const actions = [];
  if (live && m.video && /^https:\/\//.test(m.video)) actions.push(button(m.video, t.join, true));
  if (live && m.manage) actions.push(button(m.manage, t.manage));
  const answers = live && m.rsvp ? `<p style="margin:20px 0 8px;font-weight:600">${escapeHtml(t.going)}</p>${button(`${m.rsvp}?r=accepted`, t.yes, true)}${button(`${m.rsvp}?r=tentative`, t.maybe)}${button(`${m.rsvp}?r=declined`, t.no)}` : '';
  const html = `<!doctype html><html lang="${m.lang}" dir="${rtl ? 'rtl' : 'ltr'}"><body style="margin:0;background:#f4f4f5;padding:24px 12px;font-family:'IBM Plex Sans',Segoe UI,Helvetica,Arial,sans-serif;color:#17181b">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;padding:28px">
<p style="margin:0 0 18px;font-weight:700;letter-spacing:.02em">PSIPROD <span style="font-weight:400;color:#74747c">| ${rtl ? 'التقويم' : m.lang === 'fr' ? 'Agenda' : 'Calendar'}</span></p>
<p style="margin:0 0 6px;color:#55555d">${escapeHtml(intro)}</p>
<h1 style="margin:0 0 18px;font-size:21px;line-height:1.3">${escapeHtml(m.title)}</h1>
<table role="presentation" style="border-collapse:collapse;font-size:14px;line-height:1.5">${facts.map(([k, v]) => `<tr><td style="padding:3px 14px 3px 0;color:#74747c;vertical-align:top">${escapeHtml(k)}</td><td style="padding:3px 0;white-space:pre-line">${escapeHtml(v)}</td></tr>`).join('')}</table>
${m.description ? `<p style="margin:18px 0 0;font-size:14px;line-height:1.6;white-space:pre-line">${escapeHtml(m.description)}</p>` : ''}
${actions.length ? `<div style="margin-top:22px">${actions.join('')}</div>` : ''}${answers}
</div></body></html>`;
  return { subject, text: text.join('\n'), html };
}

export const calendarMailReady = () => !!(process.env.RESEND_API_KEY || '').trim() || mailConfigured();

/**
 * Sends one e-mail. Never throws: a calendar change is kept even when its e-mail cannot be sent.
 * @param {{ from: { email: string, name: string }, to: string, subject: string, text: string, html: string, ics?: string, cancel?: boolean }} m
 * @returns {Promise<boolean>}
 */
export async function deliver(m) {
  if (!isEmail(m.to)) return false;
  const name = m.from.name.replace(/["<>\\\r\n,;]/g, '').trim().slice(0, 100);
  const key = (process.env.RESEND_API_KEY || '').trim();
  try {
    if (key) {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: name ? `${name} <${m.from.email}>` : m.from.email,
          to: [m.to],
          subject: m.subject,
          text: m.text,
          html: m.html,
          ...(m.ics ? { attachments: [{ filename: 'event.ics', content: Buffer.from(m.ics).toString('base64'), content_type: `text/calendar; charset=utf-8; method=${m.cancel ? 'CANCEL' : 'PUBLISH'}` }] } : {}),
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!r.ok) console.error('PSIPROD calendar mail failed:', r.status, (await r.text().catch(() => '')).slice(0, 300));
      return r.ok;
    }
    if (!mailConfigured()) return false;
    await sendMail({ to: m.to, subject: m.subject, text: m.text, html: m.html, replyTo: m.from.email, attachments: m.ics ? [{ filename: 'event.ics', content: Buffer.from(m.ics), contentType: 'text/calendar; charset=utf-8' }] : undefined });
    return true;
  } catch (e) {
    console.error('PSIPROD calendar mail failed:', /** @type {Error} */ (e)?.message);
    return false;
  }
}
