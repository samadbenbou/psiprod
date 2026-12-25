// @ts-check
/**
 * Admin notifications: what arrived recently for the signed-in user's role.
 *
 *   GET /api/admin/notifications  → { now, items[], counts }
 *
 * The admin polls this every ~20 s while it is open, plays a sound and shows a toast for every
 * new item. Each item has a stable `key` that changes when something new happens (a new contact
 * message, a new visitor message in a live-chat conversation, a new job application, a new online booking), so the
 * browser can tell new from already-seen without any server-side "seen" state.
 *
 * `counts` is what is waiting to be dealt with, shown next to the sidebar items (NavItem.badge in nav.ts).
 *
 * Roles: contact messages and live chat need the inbox section, complaints the tickets section, applications the
 * careers section, online bookings the orders section, client forms and late invoices the commercial module,
 * CRM follow-ups the crm section, stock alerts the stock section.
 */
import { sendJson } from './http.js';
import { rows, one } from './db.js';
import { TODAY } from './promo.js';
import { can } from './roles.js';

const clip = (/** @type {unknown} */ s, n = 140) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

/** Tables a module creates: a missing one (e.g. careers disabled) must not break the bell. */
async function safe(/** @type {() => Promise<any>} */ fn, /** @type {any} */ fallback) {
  try {
    return await fn();
  } catch (e) {
    if (/** @type {any} */ (e)?.code === '42P01') return fallback; // undefined_table
    throw e;
  }
}

/**
 * @param {import('http').IncomingMessage} req
 * @param {import('http').ServerResponse} res
 * @param {{ id: number, role: string }} me
 */
export async function notificationsRoute(req, res, me) {
  const inbox = can(me.role, 'inbox');
  const careers = can(me.role, 'careers');
  /** @type {{ key: string, kind: string, id: number, title: string, text: string, at: string, unread: boolean, to: string, lang?: string, urgent?: boolean }[]} */
  const items = [];
  const counts = { messages: 0, chat: 0, applications: 0, orders: 0, tickets: 0, client_forms: 0, crm_tasks: 0, overdue: 0, stock: 0 };

  if (inbox) {
    const msgs = await rows(
      `SELECT id, name, email, service, message, is_read, created_at FROM messages
        WHERE created_at > LOCALTIMESTAMP(0) - INTERVAL '14 days' AND is_archived = false ORDER BY id DESC LIMIT 15`,
    );
    for (const m of msgs) {
      items.push({
        key: `msg:${m.id}`,
        kind: 'message',
        id: Number(m.id),
        title: clip(m.name || m.email, 80),
        text: clip(m.service ? `${m.service} — ${m.message}` : m.message),
        at: m.created_at,
        unread: !m.is_read,
        to: `/admin/messages?id=${m.id}`,
      });
    }
    counts.messages = Number((await one('SELECT COUNT(*) AS n FROM messages WHERE is_read = false AND is_archived = false'))?.n || 0);

    const convs = await safe(
      () =>
        rows(
          `SELECT c.id, c.name, c.email, c.lang, c.needs_reply, c.unread_admin, c.status, c.agent_id, c.transferred_at, m.id AS mid, m.body, m.created_at
             FROM chat_conversations c
             JOIN LATERAL (SELECT id, body, created_at FROM chat_messages
                            WHERE conversation_id = c.id AND sender = 'visitor' ORDER BY id DESC LIMIT 1) m ON true
            WHERE c.last_visitor_at > LOCALTIMESTAMP(0) - INTERVAL '7 days'
            ORDER BY m.id DESC LIMIT 15`,
        ),
      [],
    );
    for (const c of convs) {
      const urgent = !!c.needs_reply && c.status === 'open';
      items.push({
        // A chat handed over to me rings again.
        key: `chat:${c.id}:${c.mid}${c.transferred_at && Number(c.agent_id) === Number(me.id) ? ':transferred' : ''}`,
        kind: 'chat',
        id: Number(c.id),
        title: clip(c.name || c.email || '', 80),
        text: clip(c.body),
        at: c.created_at,
        unread: Number(c.unread_admin || 0) > 0 || urgent,
        urgent,
        lang: c.lang,
        to: `/admin/chat?c=${c.id}`,
      });
    }
    counts.chat = Number(
      (await safe(() => one(`SELECT COUNT(*) AS n FROM chat_conversations WHERE status = 'open' AND needs_reply`), { n: 0 }))?.n || 0,
    );
  }

  if (can(me.role, 'tickets')) {
    const tickets = await rows(
      `SELECT t.id, t.name, t.subject, t.lang, t.needs_reply, t.status, m.id AS mid, m.created_at FROM tickets t
         JOIN LATERAL (SELECT id, created_at FROM ticket_messages WHERE ticket_id = t.id AND sender = 'client' ORDER BY id DESC LIMIT 1) m ON true
        WHERE t.last_message_at > LOCALTIMESTAMP(0) - INTERVAL '14 days' ORDER BY m.id DESC LIMIT 10`,
    );
    for (const t of tickets) {
      items.push({
        key: `ticket:${t.id}:${t.mid}`,
        kind: 'ticket',
        id: Number(t.id),
        title: clip(t.name, 80),
        text: clip(t.subject),
        at: t.created_at,
        unread: !!t.needs_reply,
        urgent: !!t.needs_reply,
        lang: t.lang,
        to: `/admin/tickets?id=${t.id}`,
      });
    }
    counts.tickets = Number((await one('SELECT COUNT(*) AS n FROM tickets WHERE needs_reply'))?.n || 0);
  }

  if (careers) {
    const apps = await safe(
      () =>
        rows(
          `SELECT id, name, job_title, city, status, created_at FROM applications
            WHERE created_at > LOCALTIMESTAMP(0) - INTERVAL '14 days' ORDER BY id DESC LIMIT 10`,
        ),
      [],
    );
    for (const a of apps) {
      items.push({
        key: `app:${a.id}`,
        kind: 'application',
        id: Number(a.id),
        title: clip(a.name, 80),
        text: clip([a.job_title, a.city].filter(Boolean).join(' · ')),
        at: a.created_at,
        unread: a.status === 'new',
        to: `/admin/applications?id=${a.id}`,
      });
    }
    counts.applications = Number((await safe(() => one(`SELECT COUNT(*) AS n FROM applications WHERE status = 'new'`), { n: 0 }))?.n || 0);
  }

  if (can(me.role, 'orders')) {
    const orders = await rows(
      `SELECT id, name, service_title, status, created_at FROM service_orders WHERE created_at > LOCALTIMESTAMP(0) - INTERVAL '14 days' ORDER BY id DESC LIMIT 10`,
    );
    for (const o of orders) {
      items.push({
        key: `order:${o.id}`,
        kind: 'order',
        id: Number(o.id),
        title: clip(o.name, 80),
        text: clip(o.service_title),
        at: o.created_at,
        unread: o.status === 'new',
        to: `/admin/orders?id=${o.id}`,
      });
    }
    counts.orders = Number((await one(`SELECT COUNT(*) AS n FROM service_orders WHERE status = 'new'`))?.n || 0);
  }

  if (can(me.role, 'biz')) {
    const forms = await rows(`SELECT id, data, submitted_at FROM biz_client_forms WHERE status = 'submitted' ORDER BY id DESC LIMIT 10`);
    for (const f of forms) {
      const d = JSON.parse(f.data);
      items.push({ key: `client_form:${f.id}`, kind: 'client_form', id: Number(f.id), title: clip(d.name, 80), text: clip(d.city), at: f.submitted_at, unread: true, to: `/admin/sales/clients?form=${f.id}` });
    }
    counts.client_forms = Number((await one(`SELECT COUNT(*) AS n FROM biz_client_forms WHERE status = 'submitted'`))?.n || 0);
    // Same rule as decorate() in business.js: open invoices past their due date with something left to pay.
    counts.overdue = Number(
      (
        await one(
          `SELECT COUNT(*) AS n FROM biz_documents d
            WHERE d.type = 'invoice' AND d.status NOT IN ('draft','cancelled') AND d.due_date < $1::date
              AND d.total - COALESCE((SELECT SUM(p.amount) FROM biz_payments p WHERE p.document_id = d.id), 0)
                - COALESCE((SELECT SUM(cr.total) FROM biz_documents cr WHERE cr.type = 'credit' AND cr.invoice_id = d.id AND cr.status = 'validated'), 0) > 0.005`,
          [new Date().toISOString().slice(0, 10)],
        )
      )?.n || 0,
    );
  }

  if (can(me.role, 'crm')) {
    // Follow-ups of the CRM: they ring on their day, at their time or at 9:00 in Morocco.
    const mine = `a.type = 'task' AND a.done_at IS NULL AND (a.assignee_id = $1 OR a.assignee_id IS NULL)`;
    const at = `(a.due_on + COALESCE(NULLIF(a.due_time, ''), '09:00')::time)::timestamp`;
    const due = await rows(
      `SELECT a.id, a.title, a.deal_id, a.contact_id, COALESCE(NULLIF(k.name, ''), k.email, k.phone, d.title) AS who, ${at} AT TIME ZONE 'Africa/Casablanca' AT TIME ZONE 'UTC' AS at
         FROM crm_activities a LEFT JOIN crm_contacts k ON k.id = a.contact_id LEFT JOIN crm_deals d ON d.id = a.deal_id
        WHERE ${mine} AND ${at} <= now() AT TIME ZONE 'Africa/Casablanca' ORDER BY at DESC LIMIT 10`,
      [me.id],
    );
    for (const a of due) {
      items.push({ key: `crm:${a.id}:${a.at}`, kind: 'followup', id: Number(a.id), title: clip(a.title, 80), text: clip(a.who), at: a.at, unread: true, to: a.deal_id ? `/admin/crm/deals/${a.deal_id}` : `/admin/crm/contacts/${a.contact_id}` });
    }
    counts.crm_tasks = Number((await one(`SELECT COUNT(*) AS n FROM crm_activities a WHERE ${mine} AND a.due_on <= ${TODAY}`, [me.id]))?.n || 0);
  }

  if (can(me.role, 'stock')) {
    // Out of stock or at the minimum, like stock_state in business.js.
    counts.stock = Number(
      (
        await one(
          `SELECT COUNT(*) AS n FROM biz_items i
            WHERE i.track_stock AND i.stock_initial + COALESCE((SELECT SUM(m.qty) FROM biz_stock_moves m WHERE m.item_id = i.id), 0) <= GREATEST(i.stock_min, 0)`,
        )
      )?.n || 0,
    );
  }

  items.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const now = (await one(`SELECT to_char(LOCALTIMESTAMP(0), 'YYYY-MM-DD HH24:MI:SS') AS now`))?.now;
  return sendJson(res, 200, { now, items: items.slice(0, 30), counts }, { 'Cache-Control': 'no-store' });
}
