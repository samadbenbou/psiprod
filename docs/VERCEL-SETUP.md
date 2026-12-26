# Vercel setup: AI, file storage, e-mail

How to configure the PSIPROD website and admin on Vercel so that every feature works. Nothing here needs a
change to `vercel.json` or `package.json`. Variables only apply to **new** deployments, so after changing
them go to **Deployments → ⋯ → Redeploy**.

## 1. Variables at a glance

| Variable | Needed for | How to get it |
| --- | --- | --- |
| `DATABASE_URL` | everything | Added by the Neon integration (Project → Storage) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | first admin account | Set by you; remove `ADMIN_PASSWORD` once you have signed in |
| `AI_TEXT_MODEL`, `AI_PHOTO_MODEL`, `AI_VOICE_MODEL` | optional: other models for the free AI (website texts, ID-card scan, voice) | Leave empty to use the defaults from `api/_lib/ai-free.js` |
| `ANTHROPIC_API_KEY` | optional, paid: AI for client messages, AI assistant | console.anthropic.com → API keys |
| `ANTHROPIC_MODEL` | optional model override | Leave empty to use the default from `api/_lib/ai.js` |
| `BLOB_READ_WRITE_TOKEN` | uploads (option A) | Added when you connect a Vercel Blob store |
| `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION` | uploads (option B) | Added by the Neon integration (Neon storage) or set by you for R2 / S3 |
| `S3_BUCKET`, `S3_PUBLIC_URL` | optional storage settings | See section 3 |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | e-mails (contact form, sending quotes and invoices, password reset) | Your mailbox (e.g. Hostinger) |
| `RESEND_API_KEY` | webmail: sending, scheduled sending | resend.com → API keys, permission **Full access** (see section 4) |
| `MAIL_WEBHOOK_SECRET` | webmail: receiving messages | Random string, also set in the service that forwards incoming mail |
| `WEBMAIL_JWT_SECRET` | optional, webmail sign-in | Random string; when empty the session secret is used. Changing it signs everyone out |
| `CRON_SECRET` | optional, calendar reminders by e-mail on time | Random string, also given to the scheduler (see section 4, Calendar) |
| `ZERNIO_API_KEY` | optional, social networks: the key can also be pasted in the admin | See section 4, Social networks |
| `META_APP_ID`, `META_APP_SECRET` | only without Zernio: Facebook and Instagram | See section 4, Social networks |
| `META_LOGIN_CONFIG_ID` | only if the Meta app uses "Facebook Login for Business" | Number of the login configuration |
| `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` | social networks: LinkedIn | See section 4, Social networks |
| `LINKEDIN_PAGES` | company pages on LinkedIn | `1` once LinkedIn has approved the Community Management API |
| `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | social networks: TikTok drafts | See section 4, Social networks |
| `SESSION_SECRET` | optional | Random string; when empty one is generated and kept in the database |

`.env.example` at the root lists the same variables for local development.

## 2. AI on Vercel

The AI features call their service from the server; the keys never reach the browser.

### Website texts, ID-card scan and assistant: free

**Cloudflare Workers AI: no key and no bank card.** 10,000 "neurons" a day are free. On the free plan the AI stops when they
are used up and comes back at 00:00 UTC; on a *Workers Paid* plan the excess is billed.

The site calls a small Worker, `psiprod-ai`, on PSIPROD's Cloudflare account (`cloudflare/ai-worker.js`). There is nothing to
set in Vercel: the Worker checks the identity token that Vercel signs for the site (Project → Settings → Security → **Secure
backend access with OIDC**, on by default) and refuses everything but the production site, previews included. The team and
project it accepts are written at the top of the file: change them there if the project moves or the team is renamed.

- **Test it:** /admin → Mon compte → IA gratuite → **Tester l'IA** (administrators) makes one short request for each use.
- **Update the Worker:** it is not deployed with the site. After a change:
  `npx wrangler deploy --config cloudflare/wrangler.jsonc`,
  or paste the file in Cloudflare → Workers & Pages → `psiprod-ai` → **Edit code** (its `AI` binding stays).
- **Outside Vercel**, or without the Worker: put a Workers AI token in `CLOUDFLARE_AI_TOKEN`.

| Use | Model (December 2026) | Neurons |
|---|---|---|
| Website texts, assistant | `@cf/openai/gpt-oss-120b` | 31,818 / 68,182 per million tokens in / out |
| ID-card scan | `@cf/qwen/qwen3.8-27b` | about 115 for one image with both sides |
| RC scan | `@cf/qwen/qwen3.8-27b` | about 185 for one page |
| Voice recordings | `@cf/openai/whisper-large-v3-turbo` | 47 per minute of audio |

Estimate: about 5 long articles in three languages a day. Cloudflare does not train on the content.

It is used by the ✨ buttons next to the website texts and by **Tout corriger avec l'IA**, which works in the three languages at once: on
**SEO** it clears every warning a text can clear, on an edit page or a list it corrects, fills the empty fields and writes the SEO. The
admin cuts long articles into parts and waits when it is asked to. These never use the paid key.

### Admin assistant and voice

The round button of the admin (or Ctrl/⌘ + J) takes a request in Moroccan Darija, French, Arabic or English, spoken or typed:
"صاوب ليا فاكتورة ل Atlas Films، مونطاج ب 5000 درهم", "sift lih la facture", "werri liya les factures li ma khellsouch".
It prepares quotes, invoices, clients, employees and e-mails, finds documents and opens pages.

- **Nothing is saved or sent before you press the button on the card.** When a name is not clear, the card asks which client it is.
- One command is one small request (`api/_lib/assistant-free.js`), so that it fits the free limits, which it shares with the website texts.
- The AI service receives what you say or type, the assistant's previous answers and a short summary of the cards of the conversation
  (client name, lines, amounts). The client list, the catalogue, search results and e-mail addresses found by the site are not sent.
- Speech: Chrome, Edge and Safari use the browser's own recognition (Google's or Apple's service). Elsewhere the recording goes to
  the free AI, which has no Darija of its own. Recordings are not stored by the site.
- E-mails leave from the company address of the commercial settings, with `RESEND_API_KEY` (or `SMTP_*`), and replies come back there.
  An invoice or a quote is sent as its online link.

### Client messages and photos in the assistant: Claude (optional, paid)

1. Create a key at **console.anthropic.com → API keys**. Set a monthly spend limit there (Billing → Limits).
2. Vercel → Project → **Settings → Environment Variables** → add `ANTHROPIC_API_KEY`, tick **Sensitive**, and
   select the environments that should have AI. When this guide was written the key was set for **Production**
   only, so AI buttons are hidden on Preview deployments. Add Preview too if you test there.
3. Redeploy.

What uses it:
- **✨ buttons** for live-chat replies and e-mails to clients (never for website texts on Vercel).
- **AI assistant**: requests with a photo.
- **RC scan** (client form; free AI): up to 3 pages (PDF or photos) of a company document of any country (RC, Kbis, RCS extract…) fill the client file for review. The
  document is sent to Cloudflare and is not stored by the site.
- **ID-card scan** (staff form; free AI, not this key): a photo of a Moroccan CIN fills the name (Latin and Arabic), CIN number, dates and
  address for review. The photo sent for the scan is not stored. CIN recto/verso images you choose to keep are stored
  privately in the database, never in the public media library.

Without this key, the AI buttons of client messages are hidden.

## 3. Uploaded files (media library)

The admin supports two kinds of storage. It picks Vercel Blob when `BLOB_READ_WRITE_TOKEN` is set, otherwise an
S3-compatible storage when its variables are set.

### Option B (current project): S3-compatible storage, e.g. Neon storage
The project's Neon integration already provides `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`,
`AWS_SECRET_ACCESS_KEY` and `AWS_REGION`. **There is nothing to add.** Earlier versions of the admin only knew Vercel
Blob, which is why uploads failed with "storage not configured".

How it works:
- The browser asks the API for a short-lived signed upload link and sends the file straight to the bucket, so
  large videos do not go through Vercel's 4.5 MB request limit. If the storage refuses uploads from the browser
  (CORS), files up to 4 MB go through the API instead.
- The bucket stays private. Files are served from `/api/media/f/<file>`, which redirects to a signed link valid
  for 7 days and is cached by the CDN.
- The bucket is the one named in `S3_BUCKET`, otherwise the store's existing bucket, otherwise a new private bucket
  called `psiprod-media` created on the first upload.
- If the bucket or a CDN in front of it is **public**, set `S3_PUBLIC_URL` (e.g. `https://media.psiprod.com`) and new
  uploads will use direct public links instead of signed redirects.

**Check it:** open **/admin → Media library → Test storage** (administrators). It shows the storage in use, the
bucket, and whether CORS, writing, reading and deleting a test file work. Variable *names* are listed, never values.

If the test shows `InvalidAccessKeyId` or `SignatureDoesNotMatch`, the platform may be overriding the `AWS_*`
names at runtime. Copy the same three values into `S3_ENDPOINT`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`
(these take precedence), redeploy and test again.

### Option A: Vercel Blob
Project → **Storage** → **Create** → **Blob** → **Public** access → connect it to the project. Vercel adds
`BLOB_READ_WRITE_TOKEN`; redeploy. When this variable exists it is used instead of the S3 storage, and files already
uploaded to the S3 bucket keep working.

## 4. E-mail

Set the `SMTP_*` variables (Hostinger example: host `smtp.hostinger.com`, port `465`, user and password of the
mailbox). Messages, chats and applications always appear in the admin even without e-mail.

### Webmail (mail.psiprod.com)

- Outgoing messages go through Resend. Scheduled messages wait at Resend (30 days at most), so cancelling or moving one
  needs a key with **Full access**: with a *Sending access* key, sending and scheduling work but cancelling is refused.
- Messages of the website's contact form go straight to the inbox of `contact@psiprod.com` (create it in
  **/admin → Comptes mail**; until then, to the first admin mailbox). This needs no variable.
- **Receiving e-mail from outside**: `/admin → Comptes mail → Réception des e-mails → Activer la réception` turns
  receiving on in Resend, creates the webhook and shows the MX record to add in **Vercel → Domains → psiprod.com**
  (the nameservers of psiprod.com are Vercel's; records at Hostinger have no effect). Delete the Hostinger MX records
  there: only one service can receive for the domain. Files stay at Resend and open from the message.
- Another forwarding service can also call `POST /api/mail/inbound` with the header `x-webhook-secret: MAIL_WEBHOOK_SECRET`.
- Spam is sorted on arrival; "Spam" and "Not spam" in the webmail teach the mailbox its own list of senders.
- Browser notifications need no variable: the keys are created on first use and kept in the database.
- "Ask AI" uses `ANTHROPIC_API_KEY`, like the admin.
- Images in signatures and messages use the storage of section 3.
- Someone who lost their phone and recovery codes: **/admin → Comptes mail → edit → turn off two-factor authentication**.

### Calendar (calendar.psiprod.com)

The calendar already works at `/calendar` on every domain of the project. To open it at its own address:

1. Vercel → Project → **Settings** → **Domains** → add `calendar.psiprod.com`.
2. Hostinger → **Domains** → psiprod.com → **DNS** → add the `CNAME` record that Vercel shows (name `calendar`).

People sign in with their webmail account (**/admin → Comptes mail**). The session belongs to one address, so someone
signed in on `mail.psiprod.com` signs in once more on `calendar.psiprod.com`.

- **Reminders by e-mail** are sent while somebody uses the calendar, at most once a minute. To send them on time at any
  hour, set `CRON_SECRET` and call `GET /api/calendar/cron` every 5 minutes with the header
  `Authorization: Bearer <CRON_SECRET>`, from an external scheduler or from a Vercel cron job (the Hobby plan only runs
  cron jobs once a day). Reminders already sent are never sent twice.
- **Other calendar apps** read a private `.ics` link (Google, Apple, Outlook) and external `.ics` links can be shown in the
  calendar. Two-way CalDAV is not included.
- **Client meetings** are in **/admin → Rendez-vous**: the shared "Client meetings" calendar, meetings linked to a client and
  bookings. Personal events are never shown there.
- **Video links** created automatically are rooms of PSIPROD Meet (below). A Google Meet link can be chosen instead once the
  Google account is connected, and a permanent link can be saved in the calendar settings.
- Dates of Moroccan religious holidays are estimates.

### PSIPROD Meet: video meetings

Meetings at `/meet/<code>`, without Google Meet: camera, microphone, screen, messages, a waiting room for clients (they need no
account), and a report in points at the end (PDF, French, English, Arabic). The person who creates the meeting is its organiser.

- **Nothing to set in Vercel.** The rooms are a Cloudflare Worker, `psiprod-meet` (`cloudflare/meet-worker.js`), on PSIPROD's
  account. It accepts only the production site (Vercel's identity token), so meetings do not open on previews.
- Sound and pictures go through **Cloudflare Realtime** (an SFU app and a TURN key, both named `psiprod-meet`). Free up to
  1,000 GB a month, then $0.05 per GB. Two people with their cameras use about 1 GB an hour, five people about 4 to 7 GB.
- What is said is written down by each person's own browser (Chrome and Edge on a computer: the recognition of Google or
  Microsoft), or by the free AI (Whisper, about 47 neurons a minute of speech, from the 10,000 free ones of the day). It is
  weak in Darija: the report keeps the words so that they can be checked. The team can turn it off in the room.
- What was said stays 30 days on Cloudflare, and with the report in the database. The sound and the picture are not recorded.
- To deploy the Worker again after a change: `npx wrangler deploy --config cloudflare/meet.jsonc` (the secrets `SFU_APP`,
  `SFU_SECRET`, `TURN_KEY` and `TURN_SECRET` stay). For another Worker, in tests: `MEET_WORKER_URL` and `MEET_WORKER_TOKEN`
  on the site, the same token as `SITE_TOKEN` in the Worker.
- The team chat makes its calls with `createCall`, `callState` and `endCall` (`api/_lib/meet.js`).

### Google account: Meet links and Google Calendar

One Google account serves the whole team. To connect it:

1. Open [Google Cloud](https://console.cloud.google.com) signed in with that account and create a project.
2. **APIs & Services → Library** → enable **Google Calendar API**.
3. **Google Auth Platform**: fill in the app name and e-mail, choose the audience **External**, then **Audience → Publish
   app**. While the app stays in "Testing", Google ends the connection after 7 days.
4. **Clients → Create client → Web application**, with one *Authorized redirect URI* per address where the calendar is used:
   - `https://psiprod.com/api/calendar/google/callback`
   - `https://mail.psiprod.com/api/calendar/google/callback`
   - `https://calendar.psiprod.com/api/calendar/google/callback`
5. Vercel → **Settings → Environment Variables**: add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then redeploy.
6. In the calendar, with an *admin* mailbox: **Sync your calendar → Connect Google**. Google warns that the app is not
   verified: **Advanced → Go to …**, then tick every permission.

- Each Meet link has an event in the Google Calendar of the account. It follows the PSIPROD event when that one is moved,
  renamed or deleted, and it is not shown twice here. Google does not write to the guests: invitations come from PSIPROD.
- The other events of the chosen Google calendars are read every 5 minutes while the calendar is open, from 60 days ago to
  one year ahead. They are read-only here, and block the bookings of the person who connected the account.
- The tokens are stored encrypted with the session secret: after changing `SESSION_SECRET`, connect the account again.

### Social networks (/admin/social)

Accounts connect directly, with an app of PSIPROD's own at each network (free), in **/admin → Réseaux sociaux → Comptes**.
Zernio is out of use at Samad's request (December 2026): its part of the page only shows while an account connected through it remains.

**With Zernio (hidden, see above).** [zernio.com](https://zernio.com) has the approved apps, so nobody creates one at each network:

1. Create an account on zernio.com, then an API key on zernio.com/dashboard/api-keys.
2. An administrator pastes it in **/admin → Réseaux sociaux → Comptes**: it is checked, then kept encrypted in the database.
   Or set `ZERNIO_API_KEY` on Vercel, which comes first.
3. **/admin → Réseaux sociaux → Comptes → Connecter**, network by network (administrators and marketing directors, in a browser
   or in the app).

Free for 2 accounts, then $6 per account and month (December 2026; the prices are on zernio.com). One Facebook page and one
Instagram count as two. Removing an account in the admin also closes it at Zernio. The texts, files and numbers of these accounts
go through Zernio; the calendar, drafts, hashtags and queue stay in PSIPROD. TikTok posts are published directly. The code is
`api/_lib/social-zernio.js`.

**Directly: an app of PSIPROD's own at each network** (free, more work).

An administrator types its two keys in **Comptes → Connexion directe → Préparer**: they are kept encrypted in the database. The
variables of section 1 do the same and come first. In the phone and Mac apps the sign-in opens in the browser, which hands the
answer back to the app.

Every network wants an app created in its developer portal by somebody who manages PSIPROD's accounts. The redirect address is
the same everywhere: `https://psiprod.com/admin/social/connect` (without www). After adding the variables on Vercel, redeploy, then
**/admin → Réseaux sociaux → Comptes → Connecter** (administrators and marketing directors, in a browser).

- **YouTube** uses the Google client of the calendar (`GOOGLE_CLIENT_ID`). In the same Google Cloud project: enable **YouTube
  Data API v3** and add the redirect address to the client. Videos are public, 100 a day at most.
  A photo or a text alone is a Community post: Google keeps that API for a few partners until 2027, so the post page gives the
  text, the photos and the link to finish it on YouTube.
- **Facebook and Instagram**: [developers.facebook.com](https://developers.facebook.com) → create an app of type *Business* →
  add *Facebook Login* and the redirect address → copy the App ID and secret → fill in the privacy policy address → switch the
  app to **Live** (in Development mode, posts are only seen by the people of the app). No App Review for pages managed by
  somebody who has a role in the app. Permissions to add in the app: `pages_show_list`, `business_management`,
  `pages_read_engagement`, `pages_manage_posts`, `pages_read_user_content`, `pages_manage_engagement` (first comment), `instagram_basic`,
  `instagram_content_publish`, `instagram_manage_comments` (first comment), `instagram_manage_insights`. The Instagram account must be *professional* and linked to the Facebook page.
- **LinkedIn**: [developer.linkedin.com](https://developer.linkedin.com) → create an app linked to the company page → add
  *Share on LinkedIn* and *Sign In with LinkedIn using OpenID Connect*: posts go to the profile of the person who connects, and
  the connection is made again every 60 days. For the company page, ask for the *Community Management API* (in an app of its
  own, LinkedIn reviews it), then set `LINKEDIN_PAGES=1`.
- **TikTok**: Sandbox mode is enough, without TikTok's review: up to 10 accounts, added under *Target users*.
  [developers.tiktok.com](https://developers.tiktok.com) → create an app with *Login Kit* and *Content Posting API*
  (scope `video.upload`) and verify the domain `psiprod.com` for photos. Posts arrive as drafts in the TikTok app: TikTok
  refuses public posting to tools made for a company's own accounts. 5 drafts a day at most.

What the page adds to a post, by network:

| | Facebook | Instagram | YouTube | LinkedIn | TikTok |
|---|---|---|---|---|---|
| Hashtags at the end of the text | up to 30 | the first 5 (Instagram's limit since December 2025) | the first 15, also as keywords | up to 30 | up to 30, or in the text to copy without Zernio |
| Text of its own | yes | yes | yes | yes | yes |
| First comment | yes | yes | with Zernio | with Zernio | – |
| Story | yes | yes | – | – | – |
| Cover of the video | with Zernio | Reels | channel verified by phone | yes | – |
| Description of a photo | yes | yes | – | with several photos | – |
| Photo too tall or too wide | as it is | on a blurred background, nothing cut | as it is | as it is | as it is |
| Collaborators | – | 3 at most | – | – | – |

Scheduled posts leave on time thanks to a small Cloudflare Worker, `psiprod-clock` (`cloudflare/clock-worker.js`), deployed with
`npx wrangler deploy --config cloudflare/clock.jsonc`. Without it they leave when somebody has the admin open.
Tokens are encrypted with the session secret: after changing `SESSION_SECRET`, connect the accounts again.

## 5. New public routes (handled by `api/render.js`, no `vercel.json` change)

| Path | What it is |
| --- | --- |
| `/q/<code>` | Dynamic QR codes: redirect or landing page (vCard, event, links…), with scan statistics |
| `/v/<token>` | Authenticity page opened by the QR code printed on quotes and invoices |
| `/book/<name>` | Booking link: a client chooses a free time |
| `/booking/<token>` | The client's own booking: move or cancel |
| `/rsvp/<token>` | Answer to an invitation |
| `/meet/<code>` | Video meeting (PSIPROD Meet) |
| `/api/media/f/<file>` | Files stored in the S3-compatible storage |

These pages are never indexed by search engines (`X-Robots-Tag: noindex`).
