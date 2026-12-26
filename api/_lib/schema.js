// @ts-check
/**
 * Tables added after the first release (commercial module, careers, marketing & analytics, SEO fields).
 *
 * Every statement is idempotent (CREATE ... IF NOT EXISTS / ADD COLUMN IF NOT EXISTS). db.js runs the
 * whole list again whenever its fingerprint changes, so adding a statement here is enough to migrate
 * existing databases on the next deployment. Never edit or remove a statement that already shipped:
 * add a new ALTER statement instead.
 */
import crypto from 'node:crypto';
import { FAQ_SEED } from './faq-seed.js';

const TS = 'TIMESTAMP(0) NOT NULL DEFAULT LOCALTIMESTAMP(0)';
const V = (/** @type {number} */ n) => `VARCHAR(${n}) NOT NULL DEFAULT ''`;
const tr = (/** @type {string} */ name, /** @type {string} */ type) => ['en', 'fr', 'ar'].map((l) => `${name}_${l} ${type}`).join(', ');
const MONEY = 'NUMERIC(14,2) NOT NULL DEFAULT 0';
const QTY = 'NUMERIC(14,3) NOT NULL DEFAULT 0';
const addCols = (/** @type {string} */ table, /** @type {string[]} */ cols) => cols.map((c) => `ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${c}`);
const trCols = (/** @type {string} */ name, /** @type {string} */ type) => ['en', 'fr', 'ar'].map((l) => `${name}_${l} ${type}`);

/* ------------------------------------------------------------ commercial module (biz_*) */
export const BUSINESS_DDL = [
  `CREATE TABLE IF NOT EXISTS biz_clients (id SERIAL PRIMARY KEY, code ${V(30)}, type VARCHAR(20) NOT NULL DEFAULT 'company', name VARCHAR(190) NOT NULL, contact_name ${V(190)}, email ${V(190)}, phone ${V(60)}, address TEXT, city ${V(120)}, country ${V(120)}, ice ${V(30)}, rc ${V(40)}, if_number ${V(40)}, currency VARCHAR(3) NOT NULL DEFAULT 'MAD', payment_terms INT NOT NULL DEFAULT 30, notes TEXT, active BOOLEAN NOT NULL DEFAULT true, created_at ${TS}, updated_at ${TS})`,
  `CREATE TABLE IF NOT EXISTS biz_suppliers (id SERIAL PRIMARY KEY, code ${V(30)}, type VARCHAR(20) NOT NULL DEFAULT 'company', name VARCHAR(190) NOT NULL, contact_name ${V(190)}, email ${V(190)}, phone ${V(60)}, address TEXT, city ${V(120)}, country ${V(120)}, ice ${V(30)}, category ${V(80)}, payment_terms INT NOT NULL DEFAULT 30, opening_balance ${MONEY}, notes TEXT, active BOOLEAN NOT NULL DEFAULT true, created_at ${TS}, updated_at ${TS})`,
  `CREATE TABLE IF NOT EXISTS biz_items (id SERIAL PRIMARY KEY, ref ${V(40)}, name VARCHAR(190) NOT NULL, kind VARCHAR(10) NOT NULL DEFAULT 'service', category ${V(80)}, description TEXT, unit VARCHAR(30) NOT NULL DEFAULT 'forfait', price ${MONEY}, cost ${MONEY}, tax_rate NUMERIC(5,2) NOT NULL DEFAULT 20, tax_exempt BOOLEAN NOT NULL DEFAULT false, track_stock BOOLEAN NOT NULL DEFAULT false, stock_initial ${QTY}, stock_min ${QTY}, active BOOLEAN NOT NULL DEFAULT true, created_at ${TS}, updated_at ${TS})`,
  `CREATE TABLE IF NOT EXISTS biz_stock_moves (id SERIAL PRIMARY KEY, item_id INT NOT NULL, document_id INT NULL, qty ${QTY}, reason VARCHAR(30) NOT NULL DEFAULT 'adjustment', note ${V(255)}, date DATE NOT NULL DEFAULT CURRENT_DATE, created_by INT NULL, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_biz_moves_item ON biz_stock_moves (item_id)`,
  `CREATE INDEX IF NOT EXISTS idx_biz_moves_doc ON biz_stock_moves (document_id)`,
  `CREATE TABLE IF NOT EXISTS biz_staff (id SERIAL PRIMARY KEY, name VARCHAR(190) NOT NULL, role ${V(120)}, department ${V(120)}, email ${V(190)}, phone ${V(60)}, status VARCHAR(20) NOT NULL DEFAULT 'active', contract VARCHAR(20) NOT NULL DEFAULT 'cdi', start_date DATE NULL, monthly_cost NUMERIC(14,2) NULL, user_id INT NULL, photo ${V(500)}, skills TEXT, permissions TEXT, notes TEXT, created_at ${TS}, updated_at ${TS})`,
  `CREATE TABLE IF NOT EXISTS biz_documents (id SERIAL PRIMARY KEY, type VARCHAR(12) NOT NULL, number VARCHAR(60) NOT NULL, seq INT NOT NULL DEFAULT 0, seq_year INT NOT NULL DEFAULT 0, client_id INT NULL, supplier_id INT NULL, staff_id INT NULL, date DATE NOT NULL DEFAULT CURRENT_DATE, due_date DATE NULL, subject ${V(255)}, po_number ${V(80)}, payment_method ${V(30)}, currency VARCHAR(3) NOT NULL DEFAULT 'MAD', fx_rate NUMERIC(14,6) NOT NULL DEFAULT 1, tax_mode VARCHAR(8) NOT NULL DEFAULT 'ht', lines TEXT, discount_type VARCHAR(8) NOT NULL DEFAULT 'percent', discount_value ${MONEY}, subtotal ${MONEY}, discount_total ${MONEY}, total_ht ${MONEY}, total_tax ${MONEY}, total ${MONEY}, status VARCHAR(20) NOT NULL DEFAULT 'pending', notes TEXT, terms TEXT, source_id INT NULL, source_ids TEXT, invoice_id INT NULL, share_token VARCHAR(64) NULL, sent_at TIMESTAMP(0) NULL, created_by INT NULL, created_at ${TS}, updated_at ${TS})`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_biz_doc_number ON biz_documents (type, number)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_biz_doc_share ON biz_documents (share_token)`,
  `CREATE INDEX IF NOT EXISTS idx_biz_doc_type_date ON biz_documents (type, date)`,
  `ALTER TABLE biz_documents ADD COLUMN IF NOT EXISTS options TEXT`,
  `CREATE INDEX IF NOT EXISTS idx_biz_doc_client ON biz_documents (client_id)`,
  `CREATE INDEX IF NOT EXISTS idx_biz_doc_supplier ON biz_documents (supplier_id)`,
  `CREATE TABLE IF NOT EXISTS biz_payments (id SERIAL PRIMARY KEY, document_id INT NOT NULL, date DATE NOT NULL DEFAULT CURRENT_DATE, amount ${MONEY}, method ${V(30)}, reference ${V(120)}, notes TEXT, created_by INT NULL, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_biz_pay_doc ON biz_payments (document_id)`,
  `ALTER TABLE biz_payments ADD COLUMN IF NOT EXISTS due_date DATE NULL`,
  `CREATE TABLE IF NOT EXISTS biz_expenses (id SERIAL PRIMARY KEY, date DATE NOT NULL DEFAULT CURRENT_DATE, category ${V(80)}, supplier_id INT NULL, description ${V(255)}, reference ${V(80)}, amount ${MONEY}, tax_rate NUMERIC(5,2) NOT NULL DEFAULT 20, currency VARCHAR(3) NOT NULL DEFAULT 'MAD', fx_rate NUMERIC(14,6) NOT NULL DEFAULT 1, payment_method ${V(30)}, paid_amount ${MONEY}, due_date DATE NULL, attachment ${V(500)}, notes TEXT, created_by INT NULL, created_at ${TS}, updated_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_biz_exp_date ON biz_expenses (date)`,
  `CREATE TABLE IF NOT EXISTS activity_log (id SERIAL PRIMARY KEY, user_id INT NULL, user_name ${V(120)}, action VARCHAR(40) NOT NULL, entity VARCHAR(40) NOT NULL, entity_id INT NULL, label ${V(255)}, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_log (created_at)`,
];

/* ------------------------------------------------------------ careers (jobs + applications) */
export const CAREERS_DDL = [
  `CREATE TABLE IF NOT EXISTS jobs (id SERIAL PRIMARY KEY, slug VARCHAR(160) NOT NULL UNIQUE, ${tr('title', V(190))}, department ${V(120)}, city ${V(120)}, location_type VARCHAR(20) NOT NULL DEFAULT 'onsite', contract VARCHAR(20) NOT NULL DEFAULT 'cdi', experience ${V(60)}, salary ${V(120)}, ${tr('summary', 'TEXT')}, ${tr('body', 'TEXT')}, ${tr('requirements', 'TEXT')}, ${tr('benefits', 'TEXT')}, deadline DATE NULL, featured BOOLEAN NOT NULL DEFAULT false, sort INT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT true, created_at ${TS}, updated_at ${TS})`,
  `CREATE TABLE IF NOT EXISTS applications (id SERIAL PRIMARY KEY, job_id INT NULL, job_title ${V(190)}, name ${V(190)}, email ${V(190)}, phone ${V(60)}, city ${V(120)}, linkedin ${V(255)}, portfolio ${V(255)}, experience ${V(60)}, availability ${V(120)}, salary_expectation ${V(120)}, cover_letter TEXT, status VARCHAR(20) NOT NULL DEFAULT 'new', rating INT NOT NULL DEFAULT 0, notes TEXT, lang VARCHAR(5) NOT NULL DEFAULT 'en', ip ${V(45)}, source ${V(60)}, created_at ${TS}, updated_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_applications_job ON applications (job_id)`,
  `CREATE TABLE IF NOT EXISTS application_files (id SERIAL PRIMARY KEY, application_id INT NULL, kind VARCHAR(10) NOT NULL DEFAULT 'cv', name ${V(255)}, mime ${V(100)}, size INT NOT NULL DEFAULT 0, data BYTEA, ip ${V(45)}, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_application_files_app ON application_files (application_id)`,
];

/* ------------------------------------------------------------ marketing, analytics & SEO */
export const MARKETING_DDL = [
  `CREATE TABLE IF NOT EXISTS analytics_events (id BIGSERIAL PRIMARY KEY, ts ${TS}, type VARCHAR(20) NOT NULL DEFAULT 'pageview', path ${V(300)}, referrer ${V(190)}, utm_source ${V(100)}, utm_medium ${V(100)}, utm_campaign ${V(100)}, country ${V(2)}, city ${V(100)}, device ${V(10)}, browser ${V(30)}, os ${V(30)}, lang ${V(5)}, vid ${V(16)})`,
  `CREATE INDEX IF NOT EXISTS idx_analytics_ts ON analytics_events (ts)`,
  `CREATE INDEX IF NOT EXISTS idx_analytics_type_ts ON analytics_events (type, ts)`,
  `CREATE TABLE IF NOT EXISTS subscribers (id SERIAL PRIMARY KEY, email VARCHAR(190) NOT NULL UNIQUE, name ${V(190)}, lang VARCHAR(5) NOT NULL DEFAULT 'en', source ${V(60)}, status VARCHAR(20) NOT NULL DEFAULT 'subscribed', ip ${V(45)}, created_at ${TS})`,
  // Per-page SEO overrides and richer project / article details.
  ...addCols('projects', [`behance_url ${V(255)}`, `tools ${V(255)}`, 'gallery_captions TEXT', ...trCols('scope', 'TEXT'), ...trCols('seo_title', V(190)), ...trCols('seo_description', 'TEXT')]),
  ...addCols('posts', [`author ${V(120)}`, `tags ${V(255)}`, 'featured BOOLEAN NOT NULL DEFAULT false', ...trCols('seo_title', V(190)), ...trCols('seo_description', 'TEXT')]),
  ...addCols('services', [...trCols('seo_title', V(190)), ...trCols('seo_description', 'TEXT')]),
  ...addCols('productions', [...trCols('seo_title', V(190)), ...trCols('seo_description', 'TEXT')]),
  ...addCols('jobs', [...trCols('seo_title', V(190)), ...trCols('seo_description', 'TEXT')]),
  ...addCols('milestones', [`icon ${V(40)}`]), // history on the home and About pages
];

/* ------------------------------------------------------------ cookies, offer popup, leads, coupons, service orders, referrals (promo*.js) */
export const PROMO_DDL = [
  // One row each. copy: { en: { title, text, … }, fr: …, ar: … }; an empty string means "use the website text".
  // categories: tracking tag => analytics | marketing.
  `CREATE TABLE IF NOT EXISTS cookie_settings (id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1), enabled BOOLEAN NOT NULL DEFAULT true, position VARCHAR(10) NOT NULL DEFAULT 'corner', color_bg VARCHAR(7) NOT NULL DEFAULT '#141416', color_text VARCHAR(7) NOT NULL DEFAULT '#ffffff', color_button VARCHAR(7) NOT NULL DEFAULT '#ed2123', copy JSONB NOT NULL DEFAULT '{}'::jsonb, categories JSONB NOT NULL DEFAULT '{}'::jsonb, updated_at ${TS})`,
  `INSERT INTO cookie_settings (id) VALUES (1) ON CONFLICT DO NOTHING`,
  `CREATE TABLE IF NOT EXISTS popup_settings (id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1), enabled BOOLEAN NOT NULL DEFAULT false, trigger VARCHAR(10) NOT NULL DEFAULT 'delay', delay_seconds INT NOT NULL DEFAULT 5, scroll_percent INT NOT NULL DEFAULT 50, discount_type VARCHAR(10) NOT NULL DEFAULT 'percent', discount_value NUMERIC(14,2) NOT NULL DEFAULT 10, min_order ${MONEY}, valid_days INT NOT NULL DEFAULT 7, copy JSONB NOT NULL DEFAULT '{}'::jsonb, updated_at ${TS})`,
  `INSERT INTO popup_settings (id) VALUES (1) ON CONFLICT DO NOTHING`,
  `CREATE TABLE IF NOT EXISTS referral_settings (id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1), enabled BOOLEAN NOT NULL DEFAULT false, friend_percent NUMERIC(5,2) NOT NULL DEFAULT 20, reward_percent NUMERIC(5,2) NOT NULL DEFAULT 20, reward_valid_days INT NOT NULL DEFAULT 180, updated_at ${TS})`,
  `INSERT INTO referral_settings (id) VALUES (1) ON CONFLICT DO NOTHING`,
  // email_key = the mailbox behind an address (no "+tag", no Gmail dots), so that aliases count as one person.
  // A coupon with an email_key can only be used by that person. expires_on: last valid day.
  // used_count grows when an order is completed; coupon_redemptions also holds the uses reserved by open orders.
  `CREATE TABLE IF NOT EXISTS coupons (id SERIAL PRIMARY KEY, code VARCHAR(40) NOT NULL UNIQUE, description ${V(190)}, discount_type VARCHAR(10) NOT NULL DEFAULT 'percent' CHECK (discount_type IN ('percent', 'fixed')), discount_value NUMERIC(14,2) NOT NULL CHECK (discount_value > 0), min_order ${MONEY}, max_uses INT NULL, used_count INT NOT NULL DEFAULT 0, expires_on DATE NULL, email ${V(190)}, email_key ${V(190)}, source VARCHAR(10) NOT NULL DEFAULT 'admin', active BOOLEAN NOT NULL DEFAULT true, created_at ${TS})`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_coupons_welcome ON coupons (email_key) WHERE source = 'welcome'`,
  // status: new | contacted | converted | lost. token opens the public unsubscribe page.
  `CREATE TABLE IF NOT EXISTS leads (id SERIAL PRIMARY KEY, email VARCHAR(190) NOT NULL UNIQUE, email_key ${V(190)}, name ${V(190)}, phone ${V(60)}, lang VARCHAR(5) NOT NULL DEFAULT 'fr', source ${V(60)}, status VARCHAR(12) NOT NULL DEFAULT 'new', marketing_consent BOOLEAN NOT NULL DEFAULT false, consent_at TIMESTAMP(0) NULL, coupon_id INT NULL REFERENCES coupons (id) ON DELETE SET NULL, token VARCHAR(64) NOT NULL UNIQUE, ip ${V(45)}, converted_at TIMESTAMP(0) NULL, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_leads_key ON leads (email_key)`,
  `CREATE INDEX IF NOT EXISTS idx_leads_created ON leads (created_at)`,
  // One row per lead and campaign: sending the same campaign twice never writes to somebody twice. status: sending | sent | failed.
  `CREATE TABLE IF NOT EXISTS lead_emails (id SERIAL PRIMARY KEY, lead_id INT NOT NULL REFERENCES leads (id) ON DELETE CASCADE, campaign VARCHAR(40) NOT NULL, kind VARCHAR(12) NOT NULL DEFAULT 'promo', subject ${V(255)}, status VARCHAR(10) NOT NULL DEFAULT 'sending', sent_by INT NULL, created_at ${TS}, UNIQUE (campaign, lead_id))`,
  `CREATE INDEX IF NOT EXISTS idx_lead_emails_lead ON lead_emails (lead_id)`,
  // Price of a service booked online, in MAD. 0 = on quote: the team sets the amount in /admin/orders.
  ...addCols('services', ['online_price INT NOT NULL DEFAULT 0']),
  // Services booked on the website. subtotal NULL = price not set yet. The discount is a snapshot of the coupon or referral offer.
  `CREATE TABLE IF NOT EXISTS service_orders (id SERIAL PRIMARY KEY, service_id INT NULL REFERENCES services (id) ON DELETE SET NULL, service_title ${V(190)}, name VARCHAR(190) NOT NULL, email VARCHAR(190) NOT NULL, email_key VARCHAR(190) NOT NULL, phone ${V(60)}, phone_key ${V(20)}, company ${V(190)}, message TEXT, preferred_date DATE NULL, lang VARCHAR(5) NOT NULL DEFAULT 'fr', subtotal NUMERIC(14,2) NULL, discount ${MONEY}, total NUMERIC(14,2) NULL, currency VARCHAR(3) NOT NULL DEFAULT 'MAD', discount_source VARCHAR(10) NOT NULL DEFAULT '', discount_type ${V(10)}, discount_value ${MONEY}, min_order ${MONEY}, coupon_code ${V(40)}, status VARCHAR(12) NOT NULL DEFAULT 'new', notes TEXT, ip ${V(45)}, created_at ${TS}, completed_at TIMESTAMP(0) NULL)`,
  ...addCols('service_orders', ['quote_id INT NULL']), // quote (biz_documents) made from the booking
  `CREATE INDEX IF NOT EXISTS idx_service_orders_email ON service_orders (email_key)`,
  `CREATE INDEX IF NOT EXISTS idx_service_orders_phone ON service_orders (phone_key) WHERE phone_key <> ''`,
  // status: reserved (open order) | used (completed) | released (cancelled). One use of a coupon per person.
  `CREATE TABLE IF NOT EXISTS coupon_redemptions (id SERIAL PRIMARY KEY, coupon_id INT NOT NULL REFERENCES coupons (id) ON DELETE CASCADE, order_id INT NOT NULL UNIQUE REFERENCES service_orders (id) ON DELETE CASCADE, email_key VARCHAR(190) NOT NULL, status VARCHAR(10) NOT NULL DEFAULT 'reserved', created_at ${TS})`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_coupon_redemptions_person ON coupon_redemptions (coupon_id, email_key) WHERE status <> 'released'`,
  // People who share a link (/<lang>?invite=<code>), and the friends who booked with it.
  `CREATE TABLE IF NOT EXISTS referrers (id SERIAL PRIMARY KEY, email VARCHAR(190) NOT NULL, email_key VARCHAR(190) NOT NULL UNIQUE, name ${V(190)}, lang VARCHAR(5) NOT NULL DEFAULT 'fr', code VARCHAR(20) NOT NULL UNIQUE, active BOOLEAN NOT NULL DEFAULT true, ip ${V(45)}, created_at ${TS})`,
  // status: pending | completed | cancelled. flagged: booked from the address that created the link, to be checked by the team.
  `CREATE TABLE IF NOT EXISTS referrals (id SERIAL PRIMARY KEY, referrer_id INT NOT NULL REFERENCES referrers (id) ON DELETE CASCADE, order_id INT NOT NULL UNIQUE REFERENCES service_orders (id) ON DELETE CASCADE, friend_email VARCHAR(190) NOT NULL, friend_email_key VARCHAR(190) NOT NULL, friend_name ${V(190)}, status VARCHAR(10) NOT NULL DEFAULT 'pending', discount_applied ${MONEY}, reward_percent NUMERIC(5,2) NOT NULL DEFAULT 20, reward_coupon_id INT NULL REFERENCES coupons (id) ON DELETE SET NULL, flagged BOOLEAN NOT NULL DEFAULT false, created_at ${TS}, completed_at TIMESTAMP(0) NULL)`,
  // A personal link works until expires_at; asking for it again afterwards starts a new period.
  ...addCols('referral_settings', ['link_valid_days INT NOT NULL DEFAULT 7']),
  ...addCols('referrers', ['expires_at TIMESTAMP(0) NULL']),
  `CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals (referrer_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_referrals_friend ON referrals (friend_email_key) WHERE status <> 'cancelled'`,
];

/* ------------------------------------------------------------ team page (disciplines & profiles) */
export const TEAM_DDL = [
  ...addCols('team', [`department ${V(40)}`, `linkedin ${V(255)}`, `portfolio ${V(255)}`, 'skills TEXT', 'featured BOOLEAN NOT NULL DEFAULT false']),
];

/* ------------------------------------------------------------ website live chat (FAQ assistant + team inbox) */
export const CHAT_DDL = [
  `CREATE TABLE IF NOT EXISTS faqs (id SERIAL PRIMARY KEY, category ${V(80)}, keywords TEXT, link ${V(255)}, ${tr('question', V(255))}, ${tr('answer', 'TEXT')}, hits INT NOT NULL DEFAULT 0, sort INT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT true, created_at ${TS}, updated_at ${TS})`,
  // Moroccan Darija, for the chat assistant only (chat-lang.js); empty: the Arabic text is used.
  ...addCols('faqs', [`question_ary ${V(255)}`, 'answer_ary TEXT']),
  `CREATE TABLE IF NOT EXISTS chat_conversations (id SERIAL PRIMARY KEY, token VARCHAR(64) NOT NULL UNIQUE, status VARCHAR(12) NOT NULL DEFAULT 'open', name ${V(120)}, email ${V(190)}, phone ${V(60)}, lang VARCHAR(5) NOT NULL DEFAULT 'en', page ${V(300)}, country ${V(2)}, device ${V(10)}, needs_reply BOOLEAN NOT NULL DEFAULT false, handoff BOOLEAN NOT NULL DEFAULT false, bot_paused BOOLEAN NOT NULL DEFAULT false, unread_admin INT NOT NULL DEFAULT 0, last_message_at ${TS}, last_visitor_at ${TS}, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_chat_conv_last ON chat_conversations (last_message_at)`,
  `CREATE TABLE IF NOT EXISTS chat_messages (id SERIAL PRIMARY KEY, conversation_id INT NOT NULL, sender VARCHAR(10) NOT NULL, agent_name ${V(120)}, body TEXT NOT NULL, faq_id INT NULL, matched BOOLEAN NULL, meta TEXT, created_at ${TS})`,
  // The salesperson who accepted the chat. agent_name stays readable when the account is deleted.
  ...addCols('chat_conversations', ['agent_id INT NULL', `agent_name ${V(190)}`]),
  // Set when a colleague handed the chat over, until the new agent accepts another one: rings their bell (notifications.js).
  ...addCols('chat_conversations', ['transferred_at TIMESTAMP(0) NULL']),
  // Contact messages put away by the team: out of the inbox, the counts and the notifications.
  ...addCols('messages', ['is_archived BOOLEAN NOT NULL DEFAULT false']),
  // Voice messages of the live chat: private, read only with the visitor's token or by the team.
  `CREATE TABLE IF NOT EXISTS chat_audio (id SERIAL PRIMARY KEY, conversation_id INT NOT NULL REFERENCES chat_conversations (id) ON DELETE CASCADE, mime VARCHAR(20) NOT NULL, seconds INT NOT NULL DEFAULT 0, data BYTEA NOT NULL, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_chat_audio_conv ON chat_audio (conversation_id)`,
  // Profile of the Team page shown to visitors when this user accepts a chat (name, role, photo).
  ...addCols('users', ['team_id INT NULL']),
  `CREATE INDEX IF NOT EXISTS idx_chat_msg_conv ON chat_messages (conversation_id, id)`,
  `CREATE INDEX IF NOT EXISTS idx_chat_msg_unanswered ON chat_messages (sender, matched, created_at)`,
];

/* ------------------------------------------------------------ complaints and support requests (tickets.js) */
export const TICKETS_DDL = [
  // status: new | in_progress | resolved. token opens the client's follow-up page (/<lang>/support#t=<token>).
  `CREATE TABLE IF NOT EXISTS tickets (id SERIAL PRIMARY KEY, token VARCHAR(64) NOT NULL UNIQUE, type VARCHAR(12) NOT NULL DEFAULT 'complaint', status VARCHAR(12) NOT NULL DEFAULT 'new', name VARCHAR(120) NOT NULL, email VARCHAR(190) NOT NULL, phone ${V(60)}, reference ${V(120)}, subject VARCHAR(190) NOT NULL, lang VARCHAR(2) NOT NULL DEFAULT 'fr', needs_reply BOOLEAN NOT NULL DEFAULT true, assigned_to INT NULL, assigned_name ${V(190)}, last_message_at ${TS}, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_tickets_last ON tickets (last_message_at)`,
  `CREATE TABLE IF NOT EXISTS ticket_messages (id SERIAL PRIMARY KEY, ticket_id INT NOT NULL REFERENCES tickets (id) ON DELETE CASCADE, sender VARCHAR(10) NOT NULL, agent_name ${V(190)}, body TEXT NOT NULL, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_ticket_messages_ticket ON ticket_messages (ticket_id, id)`,
];

/* ------------------------------------------------------------ admin sign-in security (avatars, 2FA, passkeys, resets) */
export const SECURITY_DDL = [
  ...addCols('users', [
    `avatar ${V(500)}`,
    'session_epoch INT NOT NULL DEFAULT 0',
    'totp_secret TEXT NULL',
    'totp_enabled BOOLEAN NOT NULL DEFAULT false',
    'totp_last_step BIGINT NOT NULL DEFAULT 0',
    'recovery_codes TEXT NULL',
    `webauthn_handle ${V(64)}`,
    'password_changed_at TIMESTAMP(0) NULL',
    // Unix time: the session of the mailbox opens the admin only if it is newer (one-login.js). The same for mailboxes below.
    'relogin_after INT NOT NULL DEFAULT 0',
    // For the contact card (team-card.js). NULL: never saved by the user.
    'phone VARCHAR(60) NULL',
    'job_title VARCHAR(120) NULL',
  ]),
  `CREATE TABLE IF NOT EXISTS user_passkeys (id SERIAL PRIMARY KEY, user_id INT NOT NULL, credential_id VARCHAR(1400) NOT NULL UNIQUE, public_key TEXT NOT NULL, alg INT NOT NULL DEFAULT -7, sign_count BIGINT NOT NULL DEFAULT 0, transports ${V(120)}, name ${V(120)}, created_at ${TS}, last_used_at TIMESTAMP(0) NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_user_passkeys_user ON user_passkeys (user_id)`,
  // Single-use secrets: password-reset links, WebAuthn challenges, pending two-step sign-ins (hashed).
  `CREATE TABLE IF NOT EXISTS auth_tokens (id SERIAL PRIMARY KEY, kind VARCHAR(20) NOT NULL, token_hash VARCHAR(64) NOT NULL UNIQUE, user_id INT NULL, data TEXT, attempts INT NOT NULL DEFAULT 0, expires_at TIMESTAMP(0) NOT NULL, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_auth_tokens_expires ON auth_tokens (expires_at)`,
  `CREATE TABLE IF NOT EXISTS login_events (id SERIAL PRIMARY KEY, user_id INT NULL, email ${V(190)}, method VARCHAR(20) NOT NULL DEFAULT 'password', success BOOLEAN NOT NULL DEFAULT true, ip ${V(45)}, device ${V(120)}, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_login_events_user ON login_events (user_id, created_at)`,
];

/* ------------------------------------------------------------ production channels (videos of each production) */
export const VIDEOS_DDL = [
  // video_url: YouTube / Vimeo link or an uploaded MP4/WebM. Deleting a production deletes its videos.
  `CREATE TABLE IF NOT EXISTS production_videos (id SERIAL PRIMARY KEY, production_id INT NOT NULL REFERENCES productions (id) ON DELETE CASCADE, slug VARCHAR(160) NOT NULL UNIQUE, ${tr('title', V(255))}, ${tr('description', 'TEXT')}, video_url ${V(500)}, thumbnail ${V(500)}, duration ${V(20)}, published_at DATE NULL, featured BOOLEAN NOT NULL DEFAULT false, sort INT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT true, created_at ${TS}, updated_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_production_videos_production ON production_videos (production_id, sort)`,
];

/* ------------------------------------------------------------ contracts & HR documents (commercial module) */
export const CONTRACTS_HR_DDL = [
  // Contrats de prestation (FR / AR / EN): pricing, timeline, payment schedule and a snapshot of the clauses (JSON).
  `CREATE TABLE IF NOT EXISTS biz_contracts (id SERIAL PRIMARY KEY, number VARCHAR(60) NOT NULL, seq INT NOT NULL DEFAULT 0, seq_year INT NOT NULL DEFAULT 0, client_id INT NULL, quote_id INT NULL, invoice_id INT NULL, lang VARCHAR(2) NOT NULL DEFAULT 'fr', title ${V(255)}, subject ${V(255)}, status VARCHAR(20) NOT NULL DEFAULT 'draft', date DATE NOT NULL DEFAULT CURRENT_DATE, start_date DATE NULL, end_date DATE NULL, scope TEXT, milestones TEXT, currency VARCHAR(3) NOT NULL DEFAULT 'MAD', fx_rate NUMERIC(14,6) NOT NULL DEFAULT 1, tax_mode VARCHAR(8) NOT NULL DEFAULT 'ht', lines TEXT, discount_type VARCHAR(8) NOT NULL DEFAULT 'percent', discount_value ${MONEY}, subtotal ${MONEY}, discount_total ${MONEY}, total_ht ${MONEY}, total_tax ${MONEY}, total ${MONEY}, payment_schedule TEXT, revisions INT NOT NULL DEFAULT 2, extra_rate ${MONEY}, extra_unit VARCHAR(10) NOT NULL DEFAULT 'hour', clauses TEXT, options TEXT, client_signatory ${V(190)}, client_signatory_title ${V(120)}, signed_at DATE NULL, signer_name ${V(190)}, signer_title ${V(120)}, share_token VARCHAR(64) NULL, sent_at TIMESTAMP(0) NULL, notes TEXT, created_by INT NULL, created_at ${TS}, updated_at ${TS})`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_biz_contract_number ON biz_contracts (number)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_biz_contract_share ON biz_contracts (share_token)`,
  `CREATE INDEX IF NOT EXISTS idx_biz_contract_client ON biz_contracts (client_id)`,
  // Dossier RH of each staff member (attestations, certificats, bulletins de paie).
  ...addCols('biz_staff', [
    `matricule ${V(30)}`,
    `gender ${V(1)}`,
    `cin ${V(20)}`,
    `cnss_number ${V(30)}`,
    'birth_date DATE NULL',
    `birth_place ${V(120)}`,
    `nationality ${V(80)}`,
    'address TEXT',
    `city ${V(120)}`,
    `category ${V(120)}`,
    'base_salary NUMERIC(14,2) NULL',
    'end_date DATE NULL',
    `family_status ${V(20)}`,
    'children INT NOT NULL DEFAULT 0',
    `bank_name ${V(120)}`,
    `rib ${V(40)}`,
  ]),
  // Issued HR documents: data = employee snapshot + type-specific fields (+ payslip computation), reprinted as issued.
  `CREATE TABLE IF NOT EXISTS biz_hr_documents (id SERIAL PRIMARY KEY, type VARCHAR(30) NOT NULL, staff_id INT NULL, staff_name ${V(190)}, number VARCHAR(60) NOT NULL, seq INT NOT NULL DEFAULT 0, seq_year INT NOT NULL DEFAULT 0, lang VARCHAR(2) NOT NULL DEFAULT 'fr', date DATE NOT NULL DEFAULT CURRENT_DATE, period VARCHAR(7) NOT NULL DEFAULT '', title ${V(255)}, data TEXT, created_by INT NULL, created_at ${TS}, updated_at ${TS})`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_biz_hr_doc_number ON biz_hr_documents (number)`,
  `CREATE INDEX IF NOT EXISTS idx_biz_hr_doc_staff ON biz_hr_documents (staff_id, type, period)`,
];

/** Run in this order (jobs must exist before its SEO columns are added). */
/* ------------------------------------------------------------ per-page SEO: keywords, share image, canonical, noindex */
export const SEO_META_DDL = ['projects', 'posts', 'services', 'productions', 'jobs'].flatMap((t) =>
  addCols(t, [...trCols('seo_keywords', V(255)), `og_image ${V(500)}`, `canonical_url ${V(500)}`, 'noindex BOOLEAN NOT NULL DEFAULT false']),
);
/** Pages: the same SEO fields; with a cover, the page is a landing page (service_id: its projects and its link on the service page). */
export const LANDING_DDL = addCols('pages', [
  `cover ${V(500)}`, 'service_id INT NULL', ...trCols('seo_title', V(190)), ...trCols('seo_description', 'TEXT'), ...trCols('seo_keywords', V(255)),
  `og_image ${V(500)}`, `canonical_url ${V(500)}`, 'noindex BOOLEAN NOT NULL DEFAULT false',
]);

/* ------------------------------------------------------------ QR codes: generator, dynamic links, scan analytics, contact cards of the team */
export const QR_DDL = [
  // content / style: JSON objects (type-specific fields, design). ref links a code to a person: "user:5" is the contact card of a user (team-card.js); "staff:12" and "team:3" are badges printed before 2027.
  `CREATE TABLE IF NOT EXISTS qr_codes (id SERIAL PRIMARY KEY, code VARCHAR(16) NOT NULL UNIQUE, name ${V(190)}, type VARCHAR(20) NOT NULL DEFAULT 'url', dynamic BOOLEAN NOT NULL DEFAULT true, content JSONB NOT NULL DEFAULT '{}'::jsonb, style JSONB NOT NULL DEFAULT '{}'::jsonb, folder ${V(120)}, client ${V(190)}, ref ${V(60)}, active BOOLEAN NOT NULL DEFAULT true, expires_at TIMESTAMP(0) NULL, created_by INT NULL, created_at ${TS}, updated_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_qr_codes_ref ON qr_codes (ref) WHERE ref <> ''`,
  // One row per scan, in UTC. No IP: ip_hash = sha256(secret, day, IP, user agent), unique_day = first scan of that scanner that day.
  `CREATE TABLE IF NOT EXISTS qr_scans (id BIGSERIAL PRIMARY KEY, qr_id INT NOT NULL REFERENCES qr_codes(id) ON DELETE CASCADE, created_at TIMESTAMP(0) NOT NULL DEFAULT (now() AT TIME ZONE 'utc'), country ${V(2)}, region ${V(80)}, city ${V(100)}, device ${V(10)}, os ${V(30)}, os_version ${V(20)}, browser ${V(30)}, brand ${V(30)}, lang ${V(10)}, ip_hash ${V(64)}, unique_day BOOLEAN NOT NULL DEFAULT true)`,
  `CREATE INDEX IF NOT EXISTS idx_qr_scans_qr_ts ON qr_scans (qr_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_qr_scans_ts ON qr_scans (created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_qr_scans_hash ON qr_scans (qr_id, ip_hash)`,
];

/* ------------------------------------------------------------ authenticity QR on quotes / invoices (public /v/<token> page) */
export const VERIFY_DDL = [
  // One active random token per issued document (kind: biz_document | contract | hr_document); revoked tokens are kept so their QR shows "not found".
  `CREATE TABLE IF NOT EXISTS doc_verifications (token VARCHAR(64) PRIMARY KEY, kind VARCHAR(20) NOT NULL, ref_id INT NOT NULL, checks INT NOT NULL DEFAULT 0, last_check_at TIMESTAMP(0) NULL, revoked_at TIMESTAMP(0) NULL, created_by INT NULL, created_at ${TS})`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_doc_verif_active ON doc_verifications (kind, ref_id) WHERE revoked_at IS NULL`,
  `CREATE INDEX IF NOT EXISTS idx_doc_verif_ref ON doc_verifications (kind, ref_id)`,
  // Short history of the checks (no IP address).
  `CREATE TABLE IF NOT EXISTS doc_verification_checks (id SERIAL PRIMARY KEY, token VARCHAR(64) NOT NULL, country ${V(2)}, device ${V(10)}, lang ${V(2)}, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_doc_verif_checks ON doc_verification_checks (token, id)`,
];

/* ------------------------------------------------------------ AI assistant + staff identity file (CIN recto/verso, IBAN) */
export const ASSISTANT_DDL = [
  // Staff identity file: Latin first / last name + Arabic full name (as on the CNIE), CIN expiry, contact, bank (IBAN, SWIFT), CIMR.
  ...addCols('biz_staff', [
    `first_name ${V(120)}`,
    `last_name ${V(120)}`,
    `name_ar ${V(190)}`,
    'cin_expiry DATE NULL',
    `personal_email ${V(190)}`,
    `emergency_contact_name ${V(190)}`,
    `emergency_contact_phone ${V(60)}`,
    `iban ${V(34)}`,
    `swift ${V(11)}`,
    `cimr_number ${V(30)}`,
  ]),
  // Private staff files (CIN recto / verso, RIB...): kept in the database, never in the public media library.
  `CREATE TABLE IF NOT EXISTS biz_staff_files (id SERIAL PRIMARY KEY, staff_id INT NOT NULL REFERENCES biz_staff (id) ON DELETE CASCADE, kind VARCHAR(20) NOT NULL DEFAULT 'other', name ${V(190)}, mime VARCHAR(60) NOT NULL, size INT NOT NULL DEFAULT 0, data BYTEA NOT NULL, uploaded_by INT NULL, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_biz_staff_files_staff ON biz_staff_files (staff_id, kind)`,
];

/* ------------------------------------------------------------ webmail (mail_accounts @psiprod.com + mail_messages + mail_attachments) */
export const MAIL_DDL = [
  // One row per mailbox (contact@psiprod.com, samad@psiprod.com...). Emails are stored lowercase.
  // role 'admin' accounts are the default recipients for catch-all inbound mail.
  `CREATE TABLE IF NOT EXISTS mail_accounts (id SERIAL PRIMARY KEY, email VARCHAR(190) NOT NULL UNIQUE, display_name VARCHAR(190) NOT NULL DEFAULT '', password_hash VARCHAR(255) NOT NULL, role VARCHAR(10) NOT NULL DEFAULT 'user', is_active BOOLEAN NOT NULL DEFAULT true, created_at ${TS})`,
  // Inbound and outbound messages. Deleting an account deletes its messages.
  `CREATE TABLE IF NOT EXISTS mail_messages (id SERIAL PRIMARY KEY, account_id INT NOT NULL REFERENCES mail_accounts (id) ON DELETE CASCADE, direction VARCHAR(10) NOT NULL DEFAULT 'inbound', from_address VARCHAR(320) NOT NULL DEFAULT '', to_addresses TEXT NOT NULL DEFAULT '', cc_addresses TEXT NOT NULL DEFAULT '', subject TEXT, body_text TEXT, body_html TEXT, resend_id VARCHAR(190), message_id VARCHAR(500), in_reply_to VARCHAR(500), is_read BOOLEAN NOT NULL DEFAULT false, is_starred BOOLEAN NOT NULL DEFAULT false, is_archived BOOLEAN NOT NULL DEFAULT false, is_deleted BOOLEAN NOT NULL DEFAULT false, folder VARCHAR(20) NOT NULL DEFAULT 'inbox', created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_mail_messages_account ON mail_messages (account_id, folder, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_mail_messages_unread ON mail_messages (account_id, is_read)`,
  `CREATE INDEX IF NOT EXISTS idx_mail_messages_thread ON mail_messages (account_id, message_id)`,
  `CREATE TABLE IF NOT EXISTS mail_attachments (id SERIAL PRIMARY KEY, message_id INT NOT NULL REFERENCES mail_messages (id) ON DELETE CASCADE, filename VARCHAR(255) NOT NULL, mime_type VARCHAR(190) NOT NULL DEFAULT 'application/octet-stream', size_bytes INT NOT NULL DEFAULT 0, storage_url TEXT, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_mail_attachments_message ON mail_attachments (message_id)`,
  ...addCols('mail_attachments', [`provider_id ${V(80)}`]), // file kept by Resend
  ...addCols('mail_attachments', ['data BYTEA NULL']), // file of a draft or a scheduled message; once sent, Resend keeps it
  // Settings: layout, language, default signature.
  `CREATE TABLE IF NOT EXISTS mail_settings (account_id INT PRIMARY KEY REFERENCES mail_accounts (id) ON DELETE CASCADE, layout VARCHAR(10) NOT NULL DEFAULT 'column', language VARCHAR(5) NOT NULL DEFAULT 'en', signature_id INT NULL, created_at ${TS}, updated_at ${TS})`,
  // Signatures: one or more per account with HTML content.
  `CREATE TABLE IF NOT EXISTS mail_signatures (id SERIAL PRIMARY KEY, account_id INT NOT NULL REFERENCES mail_accounts (id) ON DELETE CASCADE, name VARCHAR(120) NOT NULL, html_content TEXT NOT NULL DEFAULT '', is_default BOOLEAN NOT NULL DEFAULT false, created_at ${TS}, updated_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_mail_signatures_account ON mail_signatures (account_id)`,
  // Signature made in /admin from the profile of a user (0: the company). NULL: written by the owner of the mailbox.
  ...addCols('mail_signatures', ['user_id INT NULL']),
  // What the signature of the mailbox was last made from (mail-signature.js); it is made again when that changes.
  ...addCols('mail_accounts', [`signature_key ${V(64)}`, `photo ${V(255)}`]),
  // Messages received by Resend that were put in a mailbox (webmail-receiving.js): the others are brought back.
  `CREATE TABLE IF NOT EXISTS mail_received (resend_id VARCHAR(80) PRIMARY KEY, created_at ${TS})`,
  // Calendar events: title, description, start/end time, timezone, all-day flag.
  `CREATE TABLE IF NOT EXISTS mail_calendar_events (id SERIAL PRIMARY KEY, account_id INT NOT NULL REFERENCES mail_accounts (id) ON DELETE CASCADE, title VARCHAR(255) NOT NULL, description TEXT, start_time TIMESTAMP(0) NOT NULL, end_time TIMESTAMP(0) NOT NULL, timezone VARCHAR(60) NOT NULL DEFAULT 'Africa/Casablanca', all_day BOOLEAN NOT NULL DEFAULT false, created_at ${TS}, updated_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_mail_calendar_events_account ON mail_calendar_events (account_id, start_time)`,
  // Spam and scheduled send columns on mail_messages.
  ...addCols('mail_messages', ['is_spam BOOLEAN NOT NULL DEFAULT false', 'scheduled_send_at TIMESTAMP(0) NULL']),
  `CREATE INDEX IF NOT EXISTS idx_mail_messages_spam ON mail_messages (account_id, is_spam, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_mail_messages_scheduled ON mail_messages (account_id, scheduled_send_at) WHERE scheduled_send_at IS NOT NULL`,
  // Webmail: Bcc, custom folders, drafts and failed deliveries.
  `CREATE TABLE IF NOT EXISTS mail_folders (id SERIAL PRIMARY KEY, account_id INT NOT NULL REFERENCES mail_accounts (id) ON DELETE CASCADE, name VARCHAR(60) NOT NULL, created_at ${TS})`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_mail_folders_name ON mail_folders (account_id, lower(name))`,
  ...addCols('mail_messages', [`from_name ${V(190)}`, `bcc_addresses TEXT NOT NULL DEFAULT ''`, 'folder_id INT NULL REFERENCES mail_folders (id) ON DELETE SET NULL', `send_error ${V(300)}`]),
  // Webmail: appearance, conversations, automatic Bcc and AI preferences.
  ...addCols('mail_settings', [`theme VARCHAR(10) NOT NULL DEFAULT 'dark'`, 'conversation_view BOOLEAN NOT NULL DEFAULT false', `always_bcc ${V(190)}`, `ai_tone VARCHAR(20) NOT NULL DEFAULT 'professional'`, `ai_instructions TEXT NOT NULL DEFAULT ''`]),
  // Webmail: two-step verification (secrets are encrypted, see webmail-2fa.js).
  ...addCols('mail_accounts', ['totp_enabled BOOLEAN NOT NULL DEFAULT false', 'totp_secret TEXT', 'totp_pending TEXT', 'totp_last_step INT NOT NULL DEFAULT 0', 'recovery_codes TEXT']),
  // Webmail: Face ID, fingerprint and other passkeys, as user_passkeys for the admin.
  ...addCols('mail_accounts', [`webauthn_handle ${V(64)}`, 'relogin_after INT NOT NULL DEFAULT 0']),
  `CREATE TABLE IF NOT EXISTS mail_passkeys (id SERIAL PRIMARY KEY, account_id INT NOT NULL REFERENCES mail_accounts (id) ON DELETE CASCADE, credential_id VARCHAR(1400) NOT NULL UNIQUE, public_key TEXT NOT NULL, alg INT NOT NULL DEFAULT -7, sign_count BIGINT NOT NULL DEFAULT 0, transports ${V(120)}, name ${V(120)}, created_at ${TS}, last_used_at TIMESTAMP(0) NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_mail_passkeys_account ON mail_passkeys (account_id)`,
  // Webmail: senders reported as spam / not spam, contacts, browsers that receive notifications.
  `CREATE TABLE IF NOT EXISTS mail_spam_rules (account_id INT NOT NULL REFERENCES mail_accounts (id) ON DELETE CASCADE, address VARCHAR(320) NOT NULL, is_spam BOOLEAN NOT NULL, created_at ${TS}, PRIMARY KEY (account_id, address))`,
  `CREATE TABLE IF NOT EXISTS mail_contacts (id SERIAL PRIMARY KEY, account_id INT NOT NULL REFERENCES mail_accounts (id) ON DELETE CASCADE, name ${V(190)}, email VARCHAR(190) NOT NULL, phone ${V(60)}, company ${V(190)}, notes TEXT NOT NULL DEFAULT '', created_at ${TS})`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_mail_contacts_email ON mail_contacts (account_id, email)`,
  // Webmail: tabs of the inbox (category: '' = Primary, promotions, social) and the way to unsubscribe. personal: blocked for this mailbox only.
  ...addCols('mail_messages', [`category ${V(12)}`, `unsub_url ${V(2000)}`, `unsub_mail ${V(500)}`, 'unsub_post BOOLEAN NOT NULL DEFAULT false']),
  // Put aside until a time (UTC; `snooze_told`: its return was announced), and conversations whose answers skip the inbox.
  ...addCols('mail_messages', ['snoozed_until TIMESTAMP(0) NULL', 'snooze_told BOOLEAN NOT NULL DEFAULT true', 'muted BOOLEAN NOT NULL DEFAULT false']),
  `CREATE INDEX IF NOT EXISTS idx_mail_messages_snoozed ON mail_messages (snoozed_until) WHERE NOT snooze_told`,
  ...addCols('mail_spam_rules', ['personal BOOLEAN NOT NULL DEFAULT false']),
  `CREATE TABLE IF NOT EXISTS mail_category_rules (account_id INT NOT NULL REFERENCES mail_accounts (id) ON DELETE CASCADE, address VARCHAR(320) NOT NULL, category ${V(12)}, created_at ${TS}, PRIMARY KEY (account_id, address))`,
  `CREATE TABLE IF NOT EXISTS mail_unsubscribed (account_id INT NOT NULL REFERENCES mail_accounts (id) ON DELETE CASCADE, address VARCHAR(320) NOT NULL, created_at ${TS}, PRIMARY KEY (account_id, address))`,
  `CREATE TABLE IF NOT EXISTS mail_push_subscriptions (id SERIAL PRIMARY KEY, account_id INT NOT NULL REFERENCES mail_accounts (id) ON DELETE CASCADE, endpoint TEXT NOT NULL UNIQUE, created_at ${TS})`,
];

/* ------------------------------------------------------------ notifications on phones and browsers (push.js) */
export const PUSH_DDL = [
  // One row per device. account_id: mailbox, user_id: admin user signed in on it. *_key: fingerprint of their password.
  `CREATE TABLE IF NOT EXISTS push_devices (id SERIAL PRIMARY KEY, kind VARCHAR(3) NOT NULL, address TEXT NOT NULL UNIQUE, p256dh ${V(120)}, auth ${V(40)}, lang VARCHAR(2) NOT NULL DEFAULT 'fr', in_app BOOLEAN NOT NULL DEFAULT false, account_id INT NULL REFERENCES mail_accounts (id) ON DELETE SET NULL, account_key ${V(32)}, user_id INT NULL REFERENCES users (id) ON DELETE SET NULL, user_key ${V(32)}, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_push_devices_account ON push_devices (account_id)`,
  // The installed app has the ringtone of calls.
  ...addCols('push_devices', ['rings BOOLEAN NOT NULL DEFAULT false']),
];

/* ------------------------------------------------------------ calendar (calendar.psiprod.com): layers, events, invitations, rooms, booking links */
export const CALENDAR_DDL = [
  // Layers. account_id NULL = team calendar "Client meetings", shared by every mailbox and by /admin/calendar.
  // kind: personal | team | holiday (holiday_country) | ics (external calendar read from ics_url).
  `CREATE TABLE IF NOT EXISTS cal_calendars (id SERIAL PRIMARY KEY, account_id INT NULL REFERENCES mail_accounts (id) ON DELETE CASCADE, name VARCHAR(120) NOT NULL, color VARCHAR(9) NOT NULL DEFAULT '#6d4aff', kind VARCHAR(12) NOT NULL DEFAULT 'personal', is_default BOOLEAN NOT NULL DEFAULT false, holiday_country ${V(2)}, ics_url ${V(1000)}, ics_data TEXT, ics_synced_at TIMESTAMP(0) NULL, ics_error ${V(60)}, blocks_time BOOLEAN NOT NULL DEFAULT true, feed_token VARCHAR(64) NULL UNIQUE, sort INT NOT NULL DEFAULT 0, created_at ${TS}, updated_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_cal_calendars_account ON cal_calendars (account_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_cal_calendars_team ON cal_calendars (kind) WHERE kind = 'team'`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_cal_calendars_default ON cal_calendars (account_id) WHERE is_default`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_cal_calendars_holiday ON cal_calendars (account_id, holiday_country) WHERE kind = 'holiday'`,
  // Sharing with other mailboxes. permission: freebusy | read | write.
  `CREATE TABLE IF NOT EXISTS cal_shares (calendar_id INT NOT NULL REFERENCES cal_calendars (id) ON DELETE CASCADE, account_id INT NOT NULL REFERENCES mail_accounts (id) ON DELETE CASCADE, permission VARCHAR(10) NOT NULL DEFAULT 'read', created_at ${TS}, PRIMARY KEY (calendar_id, account_id))`,
  // What each person sees: a hidden layer, their own colour for a shared one.
  `CREATE TABLE IF NOT EXISTS cal_prefs (account_id INT NOT NULL REFERENCES mail_accounts (id) ON DELETE CASCADE, calendar_id INT NOT NULL REFERENCES cal_calendars (id) ON DELETE CASCADE, visible BOOLEAN NOT NULL DEFAULT true, color ${V(9)}, PRIMARY KEY (account_id, calendar_id))`,
  `CREATE TABLE IF NOT EXISTS cal_settings (account_id INT PRIMARY KEY REFERENCES mail_accounts (id) ON DELETE CASCADE, timezone VARCHAR(60) NOT NULL DEFAULT 'Africa/Casablanca', week_start INT NOT NULL DEFAULT 1, default_view VARCHAR(10) NOT NULL DEFAULT 'week', default_duration INT NOT NULL DEFAULT 60, reminders TEXT NOT NULL DEFAULT '[{"minutes":10,"method":"popup"}]', work_start VARCHAR(5) NOT NULL DEFAULT '09:00', work_end VARCHAR(5) NOT NULL DEFAULT '18:00', video_link ${V(500)}, updated_at ${TS})`,
  // start_wall / end_wall: local time in "timezone" (all-day events: dates, end excluded). start_at / end_at: the same in UTC.
  // series_end: last instant a repeating event can reach (NULL = no end). A changed occurrence is a row with recurring_id + original_start.
  `CREATE TABLE IF NOT EXISTS cal_events (id SERIAL PRIMARY KEY, uid VARCHAR(255) NOT NULL, calendar_id INT NOT NULL REFERENCES cal_calendars (id) ON DELETE CASCADE, account_id INT NULL REFERENCES mail_accounts (id) ON DELETE CASCADE, title VARCHAR(255) NOT NULL, description TEXT, location ${V(500)}, video_url ${V(500)}, start_wall VARCHAR(19) NOT NULL, end_wall VARCHAR(19) NOT NULL, timezone VARCHAR(60) NOT NULL DEFAULT 'Africa/Casablanca', start_at TIMESTAMP(0) NOT NULL, end_at TIMESTAMP(0) NOT NULL, all_day BOOLEAN NOT NULL DEFAULT false, rrule VARCHAR(300) NULL, exdates TEXT NOT NULL DEFAULT '[]', series_end TIMESTAMP(0) NULL, recurring_id INT NULL REFERENCES cal_events (id) ON DELETE CASCADE, original_start VARCHAR(19) NULL, kind VARCHAR(12) NOT NULL DEFAULT 'event', done BOOLEAN NOT NULL DEFAULT false, busy BOOLEAN NOT NULL DEFAULT true, is_private BOOLEAN NOT NULL DEFAULT false, status VARCHAR(12) NOT NULL DEFAULT 'confirmed', color ${V(9)}, reminders TEXT NOT NULL DEFAULT '[]', client_id INT NULL, source VARCHAR(12) NOT NULL DEFAULT 'manual', source_message_id INT NULL, sequence INT NOT NULL DEFAULT 0, created_at ${TS}, updated_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_cal_events_calendar ON cal_events (calendar_id, start_at)`,
  `CREATE INDEX IF NOT EXISTS idx_cal_events_account ON cal_events (account_id, start_at)`,
  `CREATE INDEX IF NOT EXISTS idx_cal_events_uid ON cal_events (calendar_id, uid)`,
  `CREATE INDEX IF NOT EXISTS idx_cal_events_client ON cal_events (client_id) WHERE client_id IS NOT NULL`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_cal_events_occurrence ON cal_events (recurring_id, original_start) WHERE recurring_id IS NOT NULL`,
  // Guests. status: pending | accepted | declined | tentative. token opens the public answer page.
  `CREATE TABLE IF NOT EXISTS cal_attendees (id SERIAL PRIMARY KEY, event_id INT NOT NULL REFERENCES cal_events (id) ON DELETE CASCADE, email VARCHAR(190) NOT NULL, name ${V(190)}, status VARCHAR(10) NOT NULL DEFAULT 'pending', comment ${V(500)}, token VARCHAR(64) NOT NULL UNIQUE, invited_at TIMESTAMP(0) NULL, responded_at TIMESTAMP(0) NULL, created_at ${TS}, UNIQUE (event_id, email))`,
  `CREATE INDEX IF NOT EXISTS idx_cal_attendees_email ON cal_attendees (email)`,
  // Rooms and equipment that can be reserved with an event.
  `CREATE TABLE IF NOT EXISTS cal_resources (id SERIAL PRIMARY KEY, name VARCHAR(120) NOT NULL, kind VARCHAR(12) NOT NULL DEFAULT 'room', capacity INT NOT NULL DEFAULT 0, location ${V(255)}, active BOOLEAN NOT NULL DEFAULT true, sort INT NOT NULL DEFAULT 0, created_at ${TS})`,
  `CREATE TABLE IF NOT EXISTS cal_event_resources (event_id INT NOT NULL REFERENCES cal_events (id) ON DELETE CASCADE, resource_id INT NOT NULL REFERENCES cal_resources (id) ON DELETE CASCADE, PRIMARY KEY (event_id, resource_id))`,
  `CREATE INDEX IF NOT EXISTS idx_cal_event_resources ON cal_event_resources (resource_id)`,
  // Booking links: /book/<slug>. availability: { "1": [["09:00","12:00"]], ... } by ISO weekday (1 = Monday), in "timezone".
  `CREATE TABLE IF NOT EXISTS cal_booking_pages (id SERIAL PRIMARY KEY, account_id INT NOT NULL REFERENCES mail_accounts (id) ON DELETE CASCADE, calendar_id INT NULL REFERENCES cal_calendars (id) ON DELETE SET NULL, slug VARCHAR(80) NOT NULL UNIQUE, title VARCHAR(160) NOT NULL, description TEXT, duration INT NOT NULL DEFAULT 30, buffer_before INT NOT NULL DEFAULT 0, buffer_after INT NOT NULL DEFAULT 0, min_notice INT NOT NULL DEFAULT 240, max_days INT NOT NULL DEFAULT 60, daily_limit INT NOT NULL DEFAULT 0, timezone VARCHAR(60) NOT NULL DEFAULT 'Africa/Casablanca', availability TEXT NOT NULL DEFAULT '{}', skip_holidays ${V(2)}, location_type VARCHAR(10) NOT NULL DEFAULT 'video', location ${V(500)}, active BOOLEAN NOT NULL DEFAULT true, created_at ${TS}, updated_at ${TS})`,
  `CREATE TABLE IF NOT EXISTS cal_bookings (id SERIAL PRIMARY KEY, page_id INT NULL REFERENCES cal_booking_pages (id) ON DELETE SET NULL, event_id INT NOT NULL REFERENCES cal_events (id) ON DELETE CASCADE, token VARCHAR(64) NOT NULL UNIQUE, name VARCHAR(190) NOT NULL, email VARCHAR(190) NOT NULL, phone ${V(60)}, company ${V(190)}, notes TEXT, lang VARCHAR(2) NOT NULL DEFAULT 'fr', timezone VARCHAR(60) NOT NULL DEFAULT 'Africa/Casablanca', status VARCHAR(12) NOT NULL DEFAULT 'confirmed', ip ${V(45)}, created_at ${TS}, updated_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_cal_bookings_event ON cal_bookings (event_id)`,
  // The Google account of the team (one row, tokens encrypted) and its events that carry a Meet link, see google.js.
  ...addCols('cal_calendars', [`google_id ${V(255)}`]),
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_cal_calendars_google ON cal_calendars (google_id) WHERE kind = 'google'`,
  `CREATE TABLE IF NOT EXISTS cal_google (id INT PRIMARY KEY CHECK (id = 1), account_id INT NULL REFERENCES mail_accounts (id) ON DELETE SET NULL, email VARCHAR(255) NOT NULL, refresh_token TEXT NOT NULL, access_token TEXT, expires_at BIGINT NOT NULL DEFAULT 0, error ${V(60)}, connected_at ${TS})`,
  `CREATE TABLE IF NOT EXISTS cal_google_events (google_event_id VARCHAR(1024) PRIMARY KEY, event_id INT NULL REFERENCES cal_events (id) ON DELETE SET NULL, meet_url VARCHAR(500) NOT NULL, hash VARCHAR(32) NOT NULL, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_cal_google_events_event ON cal_google_events (event_id)`,
  // One row per e-mail reminder already sent (occurrence = UTC start).
  `CREATE TABLE IF NOT EXISTS cal_reminders_sent (event_id INT NOT NULL REFERENCES cal_events (id) ON DELETE CASCADE, occurrence TIMESTAMP(0) NOT NULL, minutes INT NOT NULL, recipient VARCHAR(190) NOT NULL, sent_at ${TS}, PRIMARY KEY (event_id, occurrence, minutes, recipient))`,
  // "Something was added to the calendar" (kind: added | changed), for every mailbox (team-notices.js), and the last one each mailbox has seen.
  `CREATE TABLE IF NOT EXISTS team_notices (id SERIAL PRIMARY KEY, event_id INT NOT NULL UNIQUE REFERENCES cal_events (id) ON DELETE CASCADE, actor_id INT NULL REFERENCES mail_accounts (id) ON DELETE SET NULL, actor_name ${V(190)}, created_at ${TS})`,
  ...addCols('team_notices', [`kind VARCHAR(10) NOT NULL DEFAULT 'added'`]),
  // Tasks of the whole team, with a checklist: who does what (calendar-store.js).
  ...addCols('cal_events', ['team BOOLEAN NOT NULL DEFAULT false']),
  // Mailboxes a team task is for; empty: everyone. Nobody else sees it, except administrators.
  ...addCols('cal_events', [`people INT[] NOT NULL DEFAULT '{}'`]),
  // The organiser, when they have no mailbox of their own and the event goes out from the shared one.
  ...addCols('cal_events', [`host_name ${V(190)}`]),
  `CREATE INDEX IF NOT EXISTS idx_cal_events_team ON cal_events (start_at) WHERE team`,
  `CREATE TABLE IF NOT EXISTS cal_checklist (id SERIAL PRIMARY KEY, event_id INT NOT NULL REFERENCES cal_events (id) ON DELETE CASCADE, text VARCHAR(300) NOT NULL, assignee_id INT NULL REFERENCES mail_accounts (id) ON DELETE SET NULL, done BOOLEAN NOT NULL DEFAULT false, done_by ${V(190)}, sort INT NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS idx_cal_checklist_event ON cal_checklist (event_id, sort)`,
  `CREATE TABLE IF NOT EXISTS team_notices_seen (account_id INT PRIMARY KEY REFERENCES mail_accounts (id) ON DELETE CASCADE, notice_id INT NOT NULL DEFAULT 0)`,
];

/* ------------------------------------------------------------ client files: RC details, shared card, form filled by the client */
export const CLIENT_FILES_DDL = [
  ...addCols('biz_clients', [`legal_form ${V(60)}`, `capital ${V(60)}`, `rc_court ${V(120)}`, `tp_number ${V(40)}`, `cnss_number ${V(40)}`, `activity ${V(255)}`, 'card_token VARCHAR(64) NULL', `vat_number ${V(40)}`, `site_number ${V(40)}`, `website ${V(190)}`]),
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_biz_clients_card ON biz_clients (card_token)`,
  // status: open | submitted (to be checked by the team) | done. data: what the client sent (JSON), erased once saved.
  `CREATE TABLE IF NOT EXISTS biz_client_forms (id SERIAL PRIMARY KEY, token VARCHAR(64) NOT NULL UNIQUE, client_id INT NULL REFERENCES biz_clients (id) ON DELETE CASCADE, label ${V(190)}, lang VARCHAR(5) NOT NULL DEFAULT 'fr', status VARCHAR(12) NOT NULL DEFAULT 'open', data TEXT, created_by INT NULL, created_at ${TS}, expires_at TIMESTAMP(0) NOT NULL, submitted_at TIMESTAMP(0) NULL)`,
];

/* ------------------------------------------------------------ accounting (accounting.js) */
export const ACCOUNTING_DDL = [
  // Settings of the books (one row). Kept out of "settings": that table is open to the website roles.
  `CREATE TABLE IF NOT EXISTS acc_state (id INT PRIMARY KEY, data TEXT)`,
  // posted: closed for good, numbered. draft: typed by the accountant in a month still open. src = document behind the entry ('' = by hand).
  `CREATE TABLE IF NOT EXISTS acc_entries (id SERIAL PRIMARY KEY, journal VARCHAR(4) NOT NULL, date DATE NOT NULL, number VARCHAR(30) NULL UNIQUE, ref ${V(120)}, label ${V(255)}, src ${V(80)}, link ${V(255)}, lines TEXT NOT NULL, status VARCHAR(8) NOT NULL DEFAULT 'draft', created_by INT NULL, created_at ${TS}, updated_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_acc_entries_date ON acc_entries (date)`,
  // Accountant's choices for one expense or document (key: exp:<id> | doc:<id>).
  `CREATE TABLE IF NOT EXISTS acc_overrides ("key" VARCHAR(40) PRIMARY KEY, account ${V(12)}, vat BOOLEAN NULL, updated_at ${TS})`,
  // VAT returns already declared, with the lines they were made of.
  `CREATE TABLE IF NOT EXISTS acc_vat_returns (id SERIAL PRIMARY KEY, period VARCHAR(7) NOT NULL UNIQUE, data TEXT NOT NULL, due ${MONEY}, credit ${MONEY}, entry_id INT NULL, payment_id INT NULL, created_by INT NULL, created_at ${TS})`,
  // When and how an expense was paid. biz_expenses.paid_amount stays the total; what it holds above these rows was paid on the expense's date.
  `CREATE TABLE IF NOT EXISTS biz_expense_payments (id SERIAL PRIMARY KEY, expense_id INT NOT NULL REFERENCES biz_expenses (id) ON DELETE CASCADE, date DATE NOT NULL, amount ${MONEY}, method ${V(30)}, created_by INT NULL, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_biz_expense_payments ON biz_expense_payments (expense_id)`,
  // What the accountant adds to a year or a month. kind: liasse (period = year), dts (yearly salary statement), bank (month: balance of the statement, entries found on it).
  `CREATE TABLE IF NOT EXISTS acc_filings (kind VARCHAR(12) NOT NULL, period VARCHAR(7) NOT NULL, data TEXT NOT NULL, updated_at ${TS}, PRIMARY KEY (kind, period))`,
  // Payments to the CNSS and the tax office. kind: cnss | ir (period = month of the salaries), is_advance | is (period = year).
  `CREATE TABLE IF NOT EXISTS acc_state_payments (id SERIAL PRIMARY KEY, kind VARCHAR(12) NOT NULL, period VARCHAR(7) NOT NULL, date DATE NOT NULL, amount ${MONEY}, penalty ${MONEY}, reference ${V(80)}, entry_id INT NULL, created_by INT NULL, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_acc_state_payments ON acc_state_payments (kind, period)`,
  ...addCols('biz_suppliers', [`if_number ${V(40)}`]), // tax number, asked for in the VAT deduction statement
];

/* ------------------------------------------------------------ CRM: contacts, deals (affaires), activities and follow-ups (crm*.js) */
export const CRM_DDL = [
  // key: stages the quotes and bookings move a deal to ("quote", "won", "lost"…); empty for the ones added by the team. tone: colour of the column.
  `CREATE TABLE IF NOT EXISTS crm_stages (id SERIAL PRIMARY KEY, key ${V(20)}, name VARCHAR(80) NOT NULL, kind VARCHAR(5) NOT NULL DEFAULT 'open' CHECK (kind IN ('open', 'won', 'lost')), probability INT NOT NULL DEFAULT 50 CHECK (probability BETWEEN 0 AND 100), tone VARCHAR(10) NOT NULL DEFAULT 'blue', sort INT NOT NULL DEFAULT 0)`,
  // email_key / phone_key: see promo.js. client_id: the client file, once the person is invoiced. status: lead | qualified | client | inactive.
  `CREATE TABLE IF NOT EXISTS crm_contacts (id SERIAL PRIMARY KEY, name ${V(190)}, email ${V(190)}, email_key ${V(190)}, phone ${V(60)}, phone_key ${V(20)}, company ${V(190)}, job_title ${V(120)}, city ${V(120)}, lang VARCHAR(5) NOT NULL DEFAULT 'fr', source ${V(30)}, status VARCHAR(12) NOT NULL DEFAULT 'lead', notes TEXT, client_id INT NULL REFERENCES biz_clients (id) ON DELETE SET NULL, owner_id INT NULL, last_at ${TS}, created_by INT NULL, created_at ${TS}, updated_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_crm_contacts_email ON crm_contacts (email_key) WHERE email_key <> ''`,
  `CREATE INDEX IF NOT EXISTS idx_crm_contacts_phone ON crm_contacts (phone_key) WHERE phone_key <> ''`,
  `CREATE INDEX IF NOT EXISTS idx_crm_contacts_client ON crm_contacts (client_id) WHERE client_id IS NOT NULL`,
  // What already became a contact or a deal: client | lead | message | order | chat (contacts), request | booking | quote (deals), with the id in its own table.
  // The row stays when the contact is deleted, so that a deleted person does not come back by itself.
  `CREATE TABLE IF NOT EXISTS crm_imports (source VARCHAR(10) NOT NULL, ref_id INT NOT NULL, contact_id INT NULL REFERENCES crm_contacts (id) ON DELETE SET NULL, created_at ${TS}, PRIMARY KEY (source, ref_id))`,
  `CREATE INDEX IF NOT EXISTS idx_crm_imports_contact ON crm_imports (contact_id)`,
  // quote_status / order_status: last status seen, so that only a change moves the deal. With a quote, the amount is the one of the quote.
  `CREATE TABLE IF NOT EXISTS crm_deals (id SERIAL PRIMARY KEY, title VARCHAR(190) NOT NULL, contact_id INT NULL REFERENCES crm_contacts (id) ON DELETE SET NULL, client_id INT NULL REFERENCES biz_clients (id) ON DELETE SET NULL, stage_id INT NOT NULL REFERENCES crm_stages (id), amount ${MONEY}, currency VARCHAR(3) NOT NULL DEFAULT 'MAD', fx_rate NUMERIC(14,6) NOT NULL DEFAULT 1, expected_on DATE NULL, owner_id INT NULL, source ${V(30)}, service ${V(190)}, description TEXT, lost_reason ${V(190)}, quote_id INT NULL, quote_status ${V(20)}, order_id INT NULL, order_status ${V(12)}, stage_at ${TS}, closed_at TIMESTAMP(0) NULL, created_by INT NULL, created_at ${TS}, updated_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_crm_deals_stage ON crm_deals (stage_id)`,
  `CREATE INDEX IF NOT EXISTS idx_crm_deals_contact ON crm_deals (contact_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_crm_deals_quote ON crm_deals (quote_id) WHERE quote_id IS NOT NULL`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_crm_deals_order ON crm_deals (order_id) WHERE order_id IS NOT NULL`,
  // type: note | call | email | whatsapp | meeting | task (a follow-up: due_on, done_at) | stage (the deal moved, written by the system).
  `CREATE TABLE IF NOT EXISTS crm_activities (id SERIAL PRIMARY KEY, type VARCHAR(10) NOT NULL, contact_id INT NULL REFERENCES crm_contacts (id) ON DELETE CASCADE, deal_id INT NULL REFERENCES crm_deals (id) ON DELETE CASCADE, title ${V(255)}, body TEXT, due_on DATE NULL, due_time ${V(5)}, done_at TIMESTAMP(0) NULL, assignee_id INT NULL, user_id INT NULL, user_name ${V(120)}, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_crm_activities_contact ON crm_activities (contact_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_crm_activities_deal ON crm_activities (deal_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_crm_activities_due ON crm_activities (due_on) WHERE type = 'task' AND done_at IS NULL`,
];

/** Social networks (social.js). Times are UTC milliseconds; tokens are encrypted. */
export const SOCIAL_DDL = [
  `CREATE TABLE IF NOT EXISTS social_accounts (id SERIAL PRIMARY KEY, network VARCHAR(20) NOT NULL, external_id VARCHAR(190) NOT NULL, name ${V(190)}, handle ${V(190)}, avatar TEXT NOT NULL DEFAULT '', followers INT NULL, token TEXT NOT NULL, refresh_token TEXT NOT NULL DEFAULT '', expires_at BIGINT NOT NULL DEFAULT 0, status VARCHAR(20) NOT NULL DEFAULT 'ok', connected_by ${V(120)}, connected_at ${TS}, stats_at BIGINT NOT NULL DEFAULT 0, UNIQUE (network, external_id))`,
  `CREATE TABLE IF NOT EXISTS social_posts (id SERIAL PRIMARY KEY, title ${V(190)}, body TEXT NOT NULL DEFAULT '', media TEXT NOT NULL DEFAULT '[]', status VARCHAR(20) NOT NULL DEFAULT 'draft', scheduled_at BIGINT NULL, published_at BIGINT NULL, author_id INT NULL REFERENCES users (id) ON DELETE SET NULL, author_name ${V(120)}, created_at ${TS}, updated_at ${TS})`,
  `ALTER TABLE social_posts ADD COLUMN IF NOT EXISTS options TEXT NOT NULL DEFAULT '{}'`,
  `CREATE TABLE IF NOT EXISTS social_hashtag_groups (id SERIAL PRIMARY KEY, name VARCHAR(60) NOT NULL UNIQUE, hashtags TEXT NOT NULL DEFAULT '[]', created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_social_posts_due ON social_posts (status, scheduled_at)`,
  `CREATE TABLE IF NOT EXISTS social_targets (id SERIAL PRIMARY KEY, post_id INT NOT NULL REFERENCES social_posts (id) ON DELETE CASCADE, account_id INT NULL REFERENCES social_accounts (id) ON DELETE SET NULL, network VARCHAR(20) NOT NULL, account_name ${V(190)}, status VARCHAR(20) NOT NULL DEFAULT 'waiting', step TEXT NOT NULL DEFAULT '{}', attempts INT NOT NULL DEFAULT 0, claimed_at BIGINT NOT NULL DEFAULT 0, next_at BIGINT NOT NULL DEFAULT 0, external_id ${V(190)}, permalink ${V(500)}, error ${V(500)}, likes INT NULL, comments INT NULL, shares INT NULL, views BIGINT NULL, stats_at BIGINT NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS idx_social_targets_post ON social_targets (post_id)`,
  // What a network answered in the browser, until the app that opened it asks. `id`: hash of the request.
  `CREATE TABLE IF NOT EXISTS social_answers (id VARCHAR(64) PRIMARY KEY, answer TEXT NOT NULL, at BIGINT NOT NULL)`,
  // The clients PSIPROD publishes for. An account or a post without one is PSIPROD's own.
  `CREATE TABLE IF NOT EXISTS social_clients (id SERIAL PRIMARY KEY, name VARCHAR(120) NOT NULL UNIQUE, created_at ${TS})`,
  `ALTER TABLE social_accounts ADD COLUMN IF NOT EXISTS client_id INT NULL REFERENCES social_clients (id) ON DELETE RESTRICT`,
  `ALTER TABLE social_posts ADD COLUMN IF NOT EXISTS client_id INT NULL REFERENCES social_clients (id) ON DELETE CASCADE`,
];

/** Chat between colleagues (team-chat.js). `person`: "u<id>" of an admin user or "m<id>" of a mailbox. `rev` grows with each change of a message. */
export const TEAM_CHAT_DDL = [
  `CREATE SEQUENCE IF NOT EXISTS team_chat_rev`,
  `CREATE TABLE IF NOT EXISTS team_chat_rooms (id SERIAL PRIMARY KEY, kind VARCHAR(10) NOT NULL, name ${V(60)}, about ${V(200)}, main BOOLEAN NOT NULL DEFAULT false, pair VARCHAR(30) NULL UNIQUE, created_by ${V(12)}, at BIGINT NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS team_chat_files (id SERIAL PRIMARY KEY, name VARCHAR(190) NOT NULL, mime VARCHAR(80) NOT NULL, size INT NOT NULL, seconds INT NOT NULL DEFAULT 0, data BYTEA NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS team_chat_messages (id SERIAL PRIMARY KEY, room_id INT NOT NULL REFERENCES team_chat_rooms (id) ON DELETE CASCADE, person VARCHAR(12) NOT NULL, body TEXT NOT NULL DEFAULT '', parent_id INT NULL REFERENCES team_chat_messages (id) ON DELETE CASCADE, file_id INT NULL REFERENCES team_chat_files (id) ON DELETE SET NULL, at BIGINT NOT NULL, rev BIGINT NOT NULL, edited BOOLEAN NOT NULL DEFAULT false, deleted BOOLEAN NOT NULL DEFAULT false)`,
  `CREATE INDEX IF NOT EXISTS idx_team_chat_messages_room ON team_chat_messages (room_id, id)`,
  `CREATE INDEX IF NOT EXISTS idx_team_chat_messages_rev ON team_chat_messages (room_id, rev)`,
  `CREATE INDEX IF NOT EXISTS idx_team_chat_messages_parent ON team_chat_messages (parent_id) WHERE parent_id IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS team_chat_members (room_id INT NOT NULL REFERENCES team_chat_rooms (id) ON DELETE CASCADE, person VARCHAR(12) NOT NULL, last_read INT NOT NULL DEFAULT 0, muted BOOLEAN NOT NULL DEFAULT false, PRIMARY KEY (room_id, person))`,
  `CREATE TABLE IF NOT EXISTS team_chat_reactions (id SERIAL PRIMARY KEY, message_id INT NOT NULL REFERENCES team_chat_messages (id) ON DELETE CASCADE, person VARCHAR(12) NOT NULL, emoji VARCHAR(40) NOT NULL, UNIQUE (message_id, person, emoji))`,
  `CREATE TABLE IF NOT EXISTS team_chat_seen (person VARCHAR(12) PRIMARY KEY, at BIGINT NOT NULL, room_id INT NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS team_chat_links (account_id INT PRIMARY KEY REFERENCES mail_accounts (id) ON DELETE CASCADE, user_id INT NOT NULL REFERENCES users (id) ON DELETE CASCADE)`,
  ...addCols('team_chat_messages', [
    'quote_id INT NULL REFERENCES team_chat_messages (id) ON DELETE SET NULL',
    'forwarded BOOLEAN NOT NULL DEFAULT false',
    'pinned_at BIGINT NOT NULL DEFAULT 0',
  ]),
  // Files over the limit of a request are in the object storage: `store` is their key, `data` is then empty.
  ...addCols('team_chat_files', [`store ${V(120)}`]),
  // `cleared`: last message of a conversation this person has deleted for themselves. `marked`: put back to "unread" by hand.
  ...addCols('team_chat_members', ['cleared INT NOT NULL DEFAULT 0', 'archived BOOLEAN NOT NULL DEFAULT false', 'pinned_at BIGINT NOT NULL DEFAULT 0', 'marked BOOLEAN NOT NULL DEFAULT false']),
  ...addCols('team_chat_seen', ['typing BIGINT NOT NULL DEFAULT 0']),
  `CREATE TABLE IF NOT EXISTS team_chat_marks (message_id INT NOT NULL REFERENCES team_chat_messages (id) ON DELETE CASCADE, person VARCHAR(12) NOT NULL, starred BIGINT NOT NULL DEFAULT 0, hidden BOOLEAN NOT NULL DEFAULT false, PRIMARY KEY (message_id, person))`,
  `CREATE INDEX IF NOT EXISTS idx_team_chat_messages_file ON team_chat_messages (file_id) WHERE file_id IS NOT NULL`,
  // Calls (team-calls.js), each with its line in the conversation. "people": who took part; "asked": when the room was last asked.
  `CREATE TABLE IF NOT EXISTS team_chat_calls (id SERIAL PRIMARY KEY, code VARCHAR(12) NOT NULL, room_id INT NOT NULL REFERENCES team_chat_rooms (id) ON DELETE CASCADE, message_id INT NOT NULL UNIQUE REFERENCES team_chat_messages (id) ON DELETE CASCADE, caller VARCHAR(12) NOT NULL, video BOOLEAN NOT NULL DEFAULT false, status VARCHAR(10) NOT NULL DEFAULT 'ringing', people TEXT[] NOT NULL DEFAULT '{}', declined TEXT[] NOT NULL DEFAULT '{}', at BIGINT NOT NULL, answered_at BIGINT NOT NULL DEFAULT 0, ended_at BIGINT NOT NULL DEFAULT 0, asked BIGINT NOT NULL DEFAULT 0)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_team_chat_calls_open ON team_chat_calls (room_id) WHERE status IN ('ringing', 'live')`,
];

/** PSIPROD Meet (meet.js). Meetings of the calendar have no row in meet_rooms: their event has the link. Times in ms. */
export const MEET_DDL = [
  `CREATE TABLE IF NOT EXISTS meet_rooms (code VARCHAR(12) PRIMARY KEY, title ${V(200)}, kind VARCHAR(10) NOT NULL DEFAULT 'meeting', host_key ${V(12)}, host_name ${V(190)}, people TEXT[] NOT NULL DEFAULT '{}', audio_only BOOLEAN NOT NULL DEFAULT false, created_at BIGINT NOT NULL)`,
  // When somebody of the team last went into a room, to fetch what was said there.
  `CREATE TABLE IF NOT EXISTS meet_visits (code VARCHAR(12) NOT NULL, person VARCHAR(12) NOT NULL, at BIGINT NOT NULL, PRIMARY KEY (code, person))`,
  // "keys": the team members who may read it. "points": the report by language, as JSON. "said": number of sentences and messages.
  `CREATE TABLE IF NOT EXISTS meet_reports (id SERIAL PRIMARY KEY, code VARCHAR(12) NOT NULL, session BIGINT NOT NULL, title ${V(200)}, host_name ${V(190)}, keys TEXT[] NOT NULL DEFAULT '{}', people TEXT NOT NULL, lines TEXT NOT NULL, chat TEXT NOT NULL, said INT NOT NULL DEFAULT 0, points TEXT NOT NULL DEFAULT '{}', ended_at BIGINT NOT NULL DEFAULT 0, UNIQUE (code, session))`,
  `CREATE INDEX IF NOT EXISTS idx_cal_events_video ON cal_events (video_url) WHERE video_url <> ''`,
];

export const EXTRA_DDL = [...BUSINESS_DDL, ...CLIENT_FILES_DDL, ...CAREERS_DDL, ...MARKETING_DDL, ...TEAM_DDL, ...CHAT_DDL, ...TICKETS_DDL, ...SECURITY_DDL, ...VIDEOS_DDL, ...CONTRACTS_HR_DDL, ...SEO_META_DDL, ...LANDING_DDL, ...QR_DDL, ...VERIFY_DDL, ...ASSISTANT_DDL, ...MAIL_DDL, ...PUSH_DDL, ...CALENDAR_DDL, ...PROMO_DDL, ...ACCOUNTING_DDL, ...CRM_DDL, ...SOCIAL_DDL, ...TEAM_CHAT_DDL, ...MEET_DDL];

/** Texts of the offer popup, for a first booking. {off} is the discount set in /admin/popup. */
const POPUP_COPY = {
  en: {
    title: '{off} off for new clients',
    text: 'Is this your first project with PSIPROD? Leave your e-mail address and get your {off} code right away. Enter it when you book a service: you receive your quote by e-mail with the discount already applied.',
    button: 'Get my code',
  },
  fr: {
    title: '{off} de réduction pour les nouveaux clients',
    text: 'C’est votre premier projet avec PSIPROD ? Laissez votre adresse e-mail et recevez tout de suite votre code de {off}. Saisissez-le en réservant un service : vous recevez votre devis par e-mail, réduction déjà déduite.',
    button: 'Recevoir mon code',
  },
  ar: {
    title: 'خصم {off} للعملاء الجدد',
    text: 'هل هذا أول مشروع لك مع PSIPROD؟ اترك بريدك الإلكتروني واحصل فوراً على رمز خصم {off}. أدخله عند حجز خدمة، وستتوصل بعرض السعر عبر البريد الإلكتروني مع احتساب الخصم.',
    button: 'احصل على الرمز',
  },
};

/** Adds articles whose slug is still free. @param {import('pg').PoolClient} c @param {import('./seed-blog-seo.js').SeoPost[]} posts */
async function insertSeoPosts(c, posts) {
  const services = new Map((await c.query('SELECT id, slug FROM services')).rows.map((r) => [r.slug, r.id]));
  const langs = /** @type {const} */ (['en', 'fr', 'ar']);
  const fields = /** @type {const} */ (['title', 'excerpt', 'body', 'seo_title', 'seo_description', 'seo_keywords']);
  const cols = ['slug', 'service_id', 'cover', 'published_at', 'author', 'tags', 'featured', 'sort', 'active', ...fields.flatMap((f) => langs.map((l) => `${f}_${l}`))];
  const sql = `INSERT INTO posts (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) ON CONFLICT (slug) DO NOTHING`;
  for (const p of posts) {
    const texts = fields.flatMap((f) => langs.map((l) => p[l][f]));
    await c.query(sql, [p.slug, services.get(p.service) ?? null, p.cover, p.published_at, p.author, p.tags, p.featured, 0, true, ...texts]);
  }
}

/**
 * One-time data changes, run once each (recorded in meta as data_migration_<id>), after EXTRA_DDL.
 * They must only touch rows that still hold the shipped defaults, never content edited in /admin.
 * @type {Array<{ id: string, run: (c: import('pg').PoolClient) => Promise<void> }>}
 */
export const DATA_MIGRATIONS = [
  {
    // Client & partner logos ship as SVG (vector) instead of PNG.
    id: 'client_logos_svg',
    run: async (c) => {
      await c.query(`UPDATE clients SET logo = regexp_replace(logo, '\\.png$', '.svg') WHERE logo ~ '^/media/clients/[a-z0-9-]+\\.png$'`);
    },
  },
  {
    // Team page: the founder belongs to "Creative direction" (only if nobody set a department yet).
    id: 'team_founder_department',
    run: async (c) => {
      await c.query(`UPDATE team SET department = 'direction', featured = true WHERE name = 'Samad Benbou' AND department = ''`);
    },
  },
  {
    // History: an icon for each of the first years (only where none is set yet).
    id: 'milestones_icons',
    run: async (c) => {
      const icons = { 2018: 'music', 2019: 'motion', 2020: 'web', 2021: 'stage', 2022: 'globe', 2023: 'award', 2024: 'campaign', 2025: 'star', 2026: 'place' };
      for (const [year, icon] of Object.entries(icons)) await c.query(`UPDATE milestones SET icon = $2 WHERE year = $1 AND icon = ''`, [year, icon]);
    },
  },
  {
    // A draft job offer (not published) that shows HR how an opening is written. Only on an empty jobs table.
    id: 'jobs_draft_example',
    run: async (c) => {
      if (Number((await c.query('SELECT COUNT(*) AS n FROM jobs')).rows[0].n) > 0) return;
      await c.query(
        `INSERT INTO jobs (slug, title_en, title_fr, title_ar, department, city, location_type, contract, experience, summary_en, summary_fr, summary_ar,
          body_en, body_fr, body_ar, requirements_en, requirements_fr, requirements_ar, benefits_en, benefits_fr, benefits_ar, active, sort)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,false,1)`,
        [
          '3d-motion-designer',
          '3D & Motion Designer',
          'Motion designer 3D',
          'مصمم موشن ثلاثي الأبعاد',
          '3d',
          'Casablanca',
          'onsite',
          'cdi',
          '2+ years',
          'Join the studio to design 3D visuals, product animations and motion content for brands, events and campaigns.',
          'Rejoignez le studio pour concevoir des visuels 3D, des animations produit et des contenus motion pour des marques, des événements et des campagnes.',
          'انضم إلى الاستوديو لتصميم مرئيات ثلاثية الأبعاد ورسوم متحركة للمنتجات ومحتوى موشن للعلامات التجارية والفعاليات والحملات.',
          '## The role\nYou work with our creative director, designers and filmmakers from the first sketch to the final render.\n\n## What you will do\n- Model, light and render products, stands and scenes\n- Animate logos, products and social media content\n- Prepare files for print, screens and event production',
          "## Le poste\nVous travaillez avec notre directeur de création, nos designers et nos réalisateurs, du premier croquis au rendu final.\n\n## Vos missions\n- Modéliser, éclairer et rendre des produits, des stands et des scènes\n- Animer des logos, des produits et des contenus pour les réseaux sociaux\n- Préparer les fichiers pour l'impression, les écrans et la production événementielle",
          '## الوظيفة\nتعمل مع مديرنا الإبداعي والمصممين وصناع الأفلام من الرسم الأول حتى الإخراج النهائي.\n\n## مهامك\n- نمذجة وإضاءة وإخراج المنتجات والأجنحة والمشاهد\n- تحريك الشعارات والمنتجات ومحتوى وسائل التواصل الاجتماعي\n- تجهيز الملفات للطباعة والشاشات وإنتاج الفعاليات',
          '- Cinema 4D, Blender or 3ds Max\n- Adobe After Effects and Photoshop\n- A portfolio showing 3D and motion work',
          '- Cinema 4D, Blender ou 3ds Max\n- Adobe After Effects et Photoshop\n- Un portfolio de travaux 3D et motion',
          '- Cinema 4D أو Blender أو 3ds Max\n- Adobe After Effects وPhotoshop\n- ملف أعمال يعرض أعمالاً ثلاثية الأبعاد وموشن',
          '- Varied projects for brands, events and productions\n- A creative team in the centre of Casablanca',
          '- Des projets variés pour des marques, des événements et des productions\n- Une équipe créative au centre de Casablanca',
          '- مشاريع متنوعة للعلامات التجارية والفعاليات والإنتاجات\n- فريق إبداعي في وسط الدار البيضاء',
        ],
      );
    },
  },
  {
    // General questions answered by the website chat assistant (edited afterwards in /admin/faqs).
    id: 'faqs_seed',
    run: async (c) => {
      const n = Number((await c.query('SELECT COUNT(*) AS n FROM faqs')).rows[0].n);
      if (n > 0) return;
      for (const [i, f] of FAQ_SEED.entries()) {
        await c.query(
          `INSERT INTO faqs (category, keywords, link, question_en, question_fr, question_ar, answer_en, answer_fr, answer_ar, sort, active)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true)`,
          [f.category, f.keywords, f.link, f.question_en, f.question_fr, f.question_ar, f.answer_en, f.answer_fr, f.answer_ar, i + 1],
        );
      }
    },
  },
  {
    // Authenticity QR: a verification token for every document issued before the feature (drafts get theirs when issued).
    id: 'doc_verifications_backfill',
    run: async (c) => {
      const token = `translate(encode(decode(replace(gen_random_uuid()::text, '-', ''), 'hex'), 'base64'), '+/=', '-_')`;
      const missing = (/** @type {string} */ kind) => `NOT EXISTS (SELECT 1 FROM doc_verifications v WHERE v.kind = '${kind}' AND v.ref_id = t.id)`;
      await c.query(`INSERT INTO doc_verifications (token, kind, ref_id) SELECT ${token}, 'biz_document', t.id FROM biz_documents t WHERE t.status <> 'draft' AND ${missing('biz_document')}`);
      await c.query(`INSERT INTO doc_verifications (token, kind, ref_id) SELECT ${token}, 'contract', t.id FROM biz_contracts t WHERE t.status <> 'draft' AND ${missing('contract')}`);
      await c.query(`INSERT INTO doc_verifications (token, kind, ref_id) SELECT ${token}, 'hr_document', t.id FROM biz_hr_documents t WHERE ${missing('hr_document')}`);
    },
  },
  {
    // SEO blog articles for Moroccan searches (seed-blog-seo.js, docs/SEO-PLAN.md). Only slugs not taken yet are added.
    id: 'blog_seo_articles_morocco',
    run: async (c) => {
      const { default: posts } = await import('./seed-blog-seo.js');
      await insertSeoPosts(c, posts);
    },
  },
  {
    // Calendar: the shared "Client meetings" calendar, one default calendar per mailbox, and the events of the first webmail calendar.
    id: 'calendar_v1',
    run: async (c) => {
      await c.query(`INSERT INTO cal_calendars (account_id, name, color, kind) VALUES (NULL, 'Client meetings', '#ed2123', 'team') ON CONFLICT DO NOTHING`);
      await c.query(`INSERT INTO cal_calendars (account_id, name, color, kind, is_default) SELECT id, 'Calendar', '#6d4aff', 'personal', true FROM mail_accounts ON CONFLICT DO NOTHING`);
      const old = (await c.query('SELECT e.*, k.id AS cal FROM mail_calendar_events e JOIN cal_calendars k ON k.account_id = e.account_id AND k.is_default')).rows;
      const { DAY, dbTime, isTimeZone, isoWall, wallToUtc, wallMs } = await import('./calendar-time.js');
      for (const e of old) {
        const tz = isTimeZone(e.timezone) ? e.timezone : 'Africa/Casablanca';
        let start = String(e.start_time).replace(' ', 'T');
        let end = String(e.end_time).replace(' ', 'T');
        if (e.all_day) {
          start = `${start.slice(0, 10)}T00:00:00`;
          end = isoWall(Math.max(wallMs(`${end.slice(0, 10)}T00:00:00`), wallMs(start) + DAY));
        }
        const at = (/** @type {string} */ w) => dbTime(e.all_day ? wallMs(w) : wallToUtc(w, tz));
        await c.query(
          `INSERT INTO cal_events (uid, calendar_id, account_id, title, description, start_wall, end_wall, timezone, start_at, end_at, series_end, all_day) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10,$11)`,
          [`mail-${e.id}@psiprod.com`, e.cal, e.account_id, e.title, e.description, start, end, tz, at(start), at(end), e.all_day],
        );
      }
    },
  },
  {
    // PSIPROD palette: personal calendars leave the first purple default for blue. Red stays for "Client meetings".
    id: 'calendar_default_color',
    run: async (c) => {
      await c.query(`UPDATE cal_calendars SET color = '#257de0' WHERE is_default AND kind = 'personal' AND color = '#6d4aff'`);
      await c.query(`ALTER TABLE cal_calendars ALTER COLUMN color SET DEFAULT '#257de0'`);
    },
  },
  {
    // Cookie banner settings move from settings.marketing to cookie_settings; its two buttons have new texts.
    // People who already subscribed to the newsletter become leads.
    id: 'promo_v1',
    run: async (c) => {
      await c.query(`UPDATE cookie_settings SET enabled = false WHERE EXISTS (SELECT 1 FROM settings WHERE "key" = 'marketing' AND value::jsonb ->> 'consent_banner' = 'false')`);
      await c.query(`DELETE FROM texts WHERE "key" IN ('cookies.accept', 'cookies.decline')`);
      const { emailKey } = await import('./promo.js');
      const subscribers = (await c.query('SELECT email, name, lang, source, status, ip, created_at FROM subscribers ORDER BY id')).rows;
      for (const s of subscribers) {
        await c.query(
          `INSERT INTO leads (email, email_key, name, lang, source, marketing_consent, consent_at, token, ip, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (email) DO NOTHING`,
          [s.email, emailKey(s.email), s.name, s.lang, s.source, s.status === 'subscribed', s.status === 'subscribed' ? s.created_at : null, crypto.randomBytes(24).toString('hex'), s.ip, s.created_at],
        );
      }
    },
  },
  {
    // Offer popup for new clients in EN / FR / AR: fills the empty fields and the trial words typed while testing it.
    id: 'popup_copy_new_clients',
    run: async (c) => {
      const copy = (await c.query('SELECT copy FROM popup_settings WHERE id = 1')).rows[0]?.copy || {};
      const trial = new Set(['', 'hey', 'tet', 'test']);
      for (const [lang, texts] of Object.entries(POPUP_COPY)) {
        copy[lang] = { ...copy[lang] };
        for (const [k, v] of Object.entries(texts)) if (trial.has(String(copy[lang][k] ?? '').trim().toLowerCase())) copy[lang][k] = v;
      }
      await c.query('UPDATE popup_settings SET copy = $1 WHERE id = 1', [JSON.stringify(copy)]);
    },
  },
  {
    // 15 seconds was too long for visitors to see the popup. A delay chosen by the team is kept.
    id: 'popup_delay_5s',
    run: (c) => c.query('UPDATE popup_settings SET delay_seconds = 5 WHERE id = 1 AND delay_seconds = 15'),
  },
  {
    // Landing pages for Marrakech, Google texts of the services (empty fields only) and home title with both cities (unless edited).
    id: 'seo_landing_marrakech',
    run: async (c) => {
      const { LANDING_PAGES, SERVICE_SEO } = await import('./seed-landing-pages.js');
      const langs = /** @type {const} */ (['fr', 'en', 'ar']);
      const services = new Map((await c.query('SELECT id, slug FROM services')).rows.map((r) => [r.slug, r.id]));
      const fields = /** @type {const} */ (['title', 'body', 'seo_title', 'seo_description', 'seo_keywords']);
      const cols = ['slug', 'service_id', 'cover', 'sort', 'active', ...fields.flatMap((f) => langs.map((l) => `${f}_${l}`))];
      const sort = Number((await c.query('SELECT COALESCE(MAX(sort), 0) AS n FROM pages')).rows[0].n);
      for (const [i, p] of LANDING_PAGES.entries()) {
        await c.query(
          `INSERT INTO pages (${cols.join(', ')}) VALUES (${cols.map((_, j) => `$${j + 1}`).join(', ')}) ON CONFLICT (slug) DO NOTHING`,
          [p.slug, services.get(p.service) ?? null, p.cover, sort + i + 1, true, ...fields.flatMap((f) => langs.map((l) => p[l][f]))],
        );
      }
      for (const [slug, seo] of Object.entries(SERVICE_SEO)) {
        for (const [i, l] of langs.entries()) {
          for (const f of /** @type {const} */ (['title', 'description', 'keywords'])) {
            await c.query(`UPDATE services SET seo_${f}_${l} = $1 WHERE slug = $2 AND COALESCE(seo_${f}_${l}, '') = ''`, [seo[f][i], slug]);
          }
        }
      }
      const home = /** @type {const} */ ([
        ['fr', 'PSIPROD — Agence de production média & création à Casablanca', 'Agence de production média à Casablanca et Marrakech | PSIPROD'],
        ['en', 'PSIPROD — Media Production & Creative Agency in Casablanca', 'Media Production Agency in Casablanca & Marrakech | PSIPROD'],
        ['ar', 'PSIPROD — وكالة إنتاج إعلامي وإبداعي في الدار البيضاء', 'وكالة إنتاج إعلامي في الدار البيضاء ومراكش | PSIPROD'],
      ]);
      for (const [l, before, after] of home) await c.query(`UPDATE texts SET ${l} = $1 WHERE "key" = 'meta.home.title' AND ${l} = $2`, [after, before]);
    },
  },
  {
    // The two sales directors, on the Team page and in the live chat. Photos are added in /admin/team.
    id: 'team_sales_directors',
    run: async (c) => {
      for (const name of ['Hamza Touareb', 'Youssef Jarroud']) {
        await c.query(
          `INSERT INTO team (name, role_en, role_fr, role_ar, department, sort)
           SELECT $1::text, 'Sales Director', 'Directeur commercial', 'المدير التجاري', 'sales', (SELECT COALESCE(MAX(sort), 0) + 1 FROM team)
           WHERE NOT EXISTS (SELECT 1 FROM team WHERE LOWER(name) = LOWER($1::text))`,
          [name],
        );
      }
    },
  },
  {
    // Darija version of the shipped chat questions, unless the team wrote one.
    id: 'faqs_darija',
    run: async (c) => {
      const { FAQ_DARIJA } = await import('./chat-darija.js');
      for (const [en, [question, answer]] of Object.entries(FAQ_DARIJA)) {
        await c.query(`UPDATE faqs SET question_ary = $1, answer_ary = $2 WHERE question_en = $3 AND question_ary = '' AND COALESCE(answer_ary, '') = ''`, [question, answer, en]);
      }
    },
  },
  {
    // Tabs of the inbox for the messages received before them. Their headers were not kept: the links in the text are used.
    id: 'mail_categories',
    run: async (c) => {
      const { categoryOf, unsubscribeOf } = await import('./webmail-category.js');
      const { rows: list } = await c.query(
        `SELECT id, from_address, subject, in_reply_to, right(COALESCE(body_html, ''), 300000) AS html, right(COALESCE(body_text, ''), 20000) AS text
           FROM mail_messages WHERE direction = 'inbound' AND COALESCE(message_id, '') NOT LIKE '<website-%' ORDER BY id DESC LIMIT 2000`,
      );
      for (const m of list) {
        const { url } = unsubscribeOf(m);
        const category = categoryOf({ from: m.from_address, subject: m.subject || '', inReplyTo: m.in_reply_to || '', listed: !!url });
        if (url || category) await c.query('UPDATE mail_messages SET category = $2, unsub_url = $3 WHERE id = $1', [m.id, category, url]);
      }
    },
  },
  {
    // One photo per person (people.js): accounts are linked to the profile of the Team page with the same name.
    id: 'users_team_profile',
    run: async (c) => {
      const name = (/** @type {string} */ col) => `LOWER(REGEXP_REPLACE(TRIM(${col}), '\\s+', ' ', 'g'))`;
      await c.query(
        `UPDATE users u SET team_id = t.id FROM team t
          WHERE u.team_id IS NULL AND TRIM(t.name) <> '' AND ${name('t.name')} = ${name('u.name')}
            AND NOT EXISTS (SELECT 1 FROM team o WHERE o.id <> t.id AND ${name('o.name')} = ${name('t.name')})`,
      );
    },
  },
  {
    // Mail for an address without a mailbox was put in the first administrator's mailbox: it belongs to contact@psiprod.com.
    // Messages that also name a real mailbox are left alone. Same moment: from now on received messages are checked (webmail-receiving.js).
    id: 'mail_shared_mailbox',
    run: async (c) => {
      await c.query(`INSERT INTO meta ("key", value) VALUES ('mail_received_since', $1) ON CONFLICT ("key") DO NOTHING`, [new Date().toISOString()]);
      const list = "string_to_array(replace(lower(concat_ws(',', m.to_addresses, NULLIF(m.cc_addresses, ''))), ' ', ''), ',')";
      await c.query(
        `UPDATE mail_messages m SET account_id = s.id FROM mail_accounts s
          WHERE s.email = 'contact@psiprod.com' AND s.is_active
            AND m.account_id = (SELECT id FROM mail_accounts WHERE role = 'admin' AND is_active ORDER BY id LIMIT 1) AND m.account_id <> s.id
            AND m.direction = 'inbound' AND m.resend_id IS NOT NULL AND m.folder IN ('inbox', 'spam') AND m.folder_id IS NULL AND m.is_deleted = false
            AND EXISTS (SELECT 1 FROM unnest(${list}) a WHERE a LIKE '%@psiprod.com')
            AND NOT EXISTS (SELECT 1 FROM mail_accounts o WHERE o.email = ANY(${list}))
            AND NOT EXISTS (SELECT 1 FROM mail_messages d WHERE d.account_id = s.id AND d.message_id = m.message_id)`,
      );
    },
  },
  {
    // Long articles for searches in Marrakech (seed-blog-marrakech/): added only where the slug is free.
    id: 'blog_marrakech_articles',
    run: async (c) => {
      const { default: posts } = await import('./seed-blog-marrakech/index.js');
      await insertSeoPosts(c, posts);
    },
  },
  {
    // Long articles for companies: Casablanca, Rabat, international (seed-blog-companies/): only where the slug is free.
    id: 'blog_company_articles',
    run: async (c) => {
      const { default: posts } = await import('./seed-blog-companies/index.js');
      await insertSeoPosts(c, posts);
    },
  },
  {
    // Long articles for weddings in Marrakech (seed-blog-weddings/): only where the slug is free.
    id: 'blog_wedding_articles',
    run: async (c) => {
      const { default: posts } = await import('./seed-blog-weddings/index.js');
      await insertSeoPosts(c, posts);
    },
  },
  {
    // The three first articles held one paragraph: longer bodies, only where that paragraph is still the shipped one.
    id: 'blog_short_articles',
    run: async (c) => {
      const { default: posts } = await import('./seed-blog-longer.js');
      for (const p of posts) {
        for (const l of /** @type {const} */ (['fr', 'en', 'ar'])) {
          await c.query(`UPDATE posts SET body_${l} = $1, updated_at = NOW() WHERE slug = $2 AND body_${l} = ANY($3::text[])`, [p.body[l], p.slug, p.before[l]]);
          await c.query(`UPDATE posts SET seo_title_${l} = $1 WHERE slug = $2 AND COALESCE(seo_title_${l}, '') = ''`, [p.seo_title[l], p.slug]);
        }
        await c.query(`UPDATE posts SET tags = $1 WHERE slug = $2 AND COALESCE(tags, '') = ''`, [p.tags, p.slug]);
      }
    },
  },
  {
    // Morocco went back to GMT on 20 September 2026: correct the filming guide where the old sentence is unchanged.
    id: 'blog_filming_time_zone',
    run: async (c) => {
      const { TIME_ZONE_FIX } = await import('./seed-blog-seo.js');
      for (const [l, before, after] of TIME_ZONE_FIX) {
        await c.query(`UPDATE posts SET body_${l} = REPLACE(body_${l}, $1, $2), updated_at = NOW() WHERE slug = 'tournage-au-maroc' AND POSITION($1 IN body_${l}) > 0`, [before, after]);
      }
    },
  },
  {
    // Google titles and descriptions of the main pages, only where the shipped ones are unchanged.
    id: 'page_seo_companies',
    run: async (c) => {
      const { default: rows } = await import('./seed-page-seo.js');
      for (const [key, l, after, ...before] of rows) await c.query(`UPDATE texts SET ${l} = $1 WHERE "key" = $2 AND ${l} = ANY($3::text[])`, [after, key, before]);
    },
  },
  {
    // The channel everybody is in. It keeps its name: the page shows it in the language of each person.
    id: 'team_chat_general',
    run: async (c) => {
      await c.query(`INSERT INTO team_chat_rooms (kind, name, main, at) SELECT 'public', 'general', true, 0 WHERE NOT EXISTS (SELECT 1 FROM team_chat_rooms WHERE main)`);
    },
  },
  {
    // First stages of the CRM. The team renames, adds and removes them in /admin/crm.
    id: 'crm_stages',
    run: async (c) => {
      const stages = [
        ['new', 'Nouveau', 'open', 10, 'blue'],
        ['contacted', 'Contacté', 'open', 25, 'violet'],
        ['qualified', 'Besoin défini', 'open', 40, 'violet'],
        ['quote', 'Devis envoyé', 'open', 60, 'amber'],
        ['negotiation', 'Négociation', 'open', 80, 'amber'],
        ['won', 'Gagné', 'won', 100, 'green'],
        ['lost', 'Perdu', 'lost', 0, 'red'],
      ];
      for (const [i, s] of stages.entries()) await c.query('INSERT INTO crm_stages (key, name, kind, probability, tone, sort) VALUES ($1,$2,$3,$4,$5,$6)', [...s, i + 1]);
    },
  },
  {
    // Links shared before they had an end date get a full period from now.
    id: 'referral_link_expiry',
    run: (c) => c.query('UPDATE referrers SET expires_at = LOCALTIMESTAMP(0) + make_interval(days => (SELECT link_valid_days FROM referral_settings WHERE id = 1)) WHERE expires_at IS NULL'),
  },
  {
    // The welcome code lasts a week at most. Codes already sent keep the date written in their e-mail.
    id: 'welcome_code_7_days',
    run: (c) => c.query('UPDATE popup_settings SET valid_days = 7 WHERE id = 1 AND valid_days > 7'),
  },
];
