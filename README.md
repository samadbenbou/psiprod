# PSIPROD — website & admin panel

Trilingual (English / Français / العربية) website for **PSIPROD Media Agency**, with an admin panel at **`/admin`** to edit every text, project, service, client, image and setting.

The same website and admin panel can run on two kinds of hosting:

| Part | Vercel (recommended) | Hostinger (alternative) |
| --- | --- | --- |
| Front end | React 19, Vite, TypeScript, Tailwind CSS 4, Motion (scroll animations), Lenis (smooth scroll), React Router | same |
| Back end | Node.js serverless functions (`api/`) | Native PHP 8 REST API (`backend/api`) |
| Database | Postgres (Neon, from Vercel → Storage) | MySQL / MariaDB |
| Uploaded files | Vercel Blob | `uploads/` folder on the server |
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
Project → **Storage** → **Create Database** → **Blob** → if asked, choose **Public** access (images must be visible to visitors) → **Create** → connect it to the project. Vercel adds `BLOB_READ_WRITE_TOKEN`.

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
| **Users / My account** | Admin accounts and password change |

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
/{lang}/{page}              Pages from the admin: join-us, privacy-policy, terms-and-use…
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
- `/api/admin/*` — authenticated CRUD (`projects`, `services`, `productions`, `artists`, `posts`, `pages`, `clients`, `milestones`, `team`, `testimonials`, `messages`, `texts`, `settings`, `media`, `users`, `account`, `stats`). Write requests require the `X-Requested-With: psiprod` header (CSRF protection).

Security:
- **Both:** bcrypt password hashing, HttpOnly + SameSite=Strict session cookie, login and contact-form rate limiting, CSRF header check, upload type whitelist.
- **Vercel:** signed session cookie (8 h idle, 7 days maximum; changing a password signs out other sessions), uploads go from the browser straight to Blob storage with a short-lived token issued only to signed-in admins.
- **Hostinger:** no script execution in `uploads/`, private files (`config.php`, `.sql`, `.git`, `.ini`) blocked by `.htaccess`.
