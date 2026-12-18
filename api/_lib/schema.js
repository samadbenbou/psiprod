// @ts-check
/**
 * Tables added after the first release (commercial module, careers, marketing & analytics, SEO fields).
 *
 * Every statement is idempotent (CREATE ... IF NOT EXISTS / ADD COLUMN IF NOT EXISTS). db.js runs the
 * whole list again whenever its fingerprint changes, so adding a statement here is enough to migrate
 * existing databases on the next deployment. Never edit or remove a statement that already shipped:
 * add a new ALTER statement instead.
 */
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
];

/* ------------------------------------------------------------ team page (disciplines & profiles) */
export const TEAM_DDL = [
  ...addCols('team', [`department ${V(40)}`, `linkedin ${V(255)}`, `portfolio ${V(255)}`, 'skills TEXT', 'featured BOOLEAN NOT NULL DEFAULT false']),
];

/* ------------------------------------------------------------ website live chat (FAQ assistant + team inbox) */
export const CHAT_DDL = [
  `CREATE TABLE IF NOT EXISTS faqs (id SERIAL PRIMARY KEY, category ${V(80)}, keywords TEXT, link ${V(255)}, ${tr('question', V(255))}, ${tr('answer', 'TEXT')}, hits INT NOT NULL DEFAULT 0, sort INT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT true, created_at ${TS}, updated_at ${TS})`,
  `CREATE TABLE IF NOT EXISTS chat_conversations (id SERIAL PRIMARY KEY, token VARCHAR(64) NOT NULL UNIQUE, status VARCHAR(12) NOT NULL DEFAULT 'open', name ${V(120)}, email ${V(190)}, phone ${V(60)}, lang VARCHAR(5) NOT NULL DEFAULT 'en', page ${V(300)}, country ${V(2)}, device ${V(10)}, needs_reply BOOLEAN NOT NULL DEFAULT false, handoff BOOLEAN NOT NULL DEFAULT false, bot_paused BOOLEAN NOT NULL DEFAULT false, unread_admin INT NOT NULL DEFAULT 0, last_message_at ${TS}, last_visitor_at ${TS}, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_chat_conv_last ON chat_conversations (last_message_at)`,
  `CREATE TABLE IF NOT EXISTS chat_messages (id SERIAL PRIMARY KEY, conversation_id INT NOT NULL, sender VARCHAR(10) NOT NULL, agent_name ${V(120)}, body TEXT NOT NULL, faq_id INT NULL, matched BOOLEAN NULL, meta TEXT, created_at ${TS})`,
  `CREATE INDEX IF NOT EXISTS idx_chat_msg_conv ON chat_messages (conversation_id, id)`,
  `CREATE INDEX IF NOT EXISTS idx_chat_msg_unanswered ON chat_messages (sender, matched, created_at)`,
];

/** Run in this order (jobs must exist before its SEO columns are added). */
export const EXTRA_DDL = [...BUSINESS_DDL, ...CAREERS_DDL, ...MARKETING_DDL, ...TEAM_DDL, ...CHAT_DDL];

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
];
