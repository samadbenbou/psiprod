// @ts-check
/**
 * Keeps the CRM in step with what already exists, so that nobody types a person twice:
 *   - client files, website leads and messages, online bookings and live chats with an address or a phone become contacts;
 *   - quote requests, online bookings and quotes become deals;
 *   - a quote or a booking whose status changes moves its deal (sent, accepted, refused...).
 * Runs when a CRM page is opened. crm_imports remembers what was read: a contact or a deal deleted by the team stays deleted.
 */
import { clip, emailKey, phoneKey, tx } from './promo.js';

/** @typedef {import('pg').PoolClient} Db */

/** Requests older than this are contacts, but no longer deals to win. Closed quotes go back further, for the reports. */
const OPEN_DAYS = 90;
const CLOSED_DAYS = 365;

/** People to read, oldest record first; a client file comes first, so that the other records join its contact. */
const SOURCES = /** @type {const} */ ([
  ['client', `SELECT id, COALESCE(NULLIF(contact_name, ''), name) AS name, CASE WHEN type = 'company' THEN name ELSE '' END AS company, email, phone, city, 'fr' AS lang, 'client' AS source, id AS client_id, created_at FROM biz_clients WHERE active`],
  ['message', `SELECT id, name, company, email, phone, '' AS city, lang, 'website' AS source, NULL::int AS client_id, created_at FROM messages WHERE NOT is_archived`],
  ['order', `SELECT id, name, company, email, phone, '' AS city, lang, 'booking' AS source, NULL::int AS client_id, created_at FROM service_orders`],
  ['chat', `SELECT id, name, '' AS company, email, phone, '' AS city, CASE WHEN lang IN ('en', 'ar') THEN lang WHEN lang = 'ary' THEN 'ar' ELSE 'fr' END AS lang, 'chat' AS source, NULL::int AS client_id, created_at FROM chat_conversations WHERE email <> '' OR phone <> ''`],
  ['lead', `SELECT id, name, '' AS company, email, phone, '' AS city, lang, source, NULL::int AS client_id, created_at FROM leads`],
]);

/** Origin of a lead, in the words of the CRM. @type {Record<string, string>} */
const LEAD_SOURCE = { popup: 'popup', footer: 'newsletter', website: 'newsletter', booking: 'booking', referral: 'referral' };

/**
 * The contact with this address, else with this phone when one of the two has no address (colleagues share a phone).
 * @param {Db} c @param {{ email?: string, phone?: string, client_id?: number | null }} p
 */
export async function findContact(c, p) {
  const email = p.email ? emailKey(p.email) : '';
  const phone = phoneKey(p.phone || '');
  return (
    await c.query(
      `SELECT * FROM crm_contacts WHERE ($1 <> '' AND email_key = $1) OR ($2 <> '' AND phone_key = $2 AND ($1 = '' OR email_key = '')) OR ($3::int IS NOT NULL AND client_id = $3)
        ORDER BY (email_key = $1 AND $1 <> '') DESC, id LIMIT 1`,
      [email, phone, p.client_id ?? null],
    )
  ).rows[0];
}

/** @param {Db} c */
async function importPeople(c) {
  for (const [source, sql] of SOURCES) {
    const list = (await c.query(`SELECT s.* FROM (${sql}) s WHERE NOT EXISTS (SELECT 1 FROM crm_imports i WHERE i.source = $1 AND i.ref_id = s.id) ORDER BY s.id LIMIT 3000`, [source])).rows;
    for (const p of list) {
      let contact = await findContact(c, p);
      if (contact) {
        await c.query(
          `UPDATE crm_contacts SET name = CASE WHEN name = '' THEN $2 ELSE name END, company = CASE WHEN company = '' THEN $3 ELSE company END,
                  phone = CASE WHEN phone = '' THEN $4 ELSE phone END, phone_key = CASE WHEN phone_key = '' THEN $5 ELSE phone_key END,
                  email = CASE WHEN email = '' THEN $6 ELSE email END, email_key = CASE WHEN email_key = '' THEN $7 ELSE email_key END,
                  client_id = COALESCE(client_id, $8), status = CASE WHEN $8::int IS NOT NULL THEN 'client' ELSE status END, last_at = GREATEST(last_at, $9::timestamp) WHERE id = $1`,
          [contact.id, clip(p.name, 190), clip(p.company, 190), p.phone, phoneKey(p.phone), p.email.toLowerCase(), p.email ? emailKey(p.email) : '', p.client_id, p.created_at],
        );
      } else {
        contact = (
          await c.query(
            `INSERT INTO crm_contacts (name, company, email, email_key, phone, phone_key, city, lang, source, status, client_id, last_at, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12) RETURNING id`,
            [clip(p.name, 190), clip(p.company, 190), p.email.toLowerCase(), p.email ? emailKey(p.email) : '', p.phone, phoneKey(p.phone), p.city, p.lang, source === 'lead' ? LEAD_SOURCE[p.source] || 'other' : p.source, p.client_id ? 'client' : 'lead', p.client_id, p.created_at],
          )
        ).rows[0];
      }
      await c.query('INSERT INTO crm_imports (source, ref_id, contact_id) VALUES ($1, $2, $3)', [source, p.id, contact.id]);
    }
  }
}

/** @param {Db} c @param {string} source @param {number} ref @param {number | null} contact */
const seen = (c, source, ref, contact) => c.query('INSERT INTO crm_imports (source, ref_id, contact_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [source, ref, contact]);

/** @typedef {{ first: number, won: number, lost: number, byKey: Record<string, any> }} Stages */

/** @param {Db} c @returns {Promise<Stages>} */
async function stagesOf(c) {
  const list = (await c.query('SELECT * FROM crm_stages ORDER BY sort, id')).rows;
  const id = (/** @type {string} */ kind) => list.find((s) => s.kind === kind)?.id;
  return { first: id('open'), won: id('won'), lost: id('lost'), byKey: Object.fromEntries(list.filter((s) => s.key).map((s) => [s.key, s])) };
}

/** @param {Db} c @param {Stages} st */
async function importDeals(c, st) {
  // Quote requests of the contact form (a service or a budget was chosen).
  const requests = await c.query(
    `SELECT m.id, m.service, m.budget, COALESCE(NULLIF(m.company, ''), k.company) AS company, m.name, m.created_at, i.contact_id FROM messages m
      JOIN crm_imports i ON i.source = 'message' AND i.ref_id = m.id LEFT JOIN crm_contacts k ON k.id = i.contact_id
      WHERE (m.service <> '' OR m.budget <> '') AND NOT m.is_archived AND m.created_at > LOCALTIMESTAMP - make_interval(days => $1)
        AND NOT EXISTS (SELECT 1 FROM crm_imports q WHERE q.source = 'request' AND q.ref_id = m.id) ORDER BY m.id`,
    [OPEN_DAYS],
  );
  for (const m of requests.rows) {
    if (m.contact_id) {
      await c.query(`INSERT INTO crm_deals (title, contact_id, stage_id, source, service, description, stage_at, created_at) VALUES ($1,$2,$3,'website',$4,$5,$6,$6)`, [
        clip([m.service, m.company || m.name].filter(Boolean).join(' · '), 190), m.contact_id, st.first, m.service, m.budget ? `Budget : ${m.budget}` : '', m.created_at,
      ]);
    }
    await seen(c, 'request', m.id, m.contact_id);
  }

  // Services booked online. A booking without a price yet is a deal of 0.
  const orders = await c.query(
    `SELECT o.*, i.contact_id FROM service_orders o JOIN crm_imports i ON i.source = 'order' AND i.ref_id = o.id
      WHERE o.status IN ('new', 'confirmed') AND NOT EXISTS (SELECT 1 FROM crm_imports q WHERE q.source = 'booking' AND q.ref_id = o.id) ORDER BY o.id`,
  );
  for (const o of orders.rows) {
    if (o.contact_id) {
      await c.query(
        `INSERT INTO crm_deals (title, contact_id, stage_id, amount, source, service, expected_on, order_id, order_status, stage_at, created_at) VALUES ($1,$2,$3,$4,'booking',$5,$6,$7,$8,$9,$9) ON CONFLICT DO NOTHING`,
        [clip([o.service_title, o.company || o.name].filter(Boolean).join(' · '), 190), o.contact_id, st.first, o.total || 0, o.service_title, o.preferred_date, o.id, o.status, o.created_at],
      );
    }
    await seen(c, 'booking', o.id, o.contact_id);
  }
  // The quote of a booking belongs to the same deal.
  await c.query(`UPDATE crm_deals d SET quote_id = o.quote_id FROM service_orders o WHERE o.id = d.order_id AND d.quote_id IS NULL AND o.quote_id IS NOT NULL
                   AND EXISTS (SELECT 1 FROM biz_documents q WHERE q.id = o.quote_id) AND NOT EXISTS (SELECT 1 FROM crm_deals x WHERE x.quote_id = o.quote_id)`);

  // Quotes made outside the CRM: they join the only open deal of the client that has none, else they are a new deal.
  const quotes = await c.query(
    `SELECT q.id, q.number, q.subject, q.client_id, q.status, q.date, k.name AS client, COALESCE((SELECT id FROM crm_contacts WHERE client_id = q.client_id ORDER BY id LIMIT 1), (SELECT contact_id FROM crm_imports WHERE source = 'client' AND ref_id = q.client_id)) AS contact_id
       FROM biz_documents q LEFT JOIN biz_clients k ON k.id = q.client_id
      WHERE q.type = 'quote' AND q.date > CURRENT_DATE - CASE WHEN q.status IN ('draft', 'sent') THEN $1::int ELSE $2::int END
        AND NOT EXISTS (SELECT 1 FROM crm_deals d WHERE d.quote_id = q.id) AND NOT EXISTS (SELECT 1 FROM crm_imports i WHERE i.source = 'quote' AND i.ref_id = q.id) ORDER BY q.id`,
    [OPEN_DAYS, CLOSED_DAYS],
  );
  for (const q of quotes.rows) {
    const waiting = q.contact_id
      ? (await c.query(`SELECT d.id FROM crm_deals d JOIN crm_stages s ON s.id = d.stage_id WHERE d.contact_id = $1 AND s.kind = 'open' AND d.quote_id IS NULL AND d.created_at::date <= $2::date`, [q.contact_id, q.date])).rows
      : [];
    if (waiting.length === 1) await c.query(`UPDATE crm_deals SET quote_id = $2, quote_status = '', client_id = $3 WHERE id = $1`, [waiting[0].id, q.id, q.client_id]);
    else {
      await c.query(`INSERT INTO crm_deals (title, contact_id, client_id, stage_id, source, quote_id, stage_at, created_at) VALUES ($1,$2,$3,$4,'quote',$5,$6::date,$6::date)`, [
        clip(q.subject ? [q.subject, q.client].filter(Boolean).join(' · ') : `${q.number} · ${q.client || ''}`, 190), q.contact_id, q.client_id, st.first, q.id, q.date,
      ]);
    }
    await seen(c, 'quote', q.id, q.contact_id);
  }
}

/**
 * Moves a deal and writes it in its history. A deal that leaves "won" or "lost" is open again.
 * @param {Db} c @param {{ id: number, contact_id: number | null, stage_id: number }} deal @param {any} stage @param {{ id?: number | null, name: string }} by @param {{ why?: string, at?: string | null, lost?: string }} [o]
 */
export async function moveDeal(c, deal, stage, by, o = {}) {
  await c.query(
    `UPDATE crm_deals SET stage_id = $2, stage_at = COALESCE($3::timestamp, LOCALTIMESTAMP(0)), closed_at = CASE WHEN $4 THEN NULL ELSE COALESCE($3::timestamp, LOCALTIMESTAMP(0)) END, lost_reason = $5, updated_at = LOCALTIMESTAMP(0) WHERE id = $1`,
    [deal.id, stage.id, o.at ?? null, stage.kind === 'open', stage.kind === 'lost' ? clip(o.lost, 190) : ''],
  );
  await c.query(`INSERT INTO crm_activities (type, contact_id, deal_id, title, body, user_id, user_name, created_at) VALUES ('stage',$1,$2,$3,$4,$5,$6,COALESCE($7::timestamp, LOCALTIMESTAMP(0)))`, [
    deal.contact_id, deal.id, stage.name, o.why || '', by.id ?? null, by.name, o.at ?? null,
  ]);
}

/** @param {Db} c @param {Stages} st */
async function followDocuments(c, st) {
  // A quote deleted in Ventes: the deal keeps its last amount, which can be typed again.
  await c.query(`UPDATE crm_deals d SET quote_id = NULL, quote_status = '' WHERE quote_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM biz_documents q WHERE q.id = d.quote_id)`);
  await c.query(`UPDATE crm_deals d SET amount = q.total, currency = q.currency, fx_rate = q.fx_rate, client_id = COALESCE(q.client_id, d.client_id) FROM biz_documents q
                  WHERE q.id = d.quote_id AND (d.amount, d.currency, d.fx_rate, d.client_id) IS DISTINCT FROM (q.total, q.currency, q.fx_rate, COALESCE(q.client_id, d.client_id))`);
  await c.query(`UPDATE crm_deals d SET amount = o.total FROM service_orders o WHERE o.id = d.order_id AND d.quote_id IS NULL AND o.total IS NOT NULL AND d.amount <> o.total`);

  const all = Object.fromEntries((await c.query('SELECT * FROM crm_stages')).rows.map((s) => [s.id, s]));
  /** @param {any} d @param {any} to @param {string} why @param {string} [lost] */
  const move = async (d, to, why, lost) => {
    const now = all[d.stage_id];
    if (!to || now.id === to.id || (now.kind === to.kind && to.kind !== 'open')) return;
    // Sending a quote only moves a deal forward, and never opens a closed one.
    if (to.kind === 'open' && (now.kind !== 'open' || now.sort >= to.sort)) return;
    // The first time a quote is read, its own date is used: the reports then show the right month.
    await moveDeal(c, d, to, { name: 'CRM' }, { why, lost, at: d.first ? d.on_date : null });
  };
  const quotes = await c.query(
    `SELECT d.id, d.contact_id, d.stage_id, q.status, q.number, (d.quote_status = '' AND d.source = 'quote') AS first, q.date::timestamp AS on_date FROM crm_deals d JOIN biz_documents q ON q.id = d.quote_id WHERE d.quote_status <> q.status`,
  );
  for (const d of quotes.rows) {
    if (d.status === 'accepted' || d.status === 'invoiced') await move(d, all[st.won], d.number);
    else if (d.status === 'refused') await move(d, all[st.lost], d.number, 'Devis refusé');
    else if (d.status === 'sent') await move(d, st.byKey.quote, d.number);
    await c.query('UPDATE crm_deals SET quote_status = $2 WHERE id = $1', [d.id, d.status]);
  }
  const orders = await c.query(`SELECT d.id, d.contact_id, d.stage_id, o.status, o.id AS number FROM crm_deals d JOIN service_orders o ON o.id = d.order_id WHERE d.order_status <> o.status`);
  for (const d of orders.rows) {
    if (d.status === 'completed') await move(d, all[st.won], `#${d.number}`);
    else if (d.status === 'cancelled') await move(d, all[st.lost], `#${d.number}`, 'Réservation annulée');
    await c.query('UPDATE crm_deals SET order_status = $2 WHERE id = $1', [d.id, d.status]);
  }
}

/** Reads what is new. Two pages opened together do not wait for each other: the second one skips it. A failure never closes the CRM. */
export const syncCrm = () => sync().catch((e) => console.error('PSIPROD CRM sync failed:', e));

async function sync() {
  await tx(async (c) => {
    if (!(await c.query(`SELECT pg_try_advisory_xact_lock(hashtext('crm:sync')) AS ok`)).rows[0].ok) return;
    const st = await stagesOf(c);
    await importPeople(c);
    await importDeals(c, st);
    await followDocuments(c, st);
  });
}
