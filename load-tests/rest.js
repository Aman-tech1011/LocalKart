// k6 load test for LocalKart's REST API.
//
// What it hits:
//   public (always): GET /api/health, GET /api/products (+ ?search=, ?category=)
//   authed (only when SESSION_COOKIES is set): GET /api/messages,
//     GET /api/messages/unread-count, GET /api/products/:id
// The authed flow makes NO writes: it uses pre-minted session cookies from
// load-tests/local-server.js, so it never touches the login limiter
// (10 attempts / 15 min / IP) or the OTP flow. Message SEND latency is
// measured by socket-load.js instead — sends belong with the socket that
// receives them, and the first-unread send also attempts a Brevo email
// (fail-open), which would pollute a pure REST p95.
//
// Run it (k6 binary lives at ~/workspace/.local/bin/k6):
//   # live baseline, public endpoints only, low concurrency:
//   BASE_URL=https://localkart-backend-cyz6.onrender.com \
//     ~/workspace/.local/bin/k6 run --vus 10 --duration 30s load-tests/rest.js
//   # local, full mix with pre-minted sessions:
//   BASE_URL=http://127.0.0.1:PORT SESSION_COOKIES='["lk_session=..."]' \
//     SEED_PRODUCT_ID=<id> ~/workspace/.local/bin/k6 run --vus 20 \
//     --duration 60s load-tests/rest.js
//   # staged ramp (env STAGES as JSON):
//   STAGES='[{"duration":"30s","target":50},{"duration":"30s","target":100}]' \
//     ~/workspace/.local/bin/k6 run load-tests/rest.js
//   # keep the summary: add --summary-export load-tests/results/rest.json
//
// NOTE: GET /api/products has no pagination upstream (full list + populate
// every request) — see load-tests/README.md. That is a finding, not a bug
// in this script; the products request is the heaviest read in the mix.
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = (__ENV.BASE_URL || 'https://localkart-backend-cyz6.onrender.com').replace(/\/$/, '');
const SESSIONS = JSON.parse(__ENV.SESSION_COOKIES || '[]');
const SEED_PRODUCT_ID = __ENV.SEED_PRODUCT_ID || '';
const P95_MS = Number(__ENV.P95_MS) || 2000;

const scenarios = {};
if (__ENV.STAGES) {
  scenarios.public = {
    executor: 'ramping-vus',
    exec: 'publicFlow',
    startVUs: 0,
    stages: JSON.parse(__ENV.STAGES),
    gracefulRampDown: '10s',
  };
} else {
  scenarios.public = {
    executor: 'constant-vus',
    exec: 'publicFlow',
    vus: Number(__ENV.VUS) || 10,
    duration: __ENV.DURATION || '30s',
  };
}
if (SESSIONS.length > 0) {
  scenarios.authed = {
    executor: 'constant-vus',
    exec: 'authedFlow',
    vus: Math.min(Number(__ENV.AUTH_VUS) || 5, SESSIONS.length),
    duration: __ENV.DURATION || '30s',
  };
}

export const options = {
  scenarios,
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: [`p(95)<${P95_MS}`],
  },
};

function sessionHeaders() {
  const cookie = SESSIONS[(__VU - 1) % SESSIONS.length];
  return { headers: { Cookie: cookie } };
}

export function publicFlow() {
  const roll = Math.random();
  let res;
  if (roll < 0.1) {
    res = http.get(`${BASE_URL}/api/health`);
    check(res, { 'health 200': (r) => r.status === 200 });
  } else if (roll < 0.5) {
    res = http.get(`${BASE_URL}/api/products`);
    check(res, {
      'products 200': (r) => r.status === 200,
      'products is array': (r) => Array.isArray(r.json()),
    });
  } else if (roll < 0.75) {
    res = http.get(`${BASE_URL}/api/products?search=Java`);
    check(res, {
      'search 200': (r) => r.status === 200,
      'search is array': (r) => Array.isArray(r.json()),
    });
  } else {
    res = http.get(`${BASE_URL}/api/products?category=Books`);
    check(res, {
      'category 200': (r) => r.status === 200,
      'category is array': (r) => Array.isArray(r.json()),
    });
  }
  sleep(0.5);
}

export function authedFlow() {
  const headers = sessionHeaders();

  let res = http.get(`${BASE_URL}/api/messages`, headers);
  check(res, {
    'messages 200': (r) => r.status === 200,
    'messages is array': (r) => Array.isArray(r.json()),
  });

  res = http.get(`${BASE_URL}/api/messages/unread-count`, headers);
  check(res, {
    'unread-count 200': (r) => r.status === 200,
    'unread-count is number': (r) => typeof r.json().unread === 'number',
  });

  if (SEED_PRODUCT_ID) {
    res = http.get(`${BASE_URL}/api/products/${SEED_PRODUCT_ID}`, headers);
    check(res, { 'product by id 200': (r) => r.status === 200 });
  }
  sleep(0.5);
}
