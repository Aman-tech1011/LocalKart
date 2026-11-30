// Socket.io load test for LocalKart chat (Node driver, not k6).
//
// k6 has no socket.io client — its experimental websockets speak raw
// WebSocket, not the Engine.IO + socket.io framing the server expects —
// so concurrent sockets are driven here with the repo's own
// socket.io-client (backend devDependency), and message delivery is
// measured end-to-end: REST POST /api/messages -> `message:new` on the
// receiver's socket.
//
// What it measures:
//   1. Connect latency: N sockets connecting at once (one per seeded user,
//      round-robin when N > users), time from connect() to the `connect`
//      event.
//   2. Delivery latency: each buyer sends ONE message via REST to the
//      seller about the seeded listing; time from just before the POST to
//      the `message:new` event arriving on the seller's socket. One send
//      per sender keeps the 30/min/user limiter out of the way, and the
//      seller's socket is connected throughout, so the offline email alert
//      (Brevo) never fires during the run.
//
// Sessions come from load-tests/local-server.js (pre-minted JWTs), so no
// login requests are made and the login limiter is never touched.
//
// Usage:
//   node load-tests/socket-load.js <session-file> [sockets]
//   SESSION_FILE=/tmp/localkart-load-sessions-123.json SOCKETS=20 \
//     node load-tests/socket-load.js
// Prints one JSON summary to stdout; exit 1 if anything failed.
const fs = require('node:fs');
const path = require('node:path');
const { io } = require(path.resolve(__dirname, '..', 'backend', 'node_modules', 'socket.io-client'));

const SESSION_FILE = process.argv[2] || process.env.SESSION_FILE;
const SOCKET_COUNT = Number(process.argv[3] || process.env.SOCKETS || 20);
const CONNECT_TIMEOUT_MS = 10_000;
const DELIVERY_TIMEOUT_MS = 10_000;

if (!SESSION_FILE || !fs.existsSync(SESSION_FILE)) {
  console.error('usage: node load-tests/socket-load.js <session-file> [sockets]');
  console.error('  start load-tests/local-server.js first — it prints the session file path.');
  process.exit(2);
}

const { baseUrl, productId, sellerId, users } = JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8'));

function percentile(sorted, p) {
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

function summarize(name, samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    [name]: {
      n: sorted.length,
      p50: percentile(sorted, 50),
      p95: percentile(sorted, 95),
      max: sorted.length ? sorted[sorted.length - 1] : null,
    },
  };
}

async function connectOne(user) {
  const started = Date.now();
  const socket = io(baseUrl, {
    extraHeaders: { Cookie: user.cookie },
    transports: ['websocket'],
    reconnection: false,
    timeout: CONNECT_TIMEOUT_MS,
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('connect timeout')), CONNECT_TIMEOUT_MS);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve();
    });
    socket.once('connect_error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
  return { socket, ms: Date.now() - started };
}

async function csrfToken(cookie) {
  const res = await fetch(`${baseUrl}/api/auth/csrf-token`, { headers: { Cookie: cookie } });
  if (!res.ok) throw new Error(`csrf-token failed: ${res.status}`);
  const setCookie = res.headers.get('set-cookie') || '';
  const csrfCookie = setCookie.split(',').map((c) => c.trim()).find((c) => c.startsWith('lk_csrf=')) || '';
  const { token } = await res.json();
  return { token, csrfCookie };
}

async function sendMessage(sender, content) {
  const { token, csrfCookie } = await csrfToken(sender.cookie);
  const sentAt = Date.now();
  const res = await fetch(`${baseUrl}/api/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: [sender.cookie, csrfCookie].filter(Boolean).join('; '),
      'X-CSRF-Token': token,
    },
    body: JSON.stringify({ receiver: sellerId, product: productId, content }),
  });
  if (res.status !== 201) throw new Error(`send failed: ${res.status} ${await res.text()}`);
  return sentAt;
}

async function main() {
  // Phase 1 — N concurrent socket connections.
  const connectSamples = [];
  const sockets = [];
  let connectFailures = 0;
  const connectTargets = Array.from({ length: SOCKET_COUNT }, (_, i) => users[i % users.length]);
  const connected = await Promise.all(connectTargets.map(async (user) => {
    try {
      const { socket, ms } = await connectOne(user);
      connectSamples.push(ms);
      sockets.push(socket);
      return socket;
    } catch (error) {
      connectFailures += 1;
      console.error(`connect failed for ${user.email}: ${error.message}`);
      return null;
    }
  }));

  const receiverSocket = connected.find((socket, i) => socket && connectTargets[i].id === sellerId)
    || connected.find(Boolean);
  if (!receiverSocket) {
    console.error('no socket connected at all — cannot measure delivery');
    process.exit(1);
  }

  // Phase 2 — one message per sender, delivery latency to the seller socket.
  const pending = new Map();
  receiverSocket.on('message:new', (msg) => {
    const content = msg && (msg.content || msg.message || '');
    if (pending.has(content)) {
      pending.get(content)(Date.now());
      pending.delete(content);
    }
  });

  const deliverySamples = [];
  let deliveryFailures = 0;
  const senders = users.filter((user) => user.id !== sellerId);
  for (let i = 0; i < senders.length; i++) {
    const sender = senders[i];
    const content = `load test message ${i + 1}`;
    const received = new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), DELIVERY_TIMEOUT_MS);
      pending.set(content, (at) => {
        clearTimeout(timer);
        resolve(at);
      });
    });
    let sentAt;
    try {
      sentAt = await sendMessage(sender, content);
    } catch (error) {
      deliveryFailures += 1;
      pending.delete(content);
      console.error(`send failed for ${sender.email}: ${error.message}`);
      continue;
    }
    const receivedAt = await received;
    if (receivedAt === null) {
      deliveryFailures += 1;
      console.error(`delivery timeout for message ${i + 1}`);
    } else {
      deliverySamples.push(receivedAt - sentAt);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  sockets.forEach((socket) => socket && socket.disconnect());

  const summary = {
    baseUrl,
    sockets: {
      attempted: SOCKET_COUNT,
      connected: connectSamples.length,
      failed: connectFailures,
      ...summarize('connectMs', connectSamples),
    },
    delivery: {
      sent: senders.length,
      received: deliverySamples.length,
      failed: deliveryFailures,
      ...summarize('deliveryMs', deliverySamples),
    },
  };
  console.log(JSON.stringify(summary, null, 2));
  process.exit(connectFailures + deliveryFailures > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error('socket load test failed:', error.message);
  process.exit(1);
});
