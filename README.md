# Field of Soma

Movement and somatic education practice by Kirti Verma. Field of Soma offers gentle movement practices including Somatic Movement Therapy, Tai Chi, and Creative Movement to help release long-held tension and reconnect with somatic awareness.

Live website: [fieldofsoma.vercel.app](https://fieldofsoma.vercel.app)

---

## Overview

Field of Soma is a complete digital home for Kirti Verma's movement education work. It pairs a calm, editorial frontend with an interactive admin suite and a Node.js + Fastify backend connected to MongoDB.

Key areas of the site:
* **The Practices**: Detailed guides covering Somatic Movement Therapy, Tai Chi, and Creative Movement.
* **Recorded Classes**: On-demand video lessons with preview snippets, duration, and direct purchasing.
* **Session Bookings**: Private 1:1 sessions and group workshop bookings with calendar integration.
* **Essays and Notes**: Editorial library of writings on somatic awareness, pandiculation, and movement science.
* **Admin Dashboard**: Private administrative interface (`/admin`) for managing bookings, orders, student reviews, classes, writings, and profile settings.
* **Resilient Contact Forms**: Inquiry forms backed by Nodemailer via Hostinger SMTP, with serverless failover and client-side fallback.

---

## Tech Stack

### Frontend
* **React 19** with **Vite 6**
* **React Router v7** for single-page routing
* **Tailwind CSS v4** for clean, bespoke styling
* **Motion** for gentle, physics-based micro-interactions
* **Lenis** for smooth kinetic scrolling
* **Phosphor Icons** for minimalist iconography

### Backend and APIs
* **Fastify 5**: High-performance HTTP server running on Node.js
* **MongoDB 7** (Atlas in production): classes, writing, orders, messages, bookings, reviews, subscribers, sessions and rate limits
* **Nodemailer**: SMTP for sign-in codes, receipts and form messages
* **Razorpay** for payments, **Bunny Stream** for signed video links, **Bunny Storage** for admin photos
* **One Vercel function** (`api/index.js`) serves every `/api` route with the same app as local development

### Performance and SEO
* **Custom Static Pre-renderer** (`scripts/prerender.mjs`): Generates social preview tags and static HTML heads for every route at build time.
* **Sitemap and AI files**: the pre-renderer also writes `sitemap.xml`, `llms.txt` and `llms-full.txt` from the published content, so new classes and writing are listed by themselves.
* **House Rules Checker** (`scripts/check-copy.mjs`): Enforces typography integrity and prevents copy drift.

---

## Architecture and Project Structure

```
FieldOfSoma/
├── api/
│   └── index.js          # The one Vercel function: hands every /api request to backend/app.js
├── backend/
│   ├── app.js            # Fastify app: routes, cross-site check, security headers, error log
│   ├── server.js         # Local entry point (port 3001)
│   ├── config/db.js      # MongoDB connection and indexes
│   ├── middleware/       # Admin sessions, rate limits, input cleaning
│   ├── routes/           # auth, admin, content, payments, account, email, webhooks, errors
│   ├── services/         # Razorpay, Bunny, photos, sign-in codes, records, seeding
│   └── mailer.js         # Email through SMTP
├── scripts/
│   ├── content-snapshot.mjs  # Copies published content from the database into the build
│   ├── db-setup.mjs          # Indexes and first content for a new database
│   ├── admin-password.mjs    # Prints ADMIN_PASSWORD_HASH for a new password
│   ├── prerender.mjs     # Page heads, crawler text, sitemap.xml, llms.txt, llms-full.txt
│   ├── feed.mjs, check-copy.mjs
├── tests/                # node:test API and security tests (npm test)
├── src/
│   ├── admin/            # The admin (/admin): pages, store (saves record by record), stats
│   ├── components/       # Shared UI
│   ├── content/          # Built-in content, plus overlay.js and live.js for published content
│   ├── lib/              # Forms, payments, purchases, error reporting, analytics
│   ├── pages/            # Public pages
│   ├── App.jsx           # Routes
│   └── main.jsx          # Entry point
├── vercel.json           # Rewrites, the API function, security headers
└── vite.config.js        # Build config and the local /api proxy
```

---

## Getting Started

### Prerequisites
* Node.js 20 or higher
* npm or pnpm
* MongoDB (optional for local mock mode; required for persistent backend storage)

### Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/i-shubham24/FieldOfSoma.git
   cd FieldOfSoma
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Set up environment variables:
   ```bash
   cp backend/.env.example .env.local
   ```
   Every setting is explained in that file. For local work you need only `MONGODB_URI`
   (a local MongoDB or an Atlas cluster) and `ADMIN_PASSWORD` (plain text is allowed
   locally). Add `ADMIN_EMAIL_CODE=off` to skip the emailed sign-in code while testing.

4. Create the database indexes and the site's first content:
   ```bash
   npm run db:setup
   ```

---

## Running Locally

### 1. Start the Frontend Development Server
```bash
npm run dev
```
The site will run at `http://localhost:5173`.

### 2. Start the Fastify Backend
In a separate terminal:
```bash
npm run backend
```
The Fastify server will listen on `http://localhost:3001`. The Vite dev server proxies requests made to `/api/*` directly to `http://localhost:3001`.

### 3. Test Email Delivery
Verify your SMTP credentials anytime by sending a test message:
```bash
npm run test:email
```

### 4. Tests and Checks
```bash
npm test            # API and security tests (uses a throwaway field_of_soma_test database)
npm run audit       # security tests only, including a scan of the built site for secrets
npm run check:copy  # house rules for copy and typography
```

### 5. Production Build
Build the client, generate sitemaps, and prerender page headers:
```bash
npm run build
```
Preview the built artifacts:
```bash
npm run preview
```

---

## Admin Panel

The administrative panel is accessible at `/admin`.

Features:
* **Dashboard**: Key metrics for bookings, pending inquiries, class purchases, and recent activity.
* **Inbox**: Form submissions and inquiry details.
* **Bookings**: Manage private 1:1 sessions, status changes, and student contacts.
* **Recorded Classes**: Edit pricing, video links, descriptions, and class availability.
* **Reviews**: Moderate and curate student testimonials shown on the website.
* **Orders**: Track purchases of recorded classes.
* **Writing**: Draft and publish somatic movement notes and essays.
* **Settings and Profile**: Update teacher biography, credentials, photo, social links, and legal policies.

How it saves and publishes:
* **Sign-in**: Kirti's email and password, then a 6-digit code emailed to her. The session is an HttpOnly cookie that lasts 12 hours. The password is never stored in the code: `npm run admin:password` prints a salted hash for `ADMIN_PASSWORD_HASH`.
* **Saving**: each change saves only the record it touched (`PUT /api/admin/records/...`), so a message or order that arrives while the admin is open is never overwritten. The admin refreshes every minute and when the window gets focus.
* **Publishing**: classes, writing, testimonials, the schedule, the profile and policies show on the public site after **Update the website**. That calls the Vercel deploy hook, and the build copies the published content from the database into the prerendered pages (`scripts/content-snapshot.mjs`). Prices charged at checkout are fixed at the same moment.
* **Without a backend** (local only): the admin offers a sample preview kept in the browser.

Buyers have no password either. On `/login` they enter the email they paid with, get a code, and their classes open on that device.

---

## House Rules and Editorial Principles

The codebase adheres to strict editorial rules checked automatically by `scripts/check-copy.mjs`:
* **Zero em-dashes and zero en-dashes**: Use colons, commas, parentheses, or separate sentences instead.
* **No spaced hyphens in copy**: Spaced hyphens are not used as dashes in visible copy.
* **No pill buttons**: Avoid rounded-full styling, preferring architectural borders and subtle radiuses.
* **Calm editorial language**: Marketing buzzwords are forbidden in written copy.

---

## Deployment

Everything runs on Vercel: the static site, plus one function (`api/index.js`) that serves every `/api` route with the same Fastify app used locally (`backend/app.js`).

### Going live, step by step
1. **Database**: create a MongoDB Atlas cluster (the free tier is enough to start). Allow access from anywhere (`0.0.0.0/0`), since Vercel has no fixed address, and use a database user with a long password. Set `MONGODB_URI`, then run `npm run db:setup` once against it.
2. **Admin password**: run `npm run admin:password` on your own computer and set the printed `ADMIN_PASSWORD_HASH` in Vercel. Set `ADMIN_EMAIL`.
3. **Email**: set the `SMTP_*` values and check them with `npm run test:email`. In the domain's DNS add the records the mail host gives you: SPF (`v=spf1 include:... ~all`), DKIM, and a DMARC record such as `v=DMARC1; p=quarantine; rua=mailto:info@fieldofsoma.com`. Without them, codes and receipts land in spam.
4. **Payments**: set the Razorpay keys (test keys first), `ENTITLEMENT_SECRET`, and the webhook described in `backend/.env.example`. Make a test purchase, refund it from the admin, then switch to live keys.
5. **Videos and photos**: set the Bunny Stream and Bunny Storage values. Upload each lesson's video from the class editor.
6. **Publishing**: create a deploy hook for the main branch and set `VERCEL_DEPLOY_HOOK_URL`.
7. **Bookings and newsletter** (optional): `VITE_BOOKING_URL`, `CAL_WEBHOOK_SECRET`, `BUTTONDOWN_API_KEY`.
8. **Visitor counts** (optional): turn on Web Analytics in Vercel and set `VITE_ANALYTICS=vercel`.
9. Open `/admin` → Settings. **What is connected** shows a tick for each part that is set up, and how many browser errors were logged this week.

Errors from visitors' browsers are logged to the database for 30 days (`/api/client-errors`). For outage alerts, point a free uptime checker (UptimeRobot or Better Stack) at `https://www.fieldofsoma.com/api/health`.

---

## License

Private and proprietary. All rights reserved by Kirti Verma (Field of Soma).
