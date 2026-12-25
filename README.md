# PSIPROD — website & admin panel

Trilingual (English / Français / العربية) website for **PSIPROD Media Agency**, with an admin panel at **`/admin`** to edit every text, project, service, client, image and setting.

The same website and admin panel can run on two kinds of hosting:

| Part | Vercel (recommended) | Hostinger (alternative) |
| --- | --- | --- |
| Front end | React 19, Vite, TypeScript, Tailwind CSS 4, Motion (scroll animations), Lenis (smooth scroll), React Router | same |
| Back end | Node.js serverless functions (`api/`) | Native PHP 8 REST API (`backend/api`) |
| Database | Postgres (Neon, from Vercel → Storage) | MySQL / MariaDB |
| Uploaded files | Vercel Blob, or an S3-compatible storage (Neon storage, R2, S3) | `uploads/` folder on the server |
| Deployment | Automatic on every push to `main` | `hostinger` branch or zip upload |

Both back ends expose the same API, so the front end and the admin panel are identical. If you change the content model (a new field or section), change it in both `api/` and `backend/`, or delete the one you do not use.

Brand: red `#ED2123` and black `#0B0B0C`, typeface **IBM Plex Sans** / **IBM Plex Sans Arabic** (Google Fonts).

---

## Deploy to Vercel (www.psiprod.com)

You need a Vercel account connected to GitHub. Everything else (build command, functions, routes, region) comes from `vercel.json`, so do not change the build settings Vercel suggests.

> Vercel's free **Hobby** plan is meant for personal, non-commercial projects. For a company website, Vercel's terms expect the **Pro** plan.

### 1. Import the repository
[vercel.com](https://vercel.com) → **Add New… → Project** → import **`samadbenbou/psiprod`** (if it is not listed, click *Adjust GitHub App Permissions* and give Vercel access to the repository).
Leave *Framework Preset* on **Other** and *Root Directory* empty, then click **Deploy**.

The first deployment already shows the website with its built-in content. The admin panel says that no database is connected yet; the next steps fix that.

### 2. Connect a database
Project → **Storage** → **Create Database** → **Neon** (Serverless Postgres) → region **Frankfurt (eu-central-1)**, which is next to the website's functions → **Create** → connect it to the project for all environments.

Vercel adds the connection variables (`DATABASE_URL`, …) to the project. The tables and all the portfolio content in the three languages are created automatically on the first visit.

### 3. Connect file storage (for images uploaded in the admin)
Either of these works (details and troubleshooting: [docs/VERCEL-SETUP.md](docs/VERCEL-SETUP.md)):
- **Vercel Blob**: Project → **Storage** → **Create Database** → **Blob** → choose **Public** access → **Create** → connect it to the project. Vercel adds `BLOB_READ_WRITE_TOKEN`.
- **S3-compatible storage** already connected to the project, e.g. the Neon storage that comes with the Neon integration (`AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`): nothing to add. Files stay private in the bucket and are served through short signed links.

After deploying, open **/admin → Media library → Test storage**: it shows which storage is used and checks that a file can be written, read and deleted.

### 4. Create the admin account
Project → **Settings → Environment Variables**, add:

| Name | Value |
| --- | --- |
| `ADMIN_EMAIL` | the e-mail you will sign in with |
| `ADMIN_PASSWORD` | a strong password (8 characters or more) |
| `ADMIN_NAME` | optional, your name (default: `Admin`) |
| `DEFAULT_LANG` | optional, `en`, `fr` or `ar` (default: `en`) |

Optional, to receive contact-form messages by e-mail (for example with a Hostinger mailbox):

| Name | Value |
| --- | --- |
| `SMTP_HOST` | `smtp.hostinger.com` |
| `SMTP_PORT` | `465` |
| `SMTP_USER` | the mailbox address, e.g. `contact@psiprod.com` |
| `SMTP_PASS` | the mailbox password |
| `SMTP_FROM` | optional sender, e.g. `PSIPROD Website <contact@psiprod.com>` |

Messages always appear in **/admin → Messages**, with or without e-mail. The recipient is the *Notification e-mail* in **/admin → Settings**.

### 5. Redeploy
Variables only apply to new deployments: **Deployments** → **⋯** next to the latest one → **Redeploy**.

### 6. Sign in
Open `https://<your-project>.vercel.app/admin` and sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`. The account is created on first use, only when no admin exists yet, so you can then change the password in **My account** and delete `ADMIN_PASSWORD` from Vercel.

### 7. Connect www.psiprod.com
Project → **Settings → Domains** → add **`www.psiprod.com`**, then add **`psiprod.com`** and choose to redirect it to `www.psiprod.com`.
Vercel shows the DNS records to create. In Hostinger **hPanel → Domains → psiprod.com → DNS / Nameservers → DNS records**:
- replace the **A** record for `@` with the value Vercel shows,
- replace the **CNAME** record for `www` with the value Vercel shows,
- delete any other **A** / **AAAA** records for `@` and `www` that point to Hostinger.

Do not touch the **MX** and **TXT** records: your Hostinger e-mail keeps working. DNS changes take from a few minutes to a few hours; Vercel then issues the SSL certificate automatically.

### Updates
Every push to `main` deploys automatically. Your content, settings, users and uploaded images live in the database and in Blob storage, so deployments never overwrite them. New default texts are added to the database without replacing the ones you edited.

---

## Alternative: deploy to Hostinger

You need: PHP **8.0 or newer** (8.2 recommended), one MySQL database, and the domain pointed to the hosting plan.

### 1. Create the database
hPanel → **Databases → MySQL Databases** → create a database and a user (keep the generated password somewhere safe). Note the three values: database name, user, password. The host is `localhost`.

### 2. Upload the files
Either:

- **Zip upload (simplest):** hPanel → **Files → File Manager** → open `public_html` → delete the default `default.php` → **Upload** `psiprod-hostinger.zip` → right-click → **Extract** into `public_html`. Make sure `index.php`, `.htaccess`, `api/`, `assets/`, `media/`, `install/` sit directly inside `public_html` (not in a sub-folder).
- **Git deployment (automatic updates):** see [Automatic deployment from GitHub](#automatic-deployment-from-github-to-hostinger) below.

### 3. Enable SSL
hPanel → **Security → SSL** → install the free certificate for `psiprod.com` (and `www`). The site forces `https://www.psiprod.com`.

### 4. Run the installer
Open **https://www.psiprod.com/install/** and fill in:
- the database name / user / password from step 1,
- your admin name, e-mail and a strong password,
- the default language.

The installer creates the tables, loads all the portfolio content in the three languages, creates your admin account and writes `api/config.php`. It then locks itself (and deletes itself for zip installs).

### 5. Sign in
Go to **https://www.psiprod.com/admin** and sign in with the account you just created.

> Never send hosting, database or admin passwords by e-mail or chat. If someone helps you, create a separate admin user for them in **Admin → Users** and delete it afterwards.

### Updating an existing installation
Upload the new files over the old ones (or let the Git deployment do it). Your `api/config.php`, `uploads/` and database are kept.
When a new version adds database tables, delete `api/config.php` and open **/install/** again with the same database details: missing tables are created and filled with the starter content, existing content is never overwritten.
To start again from the starter content instead, empty the database in hPanel → phpMyAdmin first.

---

## Mobile app

`/app` puts the admin, Mail and Calendar under one tab bar, for phones. The iPhone and Android apps that open it are in [mobile/](mobile/README.md).

---

## What you can edit in `/admin`

| Section | Content |
| --- | --- |
| **Projects** | Case studies: title, location, summary, story (EN/FR/AR), service, client, year, cover, gallery, video, *featured on home*, published/hidden, drag-and-drop order |
| **Services** | 7 services with icon, image, description, page text and deliverables |
| **Productions** | PSIPROD's own channels and productions (PSI Records, documentaries, podcasts, YouTube channels): cover, logo, channel link, video, gallery |
| **Artists** | Music artists with photo, genre and an optional link |
| **Blog** | Articles with category (service), publication date, cover, excerpt and text; unpublished articles stay drafts |
| **Clients** | Logo wall (white logos on transparent background) |
| **Pages** | Simple text pages such as *Join us*, *Privacy policy* and *Terms of use* (`/{lang}/{slug}`), with headings and bullet lists |
| **Timeline** | History milestones 2018 → today |
| **Team / Testimonials** | About-page team and client quotes (the testimonials section appears once one is published) |
| **Website texts** | Every heading, paragraph, button label and SEO title/description, in the three languages, with a *missing translations* filter |
| **Media library** | Upload images (JPG/PNG are converted to optimised WEBP) and videos (MP4/WEBM) |
| **Settings** | E-mail, phones, WhatsApp, address (×3 languages), map, social networks, showreel video, home background video, default language, notification e-mail |
| **Messages** | Contact-form inbox (also e-mailed to the notification address) |
| **Users / My account** | Admin accounts, **roles** and password change |

### Business suite, careers, marketing and live chat (Vercel back end only)

These modules run on the Node.js/Postgres back end (`api/`). The PHP back end (`backend/`, Hostinger) does not implement them: the admin hides them automatically there (`features` returned by `GET /api/auth/me`).

| Module | Where | What it does |
| --- | --- | --- |
| **Tableau de bord** | `/admin` | Role-aware home: revenue, expenses, unpaid invoices, total collected, amount still due, 12-month chart, overdue/due-soon invoices, stock alerts, website visitors, new applications, live-chat queue, messages and an activity log |
| **CRM** | `/admin/crm` | Deals in columns by stage (drag and drop, or a list), with amount, probability, expected date, owner and lost reason; contacts with status, source and one history of notes, calls, e-mails, WhatsApp, meetings, website messages, chats, bookings, quotes and invoices; companies; follow-ups with a date, counted in the menu and the bell; reports (forecast, win rate, sources, owners, lost reasons). Filled from the website and the business suite each time it opens (`api/_lib/crm-sync.js`); a deal follows its quote: sent, accepted (won), refused (lost). Stages can be changed by those who manage the company settings |
| **Ventes** | `/admin/sales/*` | Quotes (*Devis*), invoices (*Factures*), credit notes (*Avoirs*), delivery notes (*BL*); convert quote → invoice/BL, BL → invoice, invoice → credit note; group several BL into one invoice; statuses *En attente, Payée, Non payée, Partielle, En retard*; *Rapport* tab; clients with balances and history; *Suivi paiements* (full/partial payments, next due date, remaining balances) |
| **Achats & dépenses** | `/admin/purchases/*` | Purchase orders (*Bons de commande*, received → stock in), expenses with receipts and partial payments, suppliers with debt and overdue alerts |
| **Stock & catalogue** | `/admin/catalog`, `/admin/stock` | Services (never tracked in stock) and products (quantity tracked from BL, invoices, credit notes with return, received purchase orders); out-of-stock and critical tabs; manual adjustments with history |
| **Comptabilité** | `/admin/accounting` | Journal entries made automatically from invoices, credit notes, received purchase orders, expenses and payments (Moroccan CGNC accounts), manual entries, ledger and trial balance, VAT returns (cash or invoice basis), income statement, balance sheet, depreciation, month closing and CSV exports. Declarations: deduction statement for SIMPL-TVA (XML), tax package tables and corporate tax (Excel, PDF, to copy on SIMPL-IS), accounts and minutes for the commercial court, CNSS file for Damancom (made from its pre-filled file), yearly salary statement 9421, payments to the state, bank reconciliation. Nothing is sent by the site itself. A closed month is never changed: later corrections are dated in the first open month |
| **Personnel** | `/admin/staff` | Team members, role, department, contract, status, contact, monthly cost, linked admin account, permission notes |
| **Statistiques** | `/admin/statistics` | Revenue vs expenses, year-on-year, paid vs unpaid, top clients and services, revenue/expenses by category, quote conversion, average payment delay, VAT collected/deductible, payroll |
| **Paramètres & modèles** | `/admin/business-settings` | Company details, I.C.E / R.C / I.F / T.P / CNSS, bank details, logo, watermark, stamp, colours, numbering (`Fac-2026-055`), HT or TTC price mode, compact print, PDF table columns (show/hide, rename, reorder), footer and payment terms, currencies (MAD by default, EUR, USD, GBP, DZD) and exchange rates, default VAT (20 %; 0, 5.5, 7, 10, 14, 20 % or exempt) and *apply a rate to the catalogue*, e-mail template, expense categories — with a live document preview |
| **Documents** | every document | A4 view with logo, watermark, stamp, discounts, VAT per rate and amount in French words; **PDF** download, **print** (A4 or 80 mm ticket), **share link** (`/doc/<token>`, revocable, not indexed), **WhatsApp**, **e-mail** with the PDF attached |
| **Careers** | `/admin/jobs`, `/admin/applications` | Job openings (city, position, contract, description, deadline, SEO) published on `/{lang}/careers`; applications with CV and cover letter, status pipeline, rating, notes, CSV export |
| **Team & studio** | `/admin/team`, `/admin/studio` | Team page by department, software and tools (Adobe, Cinema 4D, Blender, 3ds Max…), CCM filming authorisation card |
| **Analytics** | `/admin/analytics` | Cookie-less visitor statistics (pages, sources, countries, devices) and conversions (contact, application, newsletter) |
| **Marketing & SEO** | `/admin/seo`, `/admin/marketing`, `/admin/subscribers` | SEO audit and page titles/descriptions with Google preview; site verification codes; UTM link builder; newsletter subscribers |
| **Social networks** | `/admin/social` | One post written once and published on every connected account (Facebook pages, professional Instagram, YouTube, LinkedIn; TikTok receives a draft to finish in its app), now or at a chosen time; hashtags with saved groups and AI ideas, a text per network, first comment, stories, video cover, Instagram collaborators; month calendar, failures to try again, views/likes/comments/shares per account. Setup: `docs/VERCEL-SETUP.md` |
| **Cookie banner** | `/admin/cookies` | On/off, texts and buttons (EN/FR/AR), bar or corner card, colours; GA4, GTM, Meta, LinkedIn, TikTok, Clarity and Hotjar IDs, each loaded only after the visitor accepts its category (analytics or marketing) |
| **Complaints & support** | `/admin/tickets` | Tickets opened by clients on `/{lang}/support` (complaint, technical, billing, other). The client follows the ticket and answers from a private link sent by e-mail; the team replies, assigns a colleague and marks it resolved |
| **Online bookings & coupons** | `/admin/orders`, `/admin/coupons` | Bookings from `/{lang}/order` (no online payment; prices come from Content → Services, 0 = on quote); promo codes with minimum, expiry and maximum uses. Marking a booking *completed* counts the coupon and rewards the referrer. A booking with a promo code and a known price creates its quote and e-mails it with the PDF, a meeting link (`/book/rendez-vous`) and WhatsApp; without a price, the team sets it and presses *Send the quote* |
| **Leads & offer popup** | `/admin/leads`, `/admin/popup` | Every e-mail left on the website, with its coupon and conversion; welcome and promotional e-mails (promotions only reach people who agreed); homepage popup with a welcome code, off until you turn it on |
| **Refer a friend** | `/admin/referrals` | Personal links (`?invite=CODE`), percentages, leaderboard and log; off until you turn it on |
| **Calendar** | `/calendar` (calendar.psiprod.com), `/admin/meetings` | Day, week, month and agenda views; several calendars, sharing, repeats, invitations, rooms, holidays; booking links for clients (`/book/<name>`); client meetings in the admin; `.ics` sync. Setup: `docs/VERCEL-SETUP.md` |
| **Live chat** | `/admin/chat`, `/admin/faqs` | Sticky chat button on every public page; the assistant answers from the FAQ; visitors can ask for a person; the team replies from the inbox, where one agent accepts each chat and the visitor sees their name, role and photo (Team page profile linked in **Users**); unanswered questions are listed so the FAQ can be improved |

**Roles** (`/admin/users`): *Administrator* (everything), *Finance / Accounting* (business suite and staff), *Accountant* (accounting, business suite and staff), *Commercial* (sales, CRM, purchases, website messages and live chat only), *HR / Recruitment* (careers, staff, inbox), *Content writer* (social posts, projects, blog, pages, texts, media), *Digital marketer* (social posts, content, blog, SEO, marketing, CRM, offers, analytics, texts), *Marketing director* (the same, and connects or removes the social accounts). The API enforces them; the menu only shows what a role can use.

**Database:** nothing to run by hand. New tables and columns are created automatically on the first request after a deployment (`api/_lib/schema.js`, re-run whenever that list changes), and one-time data updates run once each (for example the catalogue of PSIPROD services and products, the FAQ and an example draft job offer). The **catalogue prices are indicative**: check them in *Produits & Services* before sending real quotes.

**E-mail:** the `SMTP_*` variables above are also used to send documents to clients, to notify HR of new applications and to notify the team of live-chat requests. Without them, documents open in your own mail app instead and everything else still works.

---

## Site structure

```
/{en|fr|ar}                 Home
/{lang}/about               About (story, vision & mission, timeline, team)
/{lang}/services            Services  →  /{lang}/services/{slug}
/{lang}/works               Works (filter by service)  →  /{lang}/works/{slug}
/{lang}/productions         Productions  →  /{lang}/productions/{slug}
/{lang}/artists             Artists
/{lang}/blog                Blog (filter by category)  →  /{lang}/blog/{slug}
/{lang}/clients             Clients (footer: Partners)
/{lang}/contact             Contact form, details, map
/{lang}/team                Team by department, tools & software, CCM filming authorisation
/{lang}/careers             Job openings  →  /{lang}/careers/{slug} (apply with CV + cover letter)
/{lang}/{page}              Pages from the admin: join-us, privacy-policy, terms-and-use…
/doc/{token}                Shared commercial document (read-only, PDF/print, not indexed)
/admin                      Admin panel
/sitemap.xml                Generated sitemap with hreflang
```

`/`, `/works`, `/services`… redirect to the visitor's language (cookie → browser language → default language). Arabic pages are rendered right-to-left. Titles, descriptions, canonical/hreflang and Open Graph tags are injected server-side for SEO.

---

## Automatic deployment from GitHub to Hostinger

The workflow `.github/workflows/hostinger.yml` builds the site on every push to `main` and publishes the ready-to-serve files to the **`hostinger`** branch (the zip is also attached to each workflow run under *Actions → Artifacts*).

One-time setup in hPanel → **Advanced → Git**:
1. Repository: `https://github.com/samadbenbou/psiprod.git` (for a private repository, first add the SSH key shown by hPanel as a *Deploy key* in GitHub → Settings → Deploy keys, and use the SSH URL `git@github.com:samadbenbou/psiprod.git`).
2. Branch: **`hostinger`** — Directory: leave empty (= `public_html`, which must be empty for the first deployment).
3. Click **Create**, then **Deploy**. Enable **Auto deployment** and paste the webhook URL into GitHub → Settings → Webhooks.
4. Run the installer (step 4 above) once.

`api/config.php` and the `uploads/` folder are not in Git, so deployments never overwrite your settings or uploaded files.

---

## Local development

Requirements: **Node 22** and a Postgres database, either a free [Neon](https://neon.tech) database or Postgres installed on your computer.

```bash
git clone https://github.com/samadbenbou/psiprod.git
```

```bash
cd psiprod
```

```bash
npm install
```

Copy `.env.example` to `.env.local` and fill in at least `DATABASE_URL`, `ADMIN_EMAIL` and `ADMIN_PASSWORD`. If the project is already on Vercel, you can copy the Neon connection string from Vercel → Storage → your database → **.env.local** tab, or run `npx vercel link` once and then `npx vercel env pull .env.local` to download all the variables.

```bash
npm run dev
```

Open **http://localhost:5173** for the website and **http://localhost:5173/admin** for the admin panel. Code changes reload instantly. The first start creates the tables and content in the database. Locally, uploaded images are saved in `.local-uploads/` unless `BLOB_READ_WRITE_TOKEN` is set.

To test the production build exactly as Vercel serves it (server-side titles, language redirects, 404 pages):

```bash
npm start
```

It builds the site and serves it on **http://localhost:3000**.

Without a database, the public site still runs on the bundled content in `frontend/src/content/*.json`, and the admin panel asks you to connect a database.

### PHP version (Hostinger)

Requirements: PHP 8+, MySQL/MariaDB, and Apache with `.htaccess` enabled (`AllowOverride All`, `mod_rewrite`), for example XAMPP or MAMP serving the `backend/` folder on port 8080. Run `/install/` once against a local database, then:

```bash
cd frontend && npm install && npm run dev
```

Without `PSI_API` set, the Vite dev server proxies `/api` and `/uploads` to `http://localhost:8080`.

Build the Hostinger package:

```bash
bash scripts/build.sh
```

Output: `dist/public_html/` and `dist/psiprod-hostinger.zip`.

### Layout

```
api/                Vercel functions: main.js (REST API), render.js (pages with SEO tags), _lib/ (database, auth, media…)
vercel.json         Vercel build, routes, headers and region
backend/            PHP: index.php (SPA + SEO), api/ (REST API), install/ (installer + schema), .htaccess
frontend/src/       React: pages/, components/, admin/ (admin panel), content/ (default texts & content)
frontend/public/    media/ (portfolio images, client logos, brand assets), favicon
scripts/            vercel-build.mjs, dev.mjs + local-server.mjs (local Vercel emulation), build.sh (Hostinger),
                    asset-extraction scripts used to cut images from the portfolio PDF
```

### API (all JSON)

- `GET /api/site` — public content (settings, texts, services, projects, productions, artists, posts, pages, clients, milestones, team, testimonials)
- `POST /api/contact` — contact form (rate-limited, honeypot)
- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `POST /api/careers/upload`, `POST /api/careers/apply` — job applications (CV/cover letter: PDF, DOC, DOCX up to 4 MB)
- `POST /api/track`, `POST /api/newsletter` — first-party analytics and newsletter sign-up
- `GET /api/chat/config`, `POST /api/chat/message`, `GET /api/chat/messages`, `POST /api/chat/handoff|contact|assistant` — live chat
- `GET /api/doc/{token}` — shared commercial document
- `/api/admin/biz/*` (documents, payments, clients, suppliers, items, staff, expenses, overview, stats, settings), `/api/admin/crm/*`, `/api/admin/applications/*`, `/api/admin/analytics/*`, `/api/admin/marketing/*`, `/api/admin/subscribers/*`, `/api/admin/chat/*`, `/api/admin/tickets/*`, `/api/admin/activity`, `/api/admin/{orders,leads,coupons,referrals,popup,cookies}`, public `/api/orders`, `/api/tickets`, `/api/popup`, `/api/referral` — Vercel back end only
- `/api/admin/*` — authenticated CRUD (`projects`, `services`, `productions`, `artists`, `posts`, `pages`, `clients`, `milestones`, `team`, `testimonials`, `jobs`, `faqs`, `messages`, `texts`, `settings`, `media`, `users`, `account`, `stats`). Write requests require the `X-Requested-With: psiprod` header (CSRF protection).

Security:
- **Both:** bcrypt password hashing, HttpOnly + SameSite=Strict session cookie, login and contact-form rate limiting, CSRF header check, upload type whitelist.
- **Vercel:** signed session cookie (8 h idle, 7 days maximum; changing a password signs out other sessions), uploads go from the browser straight to Blob storage with a short-lived token issued only to signed-in admins.
- **Hostinger:** no script execution in `uploads/`, private files (`config.php`, `.sql`, `.git`, `.ini`) blocked by `.htaccess`.
