# Lighthouse — live run, 2026-11-30

Target of this step: live Performance 90+ (local production build was 83 on
17 Nov 2026). Short version: the live score is dominated by network/backend
latency, not the code — three live runs swung 61–84. The code fixes in this
PR remove the fixable render-blocking work and flip every failing audit to
pass on the local production build. **The live post-fix number is not claimed
here: it must be re-measured after this PR merges and the Vercel deploy
picks it up.**

## Method

- Tool: Lighthouse **13.6.0** via npx, Chrome **159.0.8154.6** (Playwright
  Chromium build), mobile emulation first (Lighthouse default), one desktop
  run for reference.
- URLs: live https://localkart-jet.vercel.app (fork deploy), local
  production build served with `vite preview` on http://127.0.0.1:4173.
- Environment caveat: this VM reaches the internet only through an egress
  proxy that MITMs TLS (issuer "Hatch Sandbox Egress CA"). Chrome cannot use
  that proxy directly, so runs went through a localhost CONNECT relay shim
  (scratch script, not in the repo) with `--ignore-certificate-errors`. The
  shim only forwards bytes; it does not modify responses. The proxy adds
  latency to every live run, so live numbers from this VM read worse than a
  real user's. Local-preview runs are unaffected (localhost is bypassed).
- Backend was woken with one `GET /api/health` before measuring (first
  wake-up took 19.15 s cold; warm afterwards ~1.1 s).

## Live, pre-fix (2026-11-30 ~15:25–15:35 UTC)

| run | Performance | Accessibility | Best Practices | SEO | LCP | CLS | TBT |
| --- | --- | --- | --- | --- | --- | --- | --- |
| mobile 1 | 61 | 94 | 96 | 83 | 7.3 s | 0 | 160 ms |
| mobile 2 | 84 | 94 | 96 | 83 | 2.9 s | 0 | 160 ms |
| mobile 3 | 68 | 94 | 96 | 83 | 6.4 s | 0 | 120 ms |
| desktop 1 | 72 | 94 | 96 | 83 | 2.2 s | 0 | 80 ms |

LCP breakdown (mobile run 2): time-to-first-byte 1260 ms + element render
delay 1722 ms. LCP element is the hero H1 ("Good finds. Right on campus.").
The 61–84 spread is LCP (2.9–7.3 s) moving with backend/proxy latency.

Top findings (mobile run 2):

- Render-blocking: Google Fonts CSS, est. **1356 ms** wasted; app CSS
  19.6 kB, est. 1039 ms wasted.
- Unused JS 70 KiB, unused CSS 14 KiB (single 382.57 kB bundle).
- `GET /api/auth/me` returns 401 for logged-out users — logged to the
  console as a failed request (see "Not fixed").
- `robots.txt` served the SPA HTML (19 syntax errors); no meta description.
- Color contrast fail: hero category label (`.hero-product-details span`,
  `#777` on `#f7f7f7`); heading-order fail: footer `<h4>` after `<h2>`.

## What this PR fixes

1. **Fonts no longer render-blocking** (`frontend/index.html`): the Plus
   Jakarta Sans stylesheet loads with `media="print"` + `onload` swap (plus
   a `<noscript>` fallback). The font is only used by the auth pages
   (`NeonAuth.css`); the homepage body font is Inter, so nothing on the
   homepage waits for it. Post-fix runs: the fonts request is gone from the
   render-blocking list (only the app CSS remains, ~158 ms).
2. **Route-level code splitting** (`frontend/src/App.jsx`): all non-home
   pages are `React.lazy` behind one `Suspense` fallback. Main bundle
   382.57 kB → **306.78 kB** (gzip 122.13 → 101.93 kB); the rest ships as
   per-route chunks (Buy 3.06, Product 5.17, Dashboard 5.45, ForgotPassword
   6.38, Messages 9.85, Sell 10.25, Login 37.28 kB). Unused JS on the
   homepage fell 70 → 49 KiB. `socket.io-client` stays in the main chunk by
   design: `Navbar` imports it eagerly for the unread badge.
3. **Meta description** added to `index.html` (the footer's own copy).
4. **`frontend/public/robots.txt`** added (`User-agent: *`, `Allow: /`) —
   Vite copies it to the deploy root, so `/robots.txt` no longer returns
   the SPA fallback.
5. **Accessibility**: footer `<h4>` → `<h3>` (CSS selector updated) and
   hero label color `#777` → `#595959` (contrast now passes).

## Local production build, post-fix (2026-11-30 ~15:45 UTC)

| run | Performance | Accessibility | Best Practices | SEO | LCP | FCP | SI | TBT |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| mobile 1 | 93 | 100 | 96 | 100 | 0.8 s | 0.8 s | 1.1 s | 310 ms |
| mobile 2 | 98 | 100 | 96 | 100 | 0.8 s | 0.8 s | 1.0 s | 160 ms |

Same method on the pre-fix local build scored 96 / 97 — localhost has
near-zero network latency, so the local number barely moves; the fixes
matter most on slow networks (live), where a 1.35 s render-blocker and
76 kB of JS are real. What the local runs do prove: no regression, and
every failing audit flipped to pass — color-contrast 1, heading-order 1,
meta-description 1, robots-txt 1, fonts no longer render-blocking.

## Not fixed (and why)

- **`/api/auth/me` 401 for logged-out users.** The frontend handles it
  silently (only non-401 errors are logged); the browser still logs the
  failed request. Returning 200 instead would change the API contract and
  the backend tests that assert 401 — out of scope for a Lighthouse step.
- **Live TTFB / LCP variance.** Driven by the Render free tier (sleeps
  after ~15 min idle) and this VM's egress proxy. Step 3 (keepalive ping,
  PR #16) addresses the sleep; the residual variance is environmental.
- **Residual unused JS (49 KiB) and CSS.** Mostly the shared chunk
  (React, router, Navbar + socket client) and the single 45.8 kB
  stylesheet. Purging/splitting further is a bigger refactor than this
  step warrants.

## Verification

- Frontend tests: **15/15 pass** (2 files). Backend tests: **42/42 pass**
  (4 files — main now includes the merged Redis tests). `vite build`
  passes. `frontend/dist/` is committed build output and was restored to
  HEAD after measuring; it is not part of this change.
- Live post-fix re-measurement is owed after merge + Vercel redeploy.
