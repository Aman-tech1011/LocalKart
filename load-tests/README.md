# Load tests

k6 (REST) + a Node driver (Socket.io) that measure the real app under
concurrent load. Nothing here weakens auth and nothing writes to a live
database: authenticated runs use throwaway users in an in-memory MongoDB
booted by `local-server.js`, and live runs hit public read endpoints only.

## Layout

- `rest.js` — k6 script. Public mix: `GET /api/health`, `GET /api/products`
  (+ `?search=`, `?category=`). Authenticated mix (only when
  `SESSION_COOKIES` is set): `GET /api/messages`,
  `GET /api/messages/unread-count`, `GET /api/products/:id`. No writes.
- `socket-load.js` — Node script using the repo's own `socket.io-client`.
  Measures concurrent-socket connect latency and end-to-end message
  delivery (`REST POST /api/messages` → `message:new` on the receiver's
  socket). k6 cannot do this: it has no socket.io client, and raw
  WebSocket does not speak the Engine.IO + socket.io framing.
- `local-server.js` — boots the real app + Socket.io against an in-memory
  MongoDB, seeds throwaway users + one listing, and mints their session
  JWTs with the app's own `generateToken()`. Prints a `READY` JSON line
  with `baseUrl` and `sessionFile` (in `os.tmpdir()`, deleted on shutdown).
- `results/` — k6 `--summary-export` output. Gitignored; not committed.

## Run it (local)

```bash
# 1. k6 binary (downloaded once, home folder — no system install):
~/workspace/.local/bin/k6 version   # k6 v0.57.0

# 2. start the local server (keep this terminal open):
node load-tests/local-server.js
# {"ready":true,"baseUrl":"http://127.0.0.1:PORT","sessionFile":"/tmp/localkart-load-sessions-PID.json"}

# 3. REST mix against it (SESSION_COOKIES from the session file's users):
BASE_URL=http://127.0.0.1:PORT \
SESSION_COOKIES='["lk_session=<token>", ...]' SEED_PRODUCT_ID=<id> \
~/workspace/.local/bin/k6 run --vus 20 --duration 60s load-tests/rest.js

# 4. sockets against it:
node load-tests/socket-load.js /tmp/localkart-load-sessions-PID.json 20
```

## Run it (live baseline — public endpoints only)

```bash
# wake Render first (it sleeps after ~15 min idle; the first request pays ~50s):
curl -s https://localkart-backend-cyz6.onrender.com/api/health
# then a low-concurrency baseline; stage upward ONLY while the backend
# stays healthy (no 5xx spike, no timeouts). Never hammer the free tier.
BASE_URL=https://localkart-backend-cyz6.onrender.com \
  ~/workspace/.local/bin/k6 run --vus 10 --duration 30s load-tests/rest.js
```

## Thresholds

- `http_req_failed` rate < 1% (target: 0 failures)
- `http_req_duration` p95 < 2000 ms (live) / < 1000 ms (local)
- sockets: 0 connect failures, 0 delivery failures

## Measured (2026-11-30, k6 v0.57.0, Node v24.22.1)

Local (in-memory Mongo, this VM, seeded: 12 users + 1 listing):

| run | VUs | duration | p95 | errors |
| --- | --- | --- | --- | --- |
| REST public + authed mix | 25 (20 + 5) | 60 s | 12.55 ms | 0 / 4118 (0.00%), checks 100% |
| sockets (connect + delivery) | 20 | — | connect 138 ms / delivery 87 ms | 0 connect fails, 0 delivery fails (11/11 delivered) |

Live (Render free tier, public endpoints only, after `/api/health` wake-up;
live commit `ca46acf`):

| run | VUs | duration | p95 | errors |
| --- | --- | --- | --- | --- |
| REST public mix | 10 | 30 s | 880.89 ms | 0 / 264 (0.00%), checks 100% |
| REST public mix | 50 | 30 s | 2250 ms — **breaches the 2000 ms target** | 0 / 379 (0.00%), checks 100% |

Breaking point: the live free tier stays error-free at 50 VUs but p95
crosses 2000 ms (10 VUs: 881 ms → 50 VUs: 2250 ms) while throughput
barely grows (8.5 → 12.0 req/s) — the tier saturates on latency, not
errors. The ramp stopped there per the run rules; 100–500 VUs were NOT
attempted against the live free tier. A local number is never presented
as a live number.

## Known limits (found while building this)

- `GET /api/products` has **no pagination upstream** — every request
  returns the full list with `populate('seller')`. It is the heaviest read
  in the mix and the first thing to cap before real traffic grows.
- Login is rate-limited to **10 attempts / 15 min / IP**, so fresh-login
  flows cannot be load-tested directly — hence pre-minted sessions.
- Message sends are rate-limited to **30/min per user**; the socket
  script sends one message per sender.
- The first-unread send to an **offline** receiver attempts a Brevo email
  (fail-open, swallowed on failure). The socket script keeps the receiver
  online, so that path never fires during a run.
- Render free tier sleeps after ~15 min idle; the first live request pays
  the ~50 s cold start. Wake it with `/api/health` before measuring.
