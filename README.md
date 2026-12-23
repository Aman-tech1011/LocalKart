<div align="center">

# 🛒 LocalKart

![Typing SVG](https://readme-typing-svg.demolab.com?font=Fira+Code&size=26&pause=1000&color=22C55E&center=true&vCenter=true&width=600&lines=Good+finds.+Right+on+campus.;Buy.+Sell.+Repeat.;Campus+marketplace%2C+reimagined.)

### Campus marketplace — buy & sell within your university, securely.

[![Live Frontend](https://img.shields.io/badge/🌐_Live_Frontend-localkart--jet.vercel.app-22C55E?style=for-the-badge)](https://localkart-jet.vercel.app)
[![Live Backend](https://img.shields.io/badge/⚡_Live_API-localkart--backend--cyz6.onrender.com-000000?style=for-the-badge)](https://localkart-backend-cyz6.onrender.com)
[![MongoDB Atlas](https://img.shields.io/badge/Database-MongoDB_Atlas-47A248?style=for-the-badge&logo=mongodb&logoColor=white)](https://www.mongodb.com/atlas)
[![React](https://img.shields.io/badge/Frontend-React_18-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev)
[![Node.js](https://img.shields.io/badge/Backend-Node.js_%2B_Express-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org)

</div>

---

## 🚀 Live Links

| | URL |
|---|---|
| 🌐 **Frontend (Vercel)** | [https://localkart-jet.vercel.app](https://localkart-jet.vercel.app) |
| ⚡ **Backend API (Render)** | [https://localkart-backend-cyz6.onrender.com](https://localkart-backend-cyz6.onrender.com) |
| 🗄️ **Database** | MongoDB Atlas — FREE M0 cluster `localkart` (AWS ap-south-1, Mumbai) |
| 💻 **Repository** | [r1shabhsharma05/LocalKart](https://github.com/r1shabhsharma05/LocalKart) |

> **Note:** The backend runs on Render's Free plan, which sleeps after ~15 minutes of inactivity (~50 s cold start on the first request after waking). A scheduled workflow (`.github/workflows/keepalive.yml`) pings `GET /api/health` every 10 minutes to keep it warm — it never runs on pull requests, so it can't block a merge, and a failed ping never fails the run. It does not guarantee zero cold starts: the first request after a fresh deploy, or after a missed ping, can still be slow. The frontend loads instantly on Vercel.

---

## ✨ What is LocalKart?

LocalKart is a **full-stack campus marketplace** where students buy and sell pre-owned items — mobiles, laptops, audio gear, books, cycles and more — safely within their own university. No online payments, no delivery: students agree on a price, meet on campus, and hand over the item in person.

**Core idea:** real listings from real students, with demo listings filling empty categories so the marketplace never looks dead.

---

## 🎯 Features

### 🛍️ Marketplace
- **Browse live listings** — search, category and price filters plus sorting (newest, price low→high, price high→low) run on the server, so results cover every listing, not just the pages already loaded
- **12 categories** — Mobiles, Laptops, Audio, Books, Cycles, and 7 more
- **Seller profiles & reviews** — every seller has a public profile (`/seller/:userId`) with their active listings, average star rating and buyer reviews; seller names on cards and listing pages link to it. Only the buyer of a completed sale can review that seller, once per purchase. API: `GET /api/users/:id/profile`, `POST /api/reviews`
- **Saved listings** — signed-in students tap the heart on any listing card to save it for later; saved listings live under Profile → Saved listings (`/saved`), most recently saved first. API: `GET /api/users/me/saved`, `POST /api/users/me/saved/:productId`, `DELETE /api/users/me/saved/:productId` (save/unsave are idempotent; malformed id → 400, missing product → 404, logged out → 401)
- **Notifications** — a bell in the navbar with an unread badge; purchase requests, confirmed sales, new reviews and messages create in-app notifications (`GET /api/notifications`, mark one or all read). Message notifications collapse per conversation so a chatty thread stays one bell item. Saved listings also alert on price drops: when a seller lowers the price of an active listing, everyone who saved it gets a notification with the old and new price
- **Category rails** — the homepage shows a separate horizontal rail for each category
- **Edit listings** — sellers edit title, description, category, price, condition and meetup area inline from the dashboard (`PUT /api/products/:id`, owner only). While a purchase request is pending, detail edits are refused (409) so the agreed deal cannot change under the buyer
- **120 demo listings** — 10 in each category, plus 10 demo sellers (seed with `npm run seed:demo`)
- **Real listings first** — each real listing replaces one demo listing from the same category; categories without real listings keep their demo products
- **Auto-refresh** — listings refresh every 15 seconds and when the browser tab gets focus
- **Similar listings** — every product page ends with up to 8 recommendations (`GET /api/products/:id/similar`): same category, still active, same campus first, closest price first, real listings before demo ones
- **Mascot logo, floating pill navbar and dark sign-in card** — the graduation-cap bag mascot is the navbar logo and favicon; the navbar is a floating white pill (pattern adapted from HextaUI Navbar 1 on 21st.dev) with a one-row mobile layout; login/signup use a dark glass card (HextaUI SignIn1 pattern) wired to the real auth endpoints and OTP flow
- **AI listing assistant** — "Write with AI" on the sell page drafts the title and description from the item name, category and condition (`POST /api/ai/listing-draft`, login required; Gemini when configured, honest template fallback otherwise, seller edits before publishing). Smooth scrolling via Lenis, and product cards carry a cursor spotlight glow (React Bits SpotlightCard pattern)
- **Admin dashboard** — users with the `admin` role (set directly in the database; signup can never create one) get `/admin`: campus stats (users, listings, active, sold, open reports) and report review with resolve + remove-listing actions (`GET /api/admin/stats`, `GET /api/admin/reports`, `PATCH /api/admin/reports/:id/resolve`, `DELETE /api/admin/products/:id`)
- **E2E smoke tests** — Playwright against the production build with a mocked API (`cd frontend && npm run build && npm run e2e`): home listings, product page, sign-in eye toggle + empty email, and buy-page search
- **Architecture docs** — system diagram, auth/chat/sale-flow design and deployment notes in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md); footer columns wrap on mobile instead of overflowing the page
- **Stale-tab recovery** — after a redeploy, an old tab that requests a removed lazy chunk reloads once automatically instead of crashing on a blank page (`vite:preloadError` handler with a loop guard)
- **Transitions.dev motion** — navbar search clear dissolves per word with a glow streak ("Input clear with dissolve"), and saving a favourite pops the heart with an 8-dot particle burst ("Like button"); both respect `prefers-reduced-motion`
- **Purchase history** — the dashboard lists everything you bought or asked to buy (`GET /api/users/me/purchases`, login required), each marked Purchased or Waiting for seller, with links to the item (review it after a completed sale) and the seller profile
- **Paginated listings API** — `GET /api/products` returns one page at a time (`?limit=` default 50, max 100, `?offset=` default 0; invalid values answer 400), the body stays a plain array, and an `X-Has-More: true/false` header says whether another page exists; the homepage and Buy page load further pages with "Load more listings". Each page is cached separately in Redis when configured. Filters compose with pagination: `?search=`, `?category=`, `?minPrice=`/`?maxPrice=`, `?college=`, and `?sort=newest|price_asc|price_desc` (default `newest`; an unknown sort answers 400). Changing any filter in the UI resets back to the first page

### 🔐 Auth & Security
- **Email verification codes** — signup requires a 6-digit code sent by email (expires in 10 min, 5 attempts max, 1-min resend cooldown, max 5 codes/hour)
- **Strong passwords** — at least 10 characters, must include an uppercase letter, a number, and one of `@`, `,`, `.`, or `/`
- **Cookie sessions** — login uses signed HttpOnly cookies; the session JWT is never stored in `localStorage`
- **CSRF protection** — every mutating API request requires a CSRF token
- **Rate limits** — auth endpoints have IP-based rate limits (process-local store). The per-user chat limit (30 messages/min) and the homepage listings cache (60s TTL, `X-Cache: HIT/MISS` header, invalidated on listing create/update/purchase/sale/delete) use Upstash Redis when `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` are set, so the cap holds across Render instances; without them the limiter stays process-local and listings are never cached
- **Password reset** — reset from the login page using an email code
- **Email delivery failures are honest** — if Brevo rejects an OTP/reset send, the API answers 503 ("Could not send the verification email…") instead of pretending a code is on its way, the log line carries the Brevo HTTP status + error code (never the code itself or the API key), and the failed send does not burn the 1-min cooldown or the 5/hour quota, so an immediate retry works. Note: a Brevo-side block (e.g. Brevo IP security rejecting the host) is fixed in the Brevo dashboard — authorize the backend's IPs there — not in code
- **Production cookies** — marked `Secure` over HTTPS; configure `FRONTEND_URL` for separate frontend origins

### 💬 Buying & Selling
- **List an item** — up to 5 photos per listing (stored locally in `/uploads`, or Cloudinary for hosted images)
- **Manage listings** — toggle live/sold state from the dashboard
- **Buyer–seller chat** — buyers sign in to message the student seller; new messages arrive instantly over Socket.io (same JWT-cookie session as REST, no unauthenticated sockets) while the chat is open; the old 5s poll is only the fallback if the socket drops. Opening a chat marks the other side's messages read, and the sender's ticks flip from ✓ sent to ✓✓ read live over the socket. The navbar shows an unread-message badge on Messages (with a dot on the profile avatar), fed by `GET /api/messages/unread-count` and updated live over the socket. A chat opens on the newest 50 messages; older ones load with "Load older messages" (`GET /api/messages?before=<message-id>`, `X-Has-More` header, default limit 50, max 100) without moving the scroll position. Photos can be shared in chat: the attach button uploads one JPG/PNG/WEBP photo (5 MB max) to `POST /api/messages/upload` — same multer + magic-byte rules as listing photos, Cloudinary first with a local `/uploads` fallback — and the message then carries only the URL the server returned (a raw user-supplied image URL is rejected); the photo renders as a thumbnail in the bubble, click opens it full-size. If the receiver is offline, the first unread message in a conversation also triggers one Brevo email alert (sender name, listing title, a short snippet, and a link to the chat); later unread messages in the same conversation send nothing, and a Brevo failure never blocks the message send. The chat header also has Block (turns to Unblock) and Report (spam / abusive / scam / other) — blocking stops new messages either way with a neutral error that never says who blocked whom, and reports are stored for later review (no admin review UI yet, no auto-ban). A live "Typing…" indicator shows while the other side writes (ephemeral socket relay, throttled on both ends, sender identity taken from the authenticated socket, never stored). Sending is rate-limited per user — 30 messages a minute (keyed by the logged-in user, not the IP, so campus NAT never blocks roommates; over the limit answers 429 with a Retry-After header and the chat shows the server's message).
- **Sale flow** — buyer sends an "I bought this item" request → seller confirms from their dashboard → LocalKart marks it sold and notifies the buyer in chat
- **Safe handover** — agree on payment and a safe campus handover directly; LocalKart does not process online payments or provide delivery

### 🎨 Experience
- **Light & dark themes** — follows the system theme preference, with a manual switch
- **Polished UI** — refreshed navigation, multi-column footer, responsive layout

---

## 🧱 Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 18 + Vite 6.4.5 |
| **Backend** | Node.js + Express |
| **Database** | MongoDB (Mongoose 8) — Atlas M0, AWS ap-south-1 |
| **Cache / Rate limits** | Upstash Redis (REST, optional — free tier) |
| **Auth** | JWT + signed HttpOnly cookie sessions + CSRF |
| **Uploads** | multer (local `/uploads`) + Cloudinary (optional) |
| **Email** | nodemailer SMTP (Gmail app password) |
| **AI (optional)** | Google Gemini |
| **Deploy — Frontend** | Vercel (Hobby) |
| **Deploy — Backend** | Render (Free, Node, Singapore) |

---

## 📁 Project Structure

```
LocalKart/
├── frontend/                 # React 18 + Vite app
│   ├── src/
│   │   ├── api/axios.js      # API client (uses VITE_API_URL in production)
│   │   └── components/       # MarketplaceImage, theme, nav, footer…
│   └── vite.config.js
├── backend/                  # Node.js + Express API
│   ├── config/               # db.js, cloudinary.js, multer.js
│   ├── controllers/          # auth, product, message, AI
│   ├── middleware/           # CSRF, rate limits, image validation
│   ├── models/               # User, Product, Review, Message,
│   │                         #   EmailVerification, PasswordReset
│   ├── routes/               # API routes
│   ├── scripts/seedDemoData.js
│   ├── uploads/              # local listing photos
│   └── server.js             # entry point (PORT 6002 locally)
├── .env.example
└── README.md
```

---

## ⚙️ Getting Started (Local)

### 1. Install dependencies

```bash
npm --prefix frontend install
npm --prefix backend install
```

### 2. Configure the backend

```bash
cp backend/.env.example backend/.env
```

Set these in `backend/.env`:

| Variable | What it is |
|---|---|
| `MONGO_URI` | MongoDB Atlas SRV string (or local MongoDB URI) |
| `JWT_SECRET` | Cryptographically random secret, at least 32 bytes |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASSWORD` | SMTP for verification codes (Gmail → use an **app password**, not your account password) |
| `EMAIL_FROM` | Sender address for verification emails |
| `FRONTEND_URL` | Exact frontend origin (comma-separated origins supported) |
| `CAMPUS_NAME` | Enforce one university for all visitors (optional — when omitted, students are scoped by the college name given at registration; public browsing is not locked to one campus) |
| `DEMO_SEED_PASSWORD` | Password for the 10 demo sellers |
| `CLOUDINARY_*` | Optional hosted image uploads |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | Optional AI features |

### 3. Run it

```bash
npm run dev          # from the project root
```

- Backend + API: `http://localhost:6002`
- Frontend (Vite, if run separately): usually `http://localhost:5173` — it connects to the backend automatically. For a custom backend port, set `VITE_BACKEND_PORT` in the frontend environment or set `VITE_API_URL` to the full API URL.

### 4. Seed demo data (optional)

```bash
npm run seed:demo    # from backend/ — needs DEMO_SEED_PASSWORD set
```

Seeds **120 sample listings** (10 per category) and **10 demo sellers**. Demo logins: `seller01@localkart-demo.test` … `seller10@localkart-demo.test` — all use the configured demo password. **Keep these demo credentials local and change them before deployment.**

---

## 📊 Load testing

k6 (REST) + a Node driver (Socket.io) live in `load-tests/` — see
`load-tests/README.md` for commands, thresholds, and the method. No
writes, no live accounts: authenticated runs use throwaway users in an
in-memory MongoDB; live runs hit public read endpoints only.

Latest measured (2026-11-30, k6 v0.57.0): local REST mix 25 VUs / 60 s —
p95 12.55 ms, 0 failures; local sockets 20/20 connected (p95 138 ms),
11/11 messages delivered (p95 87 ms). Live Render free tier (commit
`ca46acf`): 10 VUs p95 881 ms, 0 failures; 50 VUs p95 2250 ms — breaches
the 2000 ms target with 0 failures, so the free tier saturates on
latency, not errors. 100–500 VUs were not attempted live.

## ⚡ Lighthouse

Measured 2026-11-30 with Lighthouse 13.6.0 (Chrome 159, mobile
emulation). Live site (https://localkart-jet.vercel.app, pre-fix):
Performance **61 / 84 / 68** across three runs, Accessibility 94,
Best Practices 96, SEO 83 — the spread is LCP (2.9–7.3 s), driven by
backend/proxy latency, not the code. After this change, the local
production build scores Performance **93 / 98**, Accessibility 100,
Best Practices 96, SEO 100 (LCP 0.8 s). The live number must be
re-measured after this PR merges and the Vercel deploy picks it up —
it is not claimed here. Full method, per-run numbers, and what was
(and was not) fixed: `docs/LIGHTHOUSE_LIVE_2026-11-30.md`.

## 📡 Monitoring

Sentry reports unhandled errors from both sides, env-gated: with no DSN
set, Sentry never initialises and the app behaves exactly as today.

- Backend (`backend/utils/sentry.js`, `@sentry/node`): initialised in
  `server.js` when `SENTRY_DSN` is set; the Express error handler
  forwards 500s to Sentry (4xx client errors are not reported).
  Performance tracing is off by default
  (`SENTRY_TRACES_SAMPLE_RATE=0`).
- Frontend (`frontend/src/sentry.js`, `@sentry/react`): initialised in
  `main.jsx` when `VITE_SENTRY_DSN` is set (Vercel build-time env var);
  tracing off. No error boundary was added — Sentry's global handlers
  capture unhandled errors and rejected promises.

Env vars: `SENTRY_DSN` (Render, backend), `VITE_SENTRY_DSN` (Vercel,
frontend), optional `SENTRY_TRACES_SAMPLE_RATE`. DSNs live only in the
Sentry project settings for `localkart-backend` / `localkart-frontend`
(https://localkart.sentry.io) — never commit a real one. A live event
has not been verified yet: that needs the real DSN set on Render/Vercel
after this PR merges.

### UptimeRobot (not created yet)

| Monitor | URL | Check | Interval |
|---|---|---|---|
| LocalKart frontend | https://localkart-jet.vercel.app | HTTP 200 | 5 min |
| LocalKart backend | https://localkart-backend-cyz6.onrender.com/api/health | HTTP 200 + keyword `"status":"ok"` | 5 min |

Creating these monitors is a separate browser step in Rishabh's
UptimeRobot account — this PR only records the spec.

## 🔷 TypeScript (tooling + contracts only — NOT a migration)

**This repo is NOT "migrated to TypeScript".** The backend is plain
JavaScript with no build step, and every frontend file is still `.jsx`.
What Step 8a added is typecheck tooling plus typed API contracts:

- `frontend/tsconfig.json` (`strict: true`, `allowJs: true`,
  `checkJs: false` — JS files stay JS, zero renames) and a
  `typecheck` script (`npm run typecheck` → `tsc --noEmit`).
  It is deliberately NOT part of `npm run build`: `vite build` is
  unchanged, so Vercel/Render behaviour is identical.
- `frontend/src/types.ts`: DTOs for the API responses the frontend
  consumes (products, messages, auth user, unread count, price
  suggestion, …), each derived from the backend controllers and
  Mongoose models — not guessed. Axios call sites reference them
  through JSDoc annotations (editor hints only: `checkJs: false`
  means `tsc` does not check `.jsx` files, so a drift between a DTO
  and the live API is caught by the tests, not by the compiler).
- `frontend/src/vite-env.d.ts` (`vite/client` types).

CI runs on every pull request: `typecheck.yml` (`npm run typecheck`),
`test.yml` (backend tests + frontend tests + `vite build`), and
`pr-review.yml`, which posts one auto-updated summary comment per PR
(files changed, areas touched, review checklist). CodeRabbit
(`.coderabbit.yaml`) adds a line-by-line AI review on top once its
GitHub App is installed on the repo — free for public repos, no API
key needed.

## 🌍 Production Deployment

### Backend — Render

| Setting | Value |
|---|---|
| Service | Web Service, Node, Free plan |
| Region | Singapore |
| Repo / Branch | `r1shabhsharma05/LocalKart` — `feat/atlas-connect-run` |
| Root Directory | `backend` |
| Build Command | `npm install` |
| Start Command | `node server.js` |
| Env vars | All of `backend/.env` (MONGO_URI, JWT_SECRET, SMTP_*, CLOUDINARY_*, GEMINI_*, DEMO_SEED_PASSWORD) with `NODE_ENV=production` and `FRONTEND_URL=https://localkart-jet.vercel.app` |

### Frontend — Vercel

| Setting | Value |
|---|---|
| Project | `localkart` (Hobby) |
| Repo / Branch | `r1shabhsharma05/LocalKart` — `feat/atlas-connect-run` (promoted to Production) |
| Root Directory | `frontend` |
| Framework | Vite — Build `npm run build`, Output `dist` |
| Env var | `VITE_API_URL=https://localkart-backend-cyz6.onrender.com/api` |

> The frontend's API client uses relative `/api` on localhost, so `VITE_API_URL` **must** be set at Vercel build time or all API calls 404. The backend's CORS allows only the origins in `FRONTEND_URL`, so it must list the exact Vercel domain.

For a production build locally: build the frontend with `npm run build` and start the backend with `NODE_ENV=production npm start` from `backend/`. Serve over HTTPS (production cookies are `Secure`). Use a managed MongoDB URI and a strong JWT secret, and configure the same `CAMPUS_NAME` for strict single-university access.

---

## 🛡️ Security Notes

- Never commit `backend/.env` — it is gitignored. Use `backend/.env.example` as the template.
- Rotate `JWT_SECRET` and SMTP credentials if they are ever exposed.
- The default rate-limit store is process-local — use a shared store when deploying multiple backend instances.
- Configure Express to trust only your actual reverse proxy if deploying behind one.
- Keep the frontend and API on the same site in production, serve over HTTPS, and set `FRONTEND_URL` for separate frontend origins.

---

<div align="center">

**Built for students, by students. 🎓**

[🌐 Open LocalKart](https://localkart-jet.vercel.app) · [⚡ API](https://localkart-backend-cyz6.onrender.com) · [💻 Repo](https://github.com/r1shabhsharma05/LocalKart)

</div>
