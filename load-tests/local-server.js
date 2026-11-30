// Local load-test server: boots the real Express app + Socket.io against an
// in-memory MongoDB, seeds throwaway users + one listing, and mints their
// session JWTs so k6 / socket-load.js can act as logged-in users WITHOUT
// touching the login limiter (10 attempts / 15 min / IP) or the OTP flow.
//
// Nothing here weakens auth: the users are bcrypt-hashed like real ones,
// login still goes through the normal code path, and the sessions are
// minted with the app's own generateToken() using a throwaway test secret.
// The session file lands in os.tmpdir() (never in the repo) and is deleted
// on shutdown, together with the throwaway database.
//
// Usage (from the repo root):
//   node load-tests/local-server.js            # PORT=0 -> random port
//   PORT=6002 SEED_USERS=12 node load-tests/local-server.js
// It prints one READY line as JSON: {"baseUrl": ..., "sessionFile": ...}
// and keeps running until SIGINT/SIGTERM.
const { mkdtemp, rm, writeFile } = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const BACKEND = path.resolve(__dirname, '..', 'backend');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'load-test-secret-that-is-at-least-32-bytes-long!';
process.env.NODE_ENV = 'test';
process.env.CAMPUS_NAME = 'GLA';

const SEED_USERS = Math.max(2, Number(process.env.SEED_USERS) || 12);
// Throwaway password, random per run: the seeded users exist only in the
// throwaway in-memory DB, and nothing ever logs in with it (sessions are
// minted JWTs), so no credential is ever written down anywhere.
const SEED_PASSWORD = require('node:crypto').randomBytes(12).toString('base64');

async function main() {
  const { MongoMemoryServer } = require(path.join(BACKEND, 'node_modules', 'mongodb-memory-server'));
  const mongoose = require(path.join(BACKEND, 'node_modules', 'mongoose'));
  const bcrypt = require(path.join(BACKEND, 'node_modules', 'bcryptjs'));

  const mongoDbPath = await mkdtemp(path.join(os.tmpdir(), 'localkart-load-mongo-'));
  const mongo = await MongoMemoryServer.create({ instance: { dbPath: mongoDbPath } });
  process.env.MONGO_URI = mongo.getUri();

  const connectDB = require(path.join(BACKEND, 'config', 'db'));
  await connectDB();

  const app = require(path.join(BACKEND, 'app'));
  const { createSocketServer } = require(path.join(BACKEND, 'socket'));
  const User = require(path.join(BACKEND, 'models', 'User'));
  const Product = require(path.join(BACKEND, 'models', 'Product'));
  const generateToken = require(path.join(BACKEND, 'utils', 'generateToken'));

  const passwordHash = await bcrypt.hash(SEED_PASSWORD, 10);
  const users = [];
  for (let i = 0; i < SEED_USERS; i++) {
    const user = await User.create({
      name: `Load Test ${i + 1}`,
      email: `loadtest${String(i + 1).padStart(2, '0')}@localkart.test`,
      password: passwordHash,
      college: 'GLA University',
    });
    users.push(user);
  }

  const seller = users[0];
  const listing = await Product.create({
    title: 'Load Test Laptop',
    description: 'Seeded listing for load tests only — not a real listing.',
    category: 'Laptops',
    price: 1000,
    condition: 'Good',
    status: 'active',
    seller: seller._id,
    college: 'GLA',
  });

  const sessions = users.map((user) => ({
    email: user.email,
    id: user._id.toString(),
    cookie: `lk_session=${generateToken(user._id, user.authVersion || 0)}`,
  }));

  const server = http.createServer(app);
  app.set('socketIo', createSocketServer(server));
  const port = Number(process.env.PORT) || 0;
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  // Written after listen: the session file carries the baseUrl so the
  // k6/socket scripts can read everything from this one file.
  const sessionFile = path.join(os.tmpdir(), `localkart-load-sessions-${process.pid}.json`);
  await writeFile(sessionFile, JSON.stringify({
    baseUrl,
    productId: listing._id.toString(),
    sellerId: seller._id.toString(),
    users: sessions,
  }, null, 2));
  console.log(JSON.stringify({ ready: true, baseUrl, sessionFile }));

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close();
    await mongoose.disconnect().catch(() => {});
    await mongo.stop().catch(() => {});
    await rm(mongoDbPath, { recursive: true, force: true }).catch(() => {});
    await rm(sessionFile, { force: true }).catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error('local load-test server failed to start:', error.message);
  process.exit(1);
});
