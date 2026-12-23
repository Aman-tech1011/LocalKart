# LocalKart architecture

LocalKart is a campus marketplace for GLA University students: list items,
chat with the seller, agree a price, meet on campus and pay in person.
There is no payment processing in the app.

## System overview

```mermaid
flowchart LR
  Student[Student browser] -->|HTTPS| FE[React + Vite frontend<br/>Vercel]
  FE -->|REST /api, cookies| BE[Node + Express API<br/>Render]
  FE <-->|Socket.io chat + typing| BE
  BE --> DB[(MongoDB Atlas<br/>Mongoose)]
  BE --> Redis[(Upstash Redis<br/>listings cache)]
  BE --> Cloudinary[Cloudinary<br/>listing photos]
  BE --> Brevo[Brevo API<br/>OTP email]
  BE --> Gemini[Google Gemini<br/>price + listing drafts]
  BE --> Sentry[Sentry<br/>error tracking]
  FE --> Sentry
```

## Frontend (`frontend/`)

React 18 + Vite, plain JavaScript with JSDoc types checked by
`npm run typecheck`. Pages are lazy-loaded routes: Home, Buy, Sell,
Dashboard, Saved, Product, Seller profile, Messages, Admin, Login.

- Auth state in `AuthContext`; saved listings in `SavedContext`.
- API calls go through one axios instance (`src/api/axios.js`) that
  attaches the CSRF token on mutations.
- Design: HextaUI floating pill navbar, dark glass sign-in card,
  React Bits spotlight product cards, Lenis smooth scrolling.
- Tests: Vitest component tests (`npm test`) and Playwright E2E smoke
  tests against the production build with a mocked API (`npm run e2e`).

## Backend (`backend/`)

Node.js + Express. Route groups: `auth`, `products`, `messages`,
`reviews`, `users`, `notifications`, `ai`, `admin`.

- **Auth**: 6-digit email OTP (10 min, attempt + rate limits) via the
  Brevo HTTP API. Sessions are JWTs in signed HttpOnly cookies with a
  CSRF cookie/header pair; `authVersion` on the user invalidates old
  sessions. Passwords are bcrypt-hashed, minimum 10 characters.
- **Listings**: search, category, price, sort and pagination run
  server-side. The list response is cached in Redis when configured
  (cache key includes every filter) and degrades to MongoDB when not.
- **Sale flow**: buyer sends a purchase request, seller confirms; the
  confirm is an atomic `findOneAndUpdate`, so a second buyer gets 409.
  Detail edits are refused while a request is pending.
- **Chat**: Socket.io with the sender identity taken from the
  authenticated socket, never the payload. Typing indicators are
  relayed, throttled, and never stored. Messages are rate-limited.
- **Notifications**: in-app only (purchase request, sale confirmed,
  review, price drop on a saved listing, new message). The bell polls;
  message notifications collapse per conversation.
- **AI**: Gemini suggests a price and drafts listing text. Both fall
  back honestly when no key is configured; the seller always edits
  before publishing.
- **Admin**: users with the `admin` role (set directly in the
  database; signup can never create one) review reports and campus
  stats at `/admin`.

## Data model

Eight Mongoose models: `User`, `Product`, `Message`, `Review`,
`EmailVerification`, `PasswordReset`, `Report`, `Notification`.
Listings carry an `isDemo` flag for seed data; real and demo listings
are never mixed in stats or recommendations without labelling.

## Deployment

- Frontend on Vercel, API on Render (free tier, sleeps when idle; a
  keepalive workflow pings `/api/health`, which returns the deployed
  commit fingerprint).
- MongoDB Atlas (ap-south-1), Upstash Redis, Cloudinary, Brevo and
  Sentry are configured through environment variables only. No secret
  is ever committed.

## CI

GitHub Actions on every PR: backend tests, frontend tests, typecheck,
and a PR summary comment. CodeRabbit reviews once its GitHub App is
installed on the repository.
