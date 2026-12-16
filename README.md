# PSIPROD — website & admin panel

Trilingual (English / Français / العربية) website for **PSIPROD Media Agency**, with an admin panel at **`/admin`** to edit every text, project, service, client, image and setting.

| Part | Technology |
| --- | --- |
| Front end | React 19, Vite, TypeScript, Tailwind CSS 4, Motion (scroll animations), Lenis (smooth scroll), React Router |
| Back end | Native PHP 8 REST API (`backend/api`) |
| Database | MySQL / MariaDB |
| Hosting | Hostinger shared hosting (Apache / LiteSpeed, `.htaccess`) |

Brand: red `#ED2123` and black `#0B0B0C`, typeface **IBM Plex Sans** / **IBM Plex Sans Arabic** (Google Fonts).

---

## Deploy to Hostinger (www.psiprod.com)

You need: PHP **8.0 or newer** (8.2 recommended), one MySQL database, and the domain pointed to the hosting plan.

### 1. Create the database
hPanel → **Databases → MySQL Databases** → create a database and a user (keep the generated password somewhere safe). Note the three values: database name, user, password. The host is `localhost`.

### 2. Upload the files
Either:

- **Zip upload (simplest):** hPanel → **Files → File Manager** → open `public_html` → delete the default `default.php` → **Upload** `psiprod-hostinger.zip` → right-click → **Extract** into `public_html`. Make sure `index.php`, `.htaccess`, `api/`, `assets/`, `media/`, `install/` sit directly inside `public_html` (not in a sub-folder).
- **Git deployment (automatic updates):** see [Automatic deployment from GitHub](#automatic-deployment-from-github) below.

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

## Automatic deployment from GitHub

The workflow `.github/workflows/hostinger.yml` builds the site on every push to `main` and publishes the ready-to-serve files to the **`hostinger`** branch (the zip is also attached to each workflow run under *Actions → Artifacts*).

One-time setup in hPanel → **Advanced → Git**:
1. Repository: `https://github.com/samadbenbou/psiprod.git` (for a private repository, first add the SSH key shown by hPanel as a *Deploy key* in GitHub → Settings → Deploy keys, and use the SSH URL `git@github.com:samadbenbou/psiprod.git`).
2. Branch: **`hostinger`** — Directory: leave empty (= `public_html`, which must be empty for the first deployment).
3. Click **Create**, then **Deploy**. Enable **Auto deployment** and paste the webhook URL into GitHub → Settings → Webhooks.
4. Run the installer (step 4 above) once.

`api/config.php` and the `uploads/` folder are not in Git, so deployments never overwrite your settings or uploaded files.

---

## Local development

Requirements: Node 20+, PHP 8+, MySQL/MariaDB.

```bash
cd frontend && npm install
```

```bash
npm run dev
```

The Vite dev server proxies `/api` and `/uploads` to `http://localhost:8080`, where the `backend/` folder must be served by Apache with `.htaccess` enabled (`AllowOverride All`, `mod_rewrite`) — for example XAMPP or MAMP. Run `/install/` once against a local database.

Without the API, the public site falls back to the bundled content in `frontend/src/content/*.json`.

Build the Hostinger package:

```bash
bash scripts/build.sh
```

Output: `dist/public_html/` and `dist/psiprod-hostinger.zip`.

### Layout

```
backend/            PHP: index.php (SPA + SEO), api/ (REST API), install/ (installer + schema), .htaccess
frontend/src/       React: pages/, components/, admin/ (admin panel), content/ (default texts & content)
frontend/public/    media/ (portfolio images, client logos, brand assets), favicon
scripts/            build.sh, asset-extraction scripts used to cut images from the portfolio PDF
```

### API (all JSON)

- `GET /api/site` — public content (settings, texts, services, projects, productions, artists, posts, pages, clients, milestones, team, testimonials)
- `POST /api/contact` — contact form (rate-limited, honeypot)
- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `/api/admin/*` — authenticated CRUD (`projects`, `services`, `productions`, `artists`, `posts`, `pages`, `clients`, `milestones`, `team`, `testimonials`, `messages`, `texts`, `settings`, `media`, `users`, `account`, `stats`). Write requests require the `X-Requested-With: psiprod` header (CSRF protection).

Security: password hashing (`password_hash`), HttpOnly/SameSite session cookie, login rate limiting, upload MIME whitelist with no script execution in `uploads/`, private files (`config.php`, `.sql`, `.git`, `.ini`) blocked by `.htaccess`.
