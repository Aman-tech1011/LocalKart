// API tests against the real Express app + an in-memory MongoDB.
// Only the Brevo HTTP call is stubbed (global fetch) so the OTP code the
// controller generates can be read back from the request it would have sent.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { mkdtemp, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { io as ioClient } from 'socket.io-client';

process.env.JWT_SECRET = 'test-secret-that-is-at-least-32-bytes-long!';
process.env.BREVO_API_KEY = 'test-brevo-key';
process.env.BREVO_FROM = 'test@localkart.test';
process.env.NODE_ENV = 'test';
// Live parity: Render sets CAMPUS_NAME=GLA, so listings store college "GLA"
// while signup accepts "GLA University". Messaging must accept both.
process.env.CAMPUS_NAME = 'GLA';

let mongo;
let mongoDbPath;
let app;
const sentCodes = [];
const sentEmails = [];
const realFetch = global.fetch;

const captureBrevoCode = async (url, options) => {
  if (String(url).includes('api.brevo.com')) {
    const body = JSON.parse(options.body);
    sentEmails.push({ to: body.to?.[0]?.email, subject: body.subject, text: body.textContent });
    // Only OTP mail carries a code: a chat-alert body holds ObjectIds
    // and user text, which could contain a stray 6-digit run that would
    // poison the code the register helper reads back.
    if (/verification code|password/i.test(body.subject || '')) {
      const match = /(\d{6})/.exec(body.textContent || '');
      if (match) sentCodes.push(match[1]);
    }
    return { ok: true, status: 201, text: async () => '{}', json: async () => ({}) };
  }
  return realFetch(url, options);
};

beforeAll(async () => {
  global.fetch = captureBrevoCode;
  // Explicit dbPath so afterAll can remove it even if create() throws:
  // the default /tmp path leaked ~200MB per failed run and filled this
  // VM's 512MB /tmp until mongod itself failed with fassert().
  mongoDbPath = await mkdtemp(path.join(os.tmpdir(), 'localkart-mongo-'));
  mongo = await MongoMemoryServer.create({ instance: { dbPath: mongoDbPath } });
  process.env.MONGO_URI = mongo.getUri();
  await mongoose.connect(process.env.MONGO_URI);
  ({ default: app } = await import('../app'));
}, 120000);

afterAll(async () => {
  global.fetch = realFetch;
  if (mongo) {
    await mongoose.disconnect().catch(() => {});
    await mongo.stop().catch(() => {});
  }
  if (mongoDbPath) await rm(mongoDbPath, { recursive: true, force: true }).catch(() => {});
});

// One agent per user: cookies (session + CSRF) persist across its requests.
const agentFor = async () => {
  const agent = request.agent(app);
  const csrf = await agent.get('/api/auth/csrf-token');
  return { agent, csrfToken: csrf.body.token };
};

const registerAndVerify = async (agent, csrfToken, email) => {
  const res = await agent.post('/api/auth/register')
    .set('X-CSRF-Token', csrfToken)
    .send({ name: 'Test Seller', email, password: 'Password@123', college: 'GLA University' });
  expect(res.status).toBe(200);
  const code = sentCodes[sentCodes.length - 1];
  expect(code).toMatch(/^\d{6}$/);
  const verified = await agent.post('/api/auth/verify-email')
    .set('X-CSRF-Token', csrfToken)
    .send({ email, code });
  expect(verified.status).toBe(201);
  return verified.body.user;
};

const seedProducts = async (agent, csrfToken, sellerId, count) => {
  const ids = [];
  for (let i = 0; i < count; i += 1) {
    const res = await agent.post('/api/products')
      .set('X-CSRF-Token', csrfToken)
      .field('title', `Test Book ${i}`)
      .field('description', 'A test textbook for the suite')
      .field('category', 'Books')
      .field('price', String(100 + i))
      .field('condition', 'Good')
      .field('location', 'Library');
    expect(res.status).toBe(201);
    ids.push(res.body.product._id);
  }
  return ids;
};

describe('health', () => {
  it('returns ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(typeof res.body.commit).toBe('string');
  });
});

describe('ai listing draft', () => {
  it('requires login', async () => {
    const { agent, csrfToken } = await agentFor();
    const res = await agent
      .post('/api/ai/listing-draft')
      .set('Cookie', `lk_csrf=${csrfToken}`)
      .set('x-csrf-token', csrfToken)
      .send({ title: 'Cycle', category: 'Cycles' });
    expect(res.status).toBe(401);
  });

  it('rejects an empty item and drafts from seller details without an AI key', async () => {
    const User = mongoose.model('User');
    const seller = await User.create({
      name: 'Draft Seller', email: 'draft-seller@localkart.test',
      password: 'not-a-real-password', college: 'GLA',
    });
    const { default: jwt } = await import('jsonwebtoken');
    const token = jwt.sign({ id: seller._id, authVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '7d' });
    const { agent, csrfToken } = await agentFor();
    const cookie = `lk_session=${token}; lk_csrf=${csrfToken}`;

    const empty = await agent
      .post('/api/ai/listing-draft')
      .set('Cookie', cookie)
      .set('x-csrf-token', csrfToken)
      .send({ category: 'Cycles' });
    expect(empty.status).toBe(400);

    const draft = await agent
      .post('/api/ai/listing-draft')
      .set('Cookie', cookie)
      .set('x-csrf-token', csrfToken)
      .send({ title: 'Hero Cycle', category: 'Cycles', condition: 'Good' });
    expect(draft.status).toBe(200);
    expect(draft.body.title).toContain('Hero Cycle');
    expect(draft.body.description.length).toBeGreaterThan(20);
    expect(['ai', 'fallback']).toContain(draft.body.source);
  });
});

describe('admin dashboard', () => {
  it('blocks students and lets admins read stats, resolve reports and remove listings', async () => {
    const User = mongoose.model('User');
    const Product = mongoose.model('Product');
    const Report = mongoose.model('Report');
    const admin = await User.create({
      name: 'Admin One', email: 'admin-one@localkart.test',
      password: 'not-a-real-password', college: 'GLA', role: 'admin',
    });
    const student = await User.create({
      name: 'Plain Student', email: 'plain-student@localkart.test',
      password: 'not-a-real-password', college: 'GLA',
    });
    const listing = await Product.create({
      title: 'Spam Listing', description: 'spam', category: 'Others',
      price: 10, seller: student._id, college: 'GLA',
    });
    const report = await Report.create({
      reporter: admin._id, reportedUser: student._id,
      reason: 'spam', product: listing._id,
    });

    const { default: jwt } = await import('jsonwebtoken');
    const sign = (user) => jwt.sign({ id: user._id, authVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '7d' });
    const { agent, csrfToken } = await agentFor();
    const asStudent = `lk_session=${sign(student)}; lk_csrf=${csrfToken}`;
    const asAdmin = `lk_session=${sign(admin)}; lk_csrf=${csrfToken}`;

    const blocked = await agent.get('/api/admin/stats').set('Cookie', asStudent);
    expect(blocked.status).toBe(403);

    const stats = await agent.get('/api/admin/stats').set('Cookie', asAdmin);
    expect(stats.status).toBe(200);
    expect(stats.body.openReports).toBeGreaterThanOrEqual(1);

    const reports = await agent.get('/api/admin/reports').set('Cookie', asAdmin);
    expect(reports.status).toBe(200);
    expect(reports.body.reports.some((item) => String(item._id) === String(report._id))).toBe(true);

    const removed = await agent
      .delete(`/api/admin/products/${listing._id}`)
      .set('Cookie', asAdmin)
      .set('x-csrf-token', csrfToken);
    expect(removed.status).toBe(200);
    expect(await Product.findById(listing._id)).toBeNull();

    const resolved = await agent
      .patch(`/api/admin/reports/${report._id}/resolve`)
      .set('Cookie', asAdmin)
      .set('x-csrf-token', csrfToken);
    expect(resolved.status).toBe(200);
    expect(resolved.body.report.status).toBe('resolved');
  });
});

describe('edit listing', () => {
  let ownerAgent;
  let ownerCsrf;
  let strangerAgent;
  let strangerCsrf;
  let productId;
  let requestedProductId;

  beforeAll(async () => {
    const User = mongoose.model('User');
    const Product = mongoose.model('Product');
    const owner = await User.create({
      name: 'Edit Owner', email: 'edit-owner@localkart.test',
      password: 'Password@123', college: 'GLA',
    });
    const stranger = await User.create({
      name: 'Edit Stranger', email: 'edit-stranger@localkart.test',
      password: 'Password@123', college: 'GLA',
    });
    const product = await Product.create({
      title: 'Old Title', description: 'Old description', category: 'Others',
      price: 300, seller: owner._id, college: 'GLA',
    });
    const requested = await Product.create({
      title: 'Requested Book', description: 'Buyer waiting', category: 'Others',
      price: 400, seller: owner._id, college: 'GLA',
      purchaseRequestedBy: stranger._id, purchaseRequestedAt: new Date(),
    });
    productId = String(product._id);
    requestedProductId = String(requested._id);

    const { default: jwt } = await import('jsonwebtoken');
    const sign = (user) => jwt.sign({ id: user._id, authVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '7d' });
    const ownerCtx = await agentFor();
    ownerAgent = ownerCtx.agent;
    ownerCsrf = ownerCtx.csrfToken;
    ownerAgent.set('Cookie', `lk_session=${sign(owner)}; lk_csrf=${ownerCsrf}`);
    const strangerCtx = await agentFor();
    strangerAgent = strangerCtx.agent;
    strangerCsrf = strangerCtx.csrfToken;
    strangerAgent.set('Cookie', `lk_session=${sign(stranger)}; lk_csrf=${strangerCsrf}`);
  });

  it('lets the owner edit details and rejects a stranger', async () => {
    const edited = await ownerAgent.put(`/api/products/${productId}`)
      .set('X-CSRF-Token', ownerCsrf)
      .send({ title: 'New Title', price: 250, location: 'Library gate' });
    expect(edited.status).toBe(200);
    expect(edited.body.product.title).toBe('New Title');
    expect(edited.body.product.price).toBe(250);

    const stranger = await strangerAgent.put(`/api/products/${productId}`)
      .set('X-CSRF-Token', strangerCsrf)
      .send({ price: 1 });
    expect(stranger.status).toBe(403);
  });

  it('blocks detail edits while a purchase request is pending', async () => {
    const blocked = await ownerAgent.put(`/api/products/${requestedProductId}`)
      .set('X-CSRF-Token', ownerCsrf)
      .send({ price: 999 });
    expect(blocked.status).toBe(409);

    // Re-sending the same values is not an edit and stays allowed.
    const unchanged = await ownerAgent.put(`/api/products/${requestedProductId}`)
      .set('X-CSRF-Token', ownerCsrf)
      .send({ price: 400 });
    expect(unchanged.status).toBe(200);
  });
});

describe('auth', () => {
  it('rejects signup with a weak password', async () => {
    const { agent, csrfToken } = await agentFor();
    const res = await agent.post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Weak', email: 'weak@localkart.test', password: 'short', college: 'GLA University' });
    expect(res.status).toBe(400);
  });

  it('rejects a mutation with no CSRF token', async () => {
    const res = await request(app).post('/api/auth/register')
      .send({ name: 'No Csrf', email: 'nocsrf@localkart.test', password: 'Password@123', college: 'GLA University' });
    expect(res.status).toBe(403);
  });

  it('registers, verifies the emailed OTP, then logs in', async () => {
    const { agent, csrfToken } = await agentFor();
    const user = await registerAndVerify(agent, csrfToken, 'seller@localkart.test');
    expect(user.email).toBe('seller@localkart.test');
    const login = await agent.post('/api/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({ email: 'seller@localkart.test', password: 'Password@123' });
    expect(login.status).toBe(200);
  });

  it('rejects a wrong OTP with 400 and locks out after 5 wrong codes with 429', async () => {
    const { agent, csrfToken } = await agentFor();
    const res = await agent.post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Wrong Otp', email: 'wrongotp@localkart.test', password: 'Password@123', college: 'GLA University' });
    expect(res.status).toBe(200);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const bad = await agent.post('/api/auth/verify-email')
        .set('X-CSRF-Token', csrfToken)
        .send({ email: 'wrongotp@localkart.test', code: '000000' });
      expect(bad.status).toBe(400);
    }
    const locked = await agent.post('/api/auth/verify-email')
      .set('X-CSRF-Token', csrfToken)
      .send({ email: 'wrongotp@localkart.test', code: '000000' });
    expect(locked.status).toBe(429);
  });
});

describe('products', () => {
  let seller;
  let csrfToken;
  let ids = [];

  it('declares a compound index for the list filter (status + category + newest first)', async () => {
    // Assert on the declared schema index, not a live build: the
    // in-memory MongoDB on this VM's 512MB /tmp cannot build indexes
    // (MongoDB requires 500MB free disk). Atlas builds it on connect.
    const Product = mongoose.model('Product');
    const declared = Product.schema.indexes().map(([fields]) => JSON.stringify(fields));
    expect(declared).toContain(JSON.stringify({ status: 1, category: 1, createdAt: -1 }));
  });

  beforeAll(async () => {
    const ctx = await agentFor();
    seller = ctx;
    csrfToken = ctx.csrfToken;
    await registerAndVerify(ctx.agent, csrfToken, 'shop@localkart.test');
    ids = await seedProducts(ctx.agent, csrfToken, seller, 5);
  });

  it('lists products and filters by category', async () => {
    const res = await request(app).get('/api/products?category=Books');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThanOrEqual(5);
    expect(res.body.every((p) => p.category === 'Books')).toBe(true);
    expect(res.headers['x-has-more']).toBe('false');
  });

  it('paginates products with limit/offset and the X-Has-More header', async () => {
    const page1 = await request(app).get('/api/products?category=Books&limit=2&offset=0');
    expect(page1.status).toBe(200);
    expect(page1.body).toHaveLength(2);
    expect(page1.headers['x-has-more']).toBe('true');

    const page2 = await request(app).get('/api/products?category=Books&limit=2&offset=2');
    expect(page2.status).toBe(200);
    expect(page2.body).toHaveLength(2);
    expect(page2.headers['x-has-more']).toBe('true');

    const page3 = await request(app).get('/api/products?category=Books&limit=2&offset=4');
    expect(page3.status).toBe(200);
    expect(page3.body).toHaveLength(1);
    expect(page3.headers['x-has-more']).toBe('false');

    const seen = [...page1.body, ...page2.body, ...page3.body].map((p) => p._id);
    expect(new Set(seen).size).toBe(5);

    const beyond = await request(app).get('/api/products?category=Books&limit=2&offset=50');
    expect(beyond.status).toBe(200);
    expect(beyond.body).toEqual([]);
    expect(beyond.headers['x-has-more']).toBe('false');
  });

  it('rejects invalid pagination params', async () => {
    for (const query of ['limit=0', 'limit=101', 'limit=abc', 'offset=-1', 'offset=1.5']) {
      const res = await request(app).get(`/api/products?${query}`);
      expect(res.status).toBe(400);
    }
  });

  it('sorts products by price and newest first by default', async () => {
    // Seeded Books are priced 100..104 in creation order.
    const asc = await request(app).get('/api/products?category=Books&search=Test%20Book&sort=price_asc');
    expect(asc.status).toBe(200);
    expect(asc.body.map((p) => p.price)).toEqual([100, 101, 102, 103, 104]);

    const desc = await request(app).get('/api/products?category=Books&search=Test%20Book&sort=price_desc');
    expect(desc.status).toBe(200);
    expect(desc.body.map((p) => p.price)).toEqual([104, 103, 102, 101, 100]);

    const newest = await request(app).get('/api/products?category=Books&search=Test%20Book');
    expect(newest.status).toBe(200);
    expect(newest.body[0]._id).toBe(ids[4]);

    // Sort composes with pagination: page 2 of price_asc continues
    // the same order instead of restarting it.
    const page2 = await request(app).get('/api/products?category=Books&search=Test%20Book&sort=price_asc&limit=2&offset=2');
    expect(page2.status).toBe(200);
    expect(page2.body.map((p) => p.price)).toEqual([102, 103]);
    expect(page2.headers['x-has-more']).toBe('true');
  });

  it('rejects an unknown sort value', async () => {
    const res = await request(app).get('/api/products?sort=cheapest');
    expect(res.status).toBe(400);
  });

  it('rejects creating a product with no title', async () => {
    const res = await seller.agent.post('/api/products')
      .set('X-CSRF-Token', csrfToken)
      .field('description', 'missing title')
      .field('category', 'Books')
      .field('price', '100');
    expect(res.status).toBe(400);
  });

  it('runs the sell flow: message, purchase request, seller confirms sold', async () => {
    const buyerCtx = await agentFor();
    await registerAndVerify(buyerCtx.agent, buyerCtx.csrfToken, 'buyer@localkart.test');
    const productId = ids[0];
    const listing = await request(app).get(`/api/products/${productId}`);
    const sellerId = listing.body.seller._id;
    const msg = await buyerCtx.agent.post('/api/messages')
      .set('X-CSRF-Token', buyerCtx.csrfToken)
      .send({ receiver: sellerId, product: productId, content: 'Hi, is this still available?' });
    expect(msg.status).toBe(201);
    const requested = await buyerCtx.agent.post(`/api/products/${productId}/purchase`)
      .set('X-CSRF-Token', buyerCtx.csrfToken);
    expect(requested.status).toBe(200);
    const confirmed = await seller.agent.post(`/api/products/${productId}/confirm-sale`)
      .set('X-CSRF-Token', csrfToken);
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.product.status).toBe('sold');
  });
});

describe('messages', () => {
  // One shared seller + buyer + listing for this block: the auth
  // mutation limiter allows 30 auth mutations per 15 min per IP, and
  // every register+verify pair costs two — registering fresh users in
  // every test pushed the suite past it (realtime tests got 429).
  let sellerCtx;
  let buyerCtx;
  let buyer;
  let productId;
  let sellerId;

  beforeAll(async () => {
    sellerCtx = await agentFor();
    await registerAndVerify(sellerCtx.agent, sellerCtx.csrfToken, 'msgseller@localkart.test');
    [productId] = await seedProducts(sellerCtx.agent, sellerCtx.csrfToken, sellerCtx, 1);
    const listing = await request(app).get(`/api/products/${productId}`);
    sellerId = listing.body.seller._id;
    buyerCtx = await agentFor();
    buyer = await registerAndVerify(buyerCtx.agent, buyerCtx.csrfToken, 'msgbuyer@localkart.test');
  });

  it('requires login to list messages', async () => {
    const res = await request(app).get('/api/messages');
    expect(res.status).toBe(401);
  });

  it('allows a buyer whose college is a longer variation of the campus name', async () => {
    // Regression: signup accepts "GLA University" but listings store
    // college "GLA" (CAMPUS_NAME). Strict equality in sendMessage
    // rejected this with 403 "Messaging is limited to your campus marketplace".
    const listing = await request(app).get(`/api/products/${productId}`);
    expect(listing.body.college).toBe('GLA');
    const res = await buyerCtx.agent.post('/api/messages')
      .set('X-CSRF-Token', buyerCtx.csrfToken)
      .send({ receiver: sellerId, product: productId, content: 'Hi, is this still available?' });
    expect(res.status).toBe(201);
  });

  it('still blocks a buyer from a genuinely different campus', async () => {
    const outsiderCtx = await agentFor();
    await registerAndVerify(outsiderCtx.agent, outsiderCtx.csrfToken, 'outsider@localkart.test');
    await mongoose.model('User').updateOne({ email: 'outsider@localkart.test' }, { college: 'ABC Institute' });
    const res = await outsiderCtx.agent.post('/api/messages')
      .set('X-CSRF-Token', outsiderCtx.csrfToken)
      .send({ receiver: sellerId, product: productId, content: 'Hi from another campus' });
    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Messaging is limited to your campus marketplace');
  });

  it('marks a conversation read for the recipient, and only for a participant', async () => {
    const sent = await buyerCtx.agent.post('/api/messages')
      .set('X-CSRF-Token', buyerCtx.csrfToken)
      .send({ receiver: sellerId, product: productId, content: 'Hi, still available?' });
    expect(sent.status).toBe(201);
    expect(sent.body.data.read).toBe(false);

    // The recipient (seller) marks the conversation read. The count is
    // however many buyer messages are still unread — the earlier test in
    // this block already sent one on the same shared listing.
    const before = await sellerCtx.agent.get(`/api/messages?product=${productId}`);
    const unreadCount = before.body.filter((message) => !message.read).length;
    expect(unreadCount).toBeGreaterThanOrEqual(1);
    const marked = await sellerCtx.agent.post('/api/messages/read')
      .set('X-CSRF-Token', sellerCtx.csrfToken)
      .send({ product: productId, with: buyer.id });
    expect(marked.status).toBe(200);
    expect(marked.body.marked).toBe(unreadCount);
    const after = await sellerCtx.agent.get(`/api/messages?product=${productId}`);
    expect(after.body.every((message) => message.read)).toBe(true);
    // Marking again marks nothing — idempotent.
    const again = await sellerCtx.agent.post('/api/messages/read')
      .set('X-CSRF-Token', sellerCtx.csrfToken)
      .send({ product: productId, with: buyer.id });
    expect(again.status).toBe(200);
    expect(again.body.marked).toBe(0);

    // A stranger who is not part of this conversation cannot mark it.
    const strangerCtx = await agentFor();
    await registerAndVerify(strangerCtx.agent, strangerCtx.csrfToken, 'readstranger@localkart.test');
    const denied = await strangerCtx.agent.post('/api/messages/read')
      .set('X-CSRF-Token', strangerCtx.csrfToken)
      .send({ product: productId, with: buyer.id });
    expect(denied.status).toBe(403);

    // Invalid ids are rejected.
    const bad = await sellerCtx.agent.post('/api/messages/read')
      .set('X-CSRF-Token', sellerCtx.csrfToken)
      .send({ product: productId, with: 'not-an-id' });
    expect(bad.status).toBe(400);
  });

  it('counts only the logged-in user\'s unread messages', async () => {
    // The mark-read test above left the seller with nothing unread.
    const sellerBefore = await sellerCtx.agent.get('/api/messages/unread-count');
    expect(sellerBefore.status).toBe(200);
    const buyerBefore = await buyerCtx.agent.get('/api/messages/unread-count');
    expect(buyerBefore.status).toBe(200);

    const sent = await buyerCtx.agent.post('/api/messages')
      .set('X-CSRF-Token', buyerCtx.csrfToken)
      .send({ receiver: sellerId, product: productId, content: 'One more question?' });
    expect(sent.status).toBe(201);

    // Only the receiver's count moves; the sender's does not.
    const sellerAfter = await sellerCtx.agent.get('/api/messages/unread-count');
    expect(sellerAfter.body.unread).toBe(sellerBefore.body.unread + 1);
    const buyerAfter = await buyerCtx.agent.get('/api/messages/unread-count');
    expect(buyerAfter.body.unread).toBe(buyerBefore.body.unread);

    // Read messages stop counting: marking read drops it back.
    const marked = await sellerCtx.agent.post('/api/messages/read')
      .set('X-CSRF-Token', sellerCtx.csrfToken)
      .send({ product: productId, with: buyer.id });
    expect(marked.status).toBe(200);
    const sellerCleared = await sellerCtx.agent.get('/api/messages/unread-count');
    expect(sellerCleared.body.unread).toBe(sellerBefore.body.unread);
  });

  it('requires login for the unread count', async () => {
    const res = await request(app).get('/api/messages/unread-count');
    expect(res.status).toBe(401);
  });

  it('paginates a conversation: newest 50 first, older pages via before, hasMore in the header', async () => {
    // Seed straight through the model — 55 HTTP sends would only
    // re-test sendMessage, which already has its own tests.
    const Message = mongoose.model('Message');
    const seeded = [];
    for (let i = 0; i < 55; i += 1) {
      seeded.push({ sender: buyer.id, receiver: sellerId, product: productId, content: `Paged message ${i}` });
    }
    await Message.create(seeded);
    const total = await Message.countDocuments({ product: productId });
    expect(total).toBeGreaterThanOrEqual(55);

    // Default page: newest 50 in display order, hasMore true.
    const page1 = await buyerCtx.agent.get(`/api/messages?product=${productId}&with=${sellerId}`);
    expect(page1.status).toBe(200);
    expect(Array.isArray(page1.body)).toBe(true);
    expect(page1.body).toHaveLength(50);
    expect(page1.headers['x-has-more']).toBe('true');
    expect(page1.body[page1.body.length - 1].content).toBe('Paged message 54');
    expect(new Date(page1.body[0].createdAt) <= new Date(page1.body[49].createdAt)).toBe(true);

    // Second page: only messages older than the first page's oldest.
    const page1Ids = page1.body.map((message) => message._id);
    const page2 = await buyerCtx.agent.get(`/api/messages?product=${productId}&with=${sellerId}&before=${page1Ids[0]}`);
    expect(page2.status).toBe(200);
    expect(page2.headers['x-has-more']).toBe('false');
    expect(page2.body.length).toBe(total - 50);
    expect(page2.body.some((message) => page1Ids.includes(message._id))).toBe(false);

    // Explicit small limit: newest 2, hasMore true.
    const small = await buyerCtx.agent.get(`/api/messages?product=${productId}&with=${sellerId}&limit=2`);
    expect(small.status).toBe(200);
    expect(small.body).toHaveLength(2);
    expect(small.headers['x-has-more']).toBe('true');
    expect(small.body[1].content).toBe('Paged message 54');
  });

  it('rejects invalid pagination params with 400', async () => {
    const badLimit = await buyerCtx.agent.get(`/api/messages?product=${productId}&limit=0`);
    expect(badLimit.status).toBe(400);
    const hugeLimit = await buyerCtx.agent.get(`/api/messages?product=${productId}&limit=101`);
    expect(hugeLimit.status).toBe(400);
    const nanLimit = await buyerCtx.agent.get(`/api/messages?product=${productId}&limit=abc`);
    expect(nanLimit.status).toBe(400);
    const badBefore = await buyerCtx.agent.get(`/api/messages?product=${productId}&before=not-an-id`);
    expect(badBefore.status).toBe(400);
  });

  it('shares photos in chat: upload, image-only and text+photo sends, and rejects bad input', async () => {
    // A real 1x1 PNG through the real endpoint (no Cloudinary config in
    // tests, so the local /uploads URL comes back).
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
    const uploaded = await buyerCtx.agent.post('/api/messages/upload')
      .set('X-CSRF-Token', buyerCtx.csrfToken)
      .attach('image', png, 'photo.png');
    expect(uploaded.status).toBe(201);
    expect(uploaded.body.url).toMatch(/^\/uploads\/[0-9a-f]{32}\.png$/);

    // Image-only message: no text needed.
    const photoOnly = await buyerCtx.agent.post('/api/messages')
      .set('X-CSRF-Token', buyerCtx.csrfToken)
      .send({ receiver: sellerId, product: productId, image: uploaded.body.url });
    expect(photoOnly.status).toBe(201);
    expect(photoOnly.body.data.image).toBe(uploaded.body.url);

    // Text + photo together.
    const both = await buyerCtx.agent.post('/api/messages')
      .set('X-CSRF-Token', buyerCtx.csrfToken)
      .send({ receiver: sellerId, product: productId, content: 'Here is the photo', image: uploaded.body.url });
    expect(both.status).toBe(201);
    expect(both.body.data.content).toBe('Here is the photo');
    expect(both.body.data.image).toBe(uploaded.body.url);

    // Neither text nor photo.
    const empty = await buyerCtx.agent.post('/api/messages')
      .set('X-CSRF-Token', buyerCtx.csrfToken)
      .send({ receiver: sellerId, product: productId });
    expect(empty.status).toBe(400);

    // An arbitrary user-supplied URL is never trusted as a message image.
    const spoofed = await buyerCtx.agent.post('/api/messages')
      .set('X-CSRF-Token', buyerCtx.csrfToken)
      .send({ receiver: sellerId, product: productId, content: 'Look', image: 'https://evil.example/x.jpg' });
    expect(spoofed.status).toBe(400);

    // A non-image upload is rejected by the multer file filter.
    const notImage = await buyerCtx.agent.post('/api/messages/upload')
      .set('X-CSRF-Token', buyerCtx.csrfToken)
      .attach('image', Buffer.from('not an image'), 'note.txt');
    expect(notImage.status).toBe(400);

    // The seller-reply guard still applies to photo messages: on a fresh
    // listing the seller has never been contacted about, they cannot
    // start the conversation with a photo.
    const [freshProductId] = await seedProducts(sellerCtx.agent, sellerCtx.csrfToken, sellerCtx, 1);
    const sellerFirst = await sellerCtx.agent.post('/api/messages')
      .set('X-CSRF-Token', sellerCtx.csrfToken)
      .send({ receiver: buyer.id, product: freshProductId, image: uploaded.body.url });
    expect(sellerFirst.status).toBe(403);
    expect(sellerFirst.body.message).toBe('Only reply to a student who has contacted you about this listing');

    // The uploaded file lives under backend/uploads — remove it so the
    // test run leaves the tree clean.
    await rm(path.join(process.cwd(), 'uploads', uploaded.body.url.split('/').pop()), { force: true });
  });
});

describe('error handling', () => {
  it('returns clean JSON, never a stack trace, for a bad product id', async () => {
    const res = await request(app).get('/api/products/not-an-id');
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Invalid product id');
    expect(JSON.stringify(res.body)).not.toContain('at ');
  });
});

describe('realtime messages', () => {
  let httpServer;
  let socketUrl;
  let createSocketServer;
  // Shared users + listing: the auth mutation limiter allows 30 auth
  // mutations per 15 min per IP, and every register+verify pair costs
  // two — registering fresh users per test pushed the suite past it.
  let seller;
  let buyer;
  let productId;

  beforeAll(async () => {
    ({ createSocketServer } = await import('../socket'));
    httpServer = http.createServer(app);
    app.set('socketIo', createSocketServer(httpServer));
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    socketUrl = `http://127.0.0.1:${httpServer.address().port}`;
    seller = await connectAs('rt-seller@localkart.test');
    buyer = await connectAs('rt-buyer@localkart.test');
    [productId] = await seedProducts(seller.agent, seller.csrfToken, seller.user, 1);
  });

  afterAll(async () => {
    await new Promise((resolve) => httpServer.close(resolve));
  });

  // Registers a user and returns the agent plus its raw session cookie,
  // which a socket.io-client passes on the handshake like a browser would.
  const connectAs = async (email) => {
    const { agent, csrfToken } = await agentFor();
    const reg = await agent.post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Realtime User', email, password: 'Password@123', college: 'GLA University' });
    expect(reg.status).toBe(200);
    const code = sentCodes[sentCodes.length - 1];
    const verified = await agent.post('/api/auth/verify-email')
      .set('X-CSRF-Token', csrfToken)
      .send({ email, code });
    expect(verified.status).toBe(201);
    const cookie = (verified.headers['set-cookie'] || []).map((part) => part.split(';')[0]).join('; ');
    expect(cookie).toContain('lk_session=');
    return { agent, csrfToken, cookie, user: verified.body.user };
  };

  const waitFor = (socket, event, timeoutMs = 5000) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no ${event} within ${timeoutMs}ms`)), timeoutMs);
    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });

  it('rejects a socket handshake with no session cookie', async () => {
    const socket = ioClient(socketUrl, { reconnection: false });
    const error = await waitFor(socket, 'connect_error');
    expect(error.message).toMatch(/unauthorized/i);
    socket.disconnect();
  }, 15000);

  it('delivers a new message to the receiver socket the moment it is sent', async () => {
    const listing = await request(app).get(`/api/products/${productId}`);
    const sellerSocket = ioClient(socketUrl, {
      reconnection: false,
      extraHeaders: { Cookie: seller.cookie },
    });
    await waitFor(sellerSocket, 'connect');
    const delivered = waitFor(sellerSocket, 'message:new');
    const res = await buyer.agent.post('/api/messages')
      .set('X-CSRF-Token', buyer.csrfToken)
      .send({ receiver: listing.body.seller._id, product: productId, content: 'Realtime hello' });
    expect(res.status).toBe(201);
    const message = await delivered;
    expect(message.content).toBe('Realtime hello');
    expect(String(message.product?._id || message.product)).toBe(productId);
    sellerSocket.disconnect();
  }, 15000);

  it('tells the sender live when the recipient reads the chat', async () => {
    const listing = await request(app).get(`/api/products/${productId}`);
    const buyerSocket = ioClient(socketUrl, {
      reconnection: false,
      extraHeaders: { Cookie: buyer.cookie },
    });
    try {
      await waitFor(buyerSocket, 'connect');
      const readEvent = waitFor(buyerSocket, 'message:read');
      const sent = await buyer.agent.post('/api/messages')
        .set('X-CSRF-Token', buyer.csrfToken)
        .send({ receiver: listing.body.seller._id, product: productId, content: 'Read receipt hello' });
      expect(sent.status).toBe(201);
      // However many buyer messages are still unread (the delivery test
      // already sent one on this shared listing) is how many get marked.
      const before = await seller.agent.get(`/api/messages?product=${productId}`);
      const unreadCount = before.body.filter((message) => !message.read).length;
      expect(unreadCount).toBeGreaterThanOrEqual(1);
      const marked = await seller.agent.post('/api/messages/read')
        .set('X-CSRF-Token', seller.csrfToken)
        .send({ product: productId, with: buyer.user.id });
      expect(marked.status).toBe(200);
      expect(marked.body.marked).toBe(unreadCount);
      const event = await readEvent;
      expect(String(event.product)).toBe(productId);
      expect(String(event.reader)).toBe(seller.user.id);
    } finally {
      buyerSocket.disconnect();
    }
  }, 15000);

  it('relays a typing indicator to the receiver with the authenticated sender', async () => {
    const sellerSocket = ioClient(socketUrl, {
      reconnection: false,
      extraHeaders: { Cookie: seller.cookie },
    });
    const buyerSocket = ioClient(socketUrl, {
      reconnection: false,
      extraHeaders: { Cookie: buyer.cookie },
    });
    try {
      await Promise.all([waitFor(sellerSocket, 'connect'), waitFor(buyerSocket, 'connect')]);
      const typing = waitFor(sellerSocket, 'typing');
      // A spoofed sender in the payload must be ignored.
      buyerSocket.emit('typing', { receiver: seller.user.id, product: productId, sender: 'spoofed' });
      const event = await typing;
      expect(String(event.sender)).toBe(buyer.user.id);
      expect(String(event.product)).toBe(productId);
    } finally {
      sellerSocket.disconnect();
      buyerSocket.disconnect();
    }
  }, 15000);

  const messageAlerts = () => sentEmails.filter((email) => email.subject === 'New message on LocalKart');

  it('emails the offline receiver once per unread conversation', async () => {
    // The read-receipt test above left the seller with nothing unread,
    // and no socket is connected now, so the seller is offline.
    const marked = await seller.agent.post('/api/messages/read')
      .set('X-CSRF-Token', seller.csrfToken)
      .send({ product: productId, with: buyer.user.id });
    expect(marked.status).toBe(200);
    const before = messageAlerts().length;

    const first = await buyer.agent.post('/api/messages')
      .set('X-CSRF-Token', buyer.csrfToken)
      .send({ receiver: seller.user.id, product: productId, content: 'Email alert hello, is the book still there?' });
    expect(first.status).toBe(201);
    expect(messageAlerts().length).toBe(before + 1);
    const alert = messageAlerts()[messageAlerts().length - 1];
    expect(alert.to).toBe('rt-seller@localkart.test');
    expect(alert.text).toContain('Email alert hello');
    expect(alert.text).toContain(`/messages/${productId}/${buyer.user.id}`);

    // A second message while the first is still unread earns no second email.
    const second = await buyer.agent.post('/api/messages')
      .set('X-CSRF-Token', buyer.csrfToken)
      .send({ receiver: seller.user.id, product: productId, content: 'Second message, still unread' });
    expect(second.status).toBe(201);
    expect(messageAlerts().length).toBe(before + 1);
  }, 15000);

  it('does not email when the receiver is online', async () => {
    const marked = await seller.agent.post('/api/messages/read')
      .set('X-CSRF-Token', seller.csrfToken)
      .send({ product: productId, with: buyer.user.id });
    expect(marked.status).toBe(200);
    const before = messageAlerts().length;
    const sellerSocket = ioClient(socketUrl, {
      reconnection: false,
      extraHeaders: { Cookie: seller.cookie },
    });
    try {
      await waitFor(sellerSocket, 'connect');
      const sent = await buyer.agent.post('/api/messages')
        .set('X-CSRF-Token', buyer.csrfToken)
        .send({ receiver: seller.user.id, product: productId, content: 'Online, no email needed' });
      expect(sent.status).toBe(201);
      expect(messageAlerts().length).toBe(before);
    } finally {
      sellerSocket.disconnect();
    }
  }, 15000);

  it('still returns 201 when the email send fails', async () => {
    const marked = await seller.agent.post('/api/messages/read')
      .set('X-CSRF-Token', seller.csrfToken)
      .send({ product: productId, with: buyer.user.id });
    expect(marked.status).toBe(200);
    const failingFetch = async (url, options) => {
      if (String(url).includes('api.brevo.com')) throw new Error('Brevo is down');
      return realFetch(url, options);
    };
    global.fetch = failingFetch;
    try {
      const sent = await buyer.agent.post('/api/messages')
        .set('X-CSRF-Token', buyer.csrfToken)
        .send({ receiver: seller.user.id, product: productId, content: 'Brevo is down, message must still send' });
      expect(sent.status).toBe(201);
    } finally {
      global.fetch = captureBrevoCode;
    }
  }, 15000);
});

describe('otp email provider failure', () => {
  // Brevo rejecting the send (e.g. its IP security blocking the host, as
  // inferred on 2026-12-12): the user must get a clear 503, the log must
  // carry the provider status + code, and the failed send must not burn
  // the resend cooldown or hourly quota — an immediate retry works.
  const brevoRejectingFetch = async (url, options) => {
    if (String(url).includes('api.brevo.com')) {
      const body = JSON.stringify({ code: 'unauthorized', message: 'Key not found' });
      return { ok: false, status: 401, text: async () => body, json: async () => JSON.parse(body) };
    }
    return realFetch(url, options);
  };

  it('signup: 503 with a clear message, provider detail logged, retry not blocked', async () => {
    const { agent, csrfToken } = await agentFor();
    const logged = [];
    const realConsoleError = console.error;
    console.error = (...args) => logged.push(args.join(' '));
    global.fetch = brevoRejectingFetch;
    let failed;
    try {
      failed = await agent.post('/api/auth/register')
        .set('X-CSRF-Token', csrfToken)
        .send({ name: 'Otp Fail', email: 'otp-fail@localkart.test', password: 'Password@123', college: 'GLA University' });
    } finally {
      console.error = realConsoleError;
      global.fetch = captureBrevoCode;
    }
    expect(failed.status).toBe(503);
    expect(failed.body.message).toBe('Could not send the verification email. Please try again later.');
    const logLine = logged.join('\n');
    expect(logLine).toContain('401');
    expect(logLine).toContain('unauthorized');
    // The OTP code itself must never reach the logs.
    expect(logLine).not.toMatch(/\b\d{6}\b/);

    // Immediate retry: no 60s cooldown, no quota burned by the failure.
    const retry = await agent.post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Otp Fail', email: 'otp-fail@localkart.test', password: 'Password@123', college: 'GLA University' });
    expect(retry.status).toBe(200);
  });

  it('forgot-password: 503 on provider failure, retry not blocked', async () => {
    const { agent, csrfToken } = await agentFor();
    // Seeded directly, not via /register: the suite already sits near the
    // per-IP email-code limiter cap (20/hour), and this test only needs
    // an existing account for the reset send to be attempted.
    await mongoose.model('User').create({
      name: 'Otp Reset',
      email: 'otp-reset@localkart.test',
      password: 'seeded-not-a-login',
      college: 'GLA',
    });

    global.fetch = brevoRejectingFetch;
    let failed;
    try {
      failed = await agent.post('/api/auth/forgot-password')
        .set('X-CSRF-Token', csrfToken)
        .send({ email: 'otp-reset@localkart.test' });
    } finally {
      global.fetch = captureBrevoCode;
    }
    expect(failed.status).toBe(503);
    expect(failed.body.message).toBe('Could not send the password reset email. Please try again later.');

    const retry = await agent.post('/api/auth/forgot-password')
      .set('X-CSRF-Token', csrfToken)
      .send({ email: 'otp-reset@localkart.test' });
    expect(retry.status).toBe(200);
  });
});

describe('seller profile and reviews', () => {
  let seller;
  let buyerAgent;
  let buyerCsrf;
  let soldProductId;
  let activeProductId;

  beforeAll(async () => {
    // Seed directly: the auth IP rate limit is spent by earlier suites.
    const User = mongoose.model('User');
    const Product = mongoose.model('Product');
    seller = await User.create({
      name: 'Profile Seller', email: 'profile-seller@localkart.test',
      password: 'Password@123', college: 'GLA',
    });
    const buyer = await User.create({
      name: 'Profile Buyer', email: 'profile-buyer@localkart.test',
      password: 'Password@123', college: 'GLA',
    });
    const sold = await Product.create({
      title: 'Sold Cycle', description: 'Already sold', category: 'Cycles',
      price: 3000, seller: seller._id, college: 'GLA',
      status: 'sold', purchasedBy: buyer._id,
    });
    const active = await Product.create({
      title: 'Active Book', description: 'Still for sale', category: 'Books',
      price: 200, seller: seller._id, college: 'GLA',
    });
    soldProductId = String(sold._id);
    activeProductId = String(active._id);

    const { default: jwt } = await import('jsonwebtoken');
    const token = jwt.sign({ id: buyer._id, authVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '7d' });
    const ctx = await agentFor();
    buyerAgent = ctx.agent;
    buyerCsrf = ctx.csrfToken;
    buyerAgent.set('Cookie', `lk_session=${token}; lk_csrf=${buyerCsrf}`);
  });

  it('serves a public profile with active listings only, no email or phone', async () => {
    const res = await request(app).get(`/api/users/${seller._id}/profile`);
    expect(res.status).toBe(200);
    expect(res.body.user.name).toBe('Profile Seller');
    expect(res.body.user.email).toBeUndefined();
    expect(res.body.user.phone).toBeUndefined();
    expect(res.body.listings.map((p) => p._id)).toEqual([activeProductId]);
    expect(res.body.reviewCount).toBe(0);
    expect(res.body.averageRating).toBeNull();
  });

  it('rejects a malformed profile id with 400 and a missing user with 404', async () => {
    expect((await request(app).get('/api/users/not-an-id/profile')).status).toBe(400);
    expect((await request(app).get(`/api/users/${new mongoose.Types.ObjectId()}/profile`)).status).toBe(404);
  });

  it('lets only the buyer of the sold item review the seller, once', async () => {
    const review = (body) => buyerAgent.post('/api/reviews').set('X-CSRF-Token', buyerCsrf).send(body);

    // Not sold yet / not the buyer of that sale.
    expect((await review({ reviewedUser: seller._id, product: activeProductId, rating: 5 })).status).toBe(403);
    // Wrong reviewed user.
    expect((await review({ reviewedUser: new mongoose.Types.ObjectId(), product: soldProductId, rating: 5 })).status).toBe(400);

    const created = await review({ reviewedUser: seller._id, product: soldProductId, rating: 4, comment: 'Smooth meetup' });
    expect(created.status).toBe(201);
    expect(created.body.averageRating).toBe(4);

    // Second review for the same purchase is refused.
    expect((await review({ reviewedUser: seller._id, product: soldProductId, rating: 5 })).status).toBe(409);

    const profile = await request(app).get(`/api/users/${seller._id}/profile`);
    expect(profile.body.reviewCount).toBe(1);
    expect(profile.body.averageRating).toBe(4);
    expect(profile.body.reviews[0].reviewer.name).toBe('Profile Buyer');
    expect(profile.body.reviews[0].product.title).toBe('Sold Cycle');
  });
});

describe('saved listings', () => {
  let buyer;
  let productId;

  beforeAll(async () => {
    // Seed directly instead of registering: the auth IP rate limit is
    // already spent by the earlier suites in this file.
    const User = mongoose.model('User');
    const Product = mongoose.model('Product');
    const seller = await User.create({
      name: 'Saved Seller', email: 'saved-seller@localkart.test',
      password: 'Password@123', college: 'GLA',
    });
    const buyerUser = await User.create({
      name: 'Saved Buyer', email: 'saved-buyer@localkart.test',
      password: 'Password@123', college: 'GLA',
    });
    const product = await Product.create({
      title: 'Saved Test Book', description: 'A book worth saving',
      category: 'Books', price: 250, seller: seller._id, college: 'GLA',
    });
    productId = String(product._id);

    const { default: jwt } = await import('jsonwebtoken');
    const token = jwt.sign({ id: buyerUser._id, authVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '7d' });
    buyer = await agentFor();
    buyer.agent.set('Cookie', `lk_session=${token}; lk_csrf=${buyer.csrfToken}`);
  });

  it('requires login to list, save and unsave', async () => {
    expect((await request(app).get('/api/users/me/saved')).status).toBe(401);
    const { agent, csrfToken } = await agentFor();
    expect((await agent.post(`/api/users/me/saved/${productId}`).set('X-CSRF-Token', csrfToken)).status).toBe(401);
    expect((await agent.delete(`/api/users/me/saved/${productId}`).set('X-CSRF-Token', csrfToken)).status).toBe(401);
  });

  it('saves idempotently, lists newest first, and unsaves idempotently', async () => {
    const save = () => buyer.agent.post(`/api/users/me/saved/${productId}`).set('X-CSRF-Token', buyer.csrfToken);
    expect((await save()).status).toBe(200);
    expect((await save()).status).toBe(200);

    const listed = await buyer.agent.get('/api/users/me/saved');
    expect(listed.status).toBe(200);
    expect(listed.body.map((product) => product._id)).toEqual([productId]);
    expect(listed.body[0].seller.name).toBeTruthy();

    const unsave = () => buyer.agent.delete(`/api/users/me/saved/${productId}`).set('X-CSRF-Token', buyer.csrfToken);
    expect((await unsave()).status).toBe(200);
    expect((await unsave()).status).toBe(200);
    expect((await buyer.agent.get('/api/users/me/saved')).body).toEqual([]);
  });

  it('rejects a malformed id with 400 and a missing product with 404', async () => {
    const bad = await buyer.agent.post('/api/users/me/saved/not-an-id').set('X-CSRF-Token', buyer.csrfToken);
    expect(bad.status).toBe(400);
    const missing = await buyer.agent.post(`/api/users/me/saved/${new mongoose.Types.ObjectId()}`)
      .set('X-CSRF-Token', buyer.csrfToken);
    expect(missing.status).toBe(404);
  });
});

describe('purchase history', () => {
  let buyerAgent;
  let boughtId;
  let requestedId;

  beforeAll(async () => {
    const User = mongoose.model('User');
    const Product = mongoose.model('Product');
    const seller = await User.create({
      name: 'History Seller', email: 'history-seller@localkart.test',
      password: 'Password@123', college: 'GLA',
    });
    const buyer = await User.create({
      name: 'History Buyer', email: 'history-buyer@localkart.test',
      password: 'Password@123', college: 'GLA',
    });
    const other = await User.create({
      name: 'History Other', email: 'history-other@localkart.test',
      password: 'Password@123', college: 'GLA',
    });
    const bought = await Product.create({
      title: 'Bought Phone', description: 'Done deal', category: 'Mobiles',
      price: 8000, seller: seller._id, college: 'GLA',
      status: 'sold', purchasedBy: buyer._id,
    });
    const requested = await Product.create({
      title: 'Requested Laptop', description: 'Waiting', category: 'Laptops',
      price: 30000, seller: seller._id, college: 'GLA',
      purchaseRequestedBy: buyer._id, purchaseRequestedAt: new Date(),
    });
    await Product.create({
      title: 'Someone Elses Buy', description: 'Not mine', category: 'Audio',
      price: 900, seller: seller._id, college: 'GLA',
      status: 'sold', purchasedBy: other._id,
    });
    boughtId = String(bought._id);
    requestedId = String(requested._id);

    const { default: jwt } = await import('jsonwebtoken');
    const token = jwt.sign({ id: buyer._id, authVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '7d' });
    const ctx = await agentFor();
    buyerAgent = ctx.agent;
    buyerAgent.set('Cookie', `lk_session=${token}; lk_csrf=${ctx.csrfToken}`);
  });

  it('requires login', async () => {
    expect((await request(app).get('/api/users/me/purchases')).status).toBe(401);
  });

  it('lists only my purchases with their state and seller name', async () => {
    const res = await buyerAgent.get('/api/users/me/purchases');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    const byId = Object.fromEntries(res.body.map((p) => [p._id, p]));
    expect(byId[boughtId].purchaseState).toBe('purchased');
    expect(byId[requestedId].purchaseState).toBe('requested');
    expect(byId[boughtId].seller.name).toBe('History Seller');
  });
});


describe('similar listings', () => {
  let targetId;

  beforeAll(async () => {
    const User = mongoose.model('User');
    const Product = mongoose.model('Product');
    const seller = await User.create({
      name: 'Similar Seller', email: 'similar-seller@localkart.test',
      password: 'Password@123', college: 'GLA',
    });
    const target = await Product.create({
      title: 'Similar Target', description: 'Base', category: 'Audio',
      price: 1000, seller: seller._id, college: 'GLA',
    });
    targetId = String(target._id);
    await Product.create([
      { title: 'Similar Near', description: 'Near price', category: 'Audio', price: 1100, seller: seller._id, college: 'GLA' },
      { title: 'Similar Far', description: 'Far price', category: 'Audio', price: 5000, seller: seller._id, college: 'GLA' },
      { title: 'Similar Sold', description: 'Sold', category: 'Audio', price: 1050, seller: seller._id, college: 'GLA', status: 'sold' },
      { title: 'Similar Other Category', description: 'Other', category: 'Books', price: 1000, seller: seller._id, college: 'GLA' },
    ]);
  });

  it('returns same-category active listings, closest price first, without itself', async () => {
    const response = await request(app).get(`/api/products/${targetId}/similar`);
    expect(response.status).toBe(200);
    const titles = response.body.map((item) => item.title);
    expect(titles).not.toContain('Similar Target');
    expect(titles).not.toContain('Similar Sold');
    expect(titles).not.toContain('Similar Other Category');
    expect(titles.indexOf('Similar Near')).toBeLessThan(titles.indexOf('Similar Far'));
  });

  it('404s for a missing product and 400s for a bad id', async () => {
    const missing = await request(app).get('/api/products/64b64c2f4f1a2b3c4d5e6f70/similar');
    expect(missing.status).toBe(404);
    const bad = await request(app).get('/api/products/not-an-id/similar');
    expect(bad.status).toBe(400);
  });
});

describe('notifications', () => {
  let sellerAgent;
  let sellerCsrf;
  let buyerAgent;
  let buyerCsrf;
  let productId;

  beforeAll(async () => {
    const User = mongoose.model('User');
    const Product = mongoose.model('Product');
    const Message = mongoose.model('Message');
    const seller = await User.create({
      name: 'Notify Seller', email: 'notify-seller@localkart.test',
      password: 'Password@123', college: 'GLA',
    });
    const buyer = await User.create({
      name: 'Notify Buyer', email: 'notify-buyer@localkart.test',
      password: 'Password@123', college: 'GLA',
    });
    const product = await Product.create({
      title: 'Notify Cycle', description: 'Bell test', category: 'Cycles',
      price: 2500, seller: seller._id, college: 'GLA',
    });
    productId = String(product._id);
    await Message.create({
      sender: buyer._id, receiver: seller._id, product: product._id,
      content: 'Is this available?',
    });

    const { default: jwt } = await import('jsonwebtoken');
    const sign = (user) => jwt.sign({ id: user._id, authVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '7d' });
    const sellerCtx = await agentFor();
    sellerAgent = sellerCtx.agent;
    sellerCsrf = sellerCtx.csrfToken;
    sellerAgent.set('Cookie', `lk_session=${sign(seller)}; lk_csrf=${sellerCsrf}`);
    const buyerCtx = await agentFor();
    buyerAgent = buyerCtx.agent;
    buyerCsrf = buyerCtx.csrfToken;
    buyerAgent.set('Cookie', `lk_session=${sign(buyer)}; lk_csrf=${buyerCsrf}`);
  });

  it('requires login', async () => {
    expect((await request(app).get('/api/notifications')).status).toBe(401);
  });

  it('notifies seller on purchase request, buyer on confirm, seller on review', async () => {
    const requested = await buyerAgent.post(`/api/products/${productId}/purchase`)
      .set('X-CSRF-Token', buyerCsrf);
    expect(requested.status).toBe(200);

    let sellerInbox = await sellerAgent.get('/api/notifications');
    expect(sellerInbox.body.unreadCount).toBe(1);
    expect(sellerInbox.body.notifications[0].type).toBe('purchase_request');

    const confirmed = await sellerAgent.post(`/api/products/${productId}/confirm-sale`)
      .set('X-CSRF-Token', sellerCsrf);
    expect(confirmed.status).toBe(200);

    const buyerInbox = await buyerAgent.get('/api/notifications');
    expect(buyerInbox.body.notifications[0].type).toBe('sale_confirmed');
    expect(buyerInbox.body.notifications[0].link).toBe(`/product/${productId}`);

    const sellerId = buyerInbox.body.notifications[0].actor._id;
    const review = await buyerAgent.post('/api/reviews')
      .set('X-CSRF-Token', buyerCsrf)
      .send({ reviewedUser: sellerId, product: productId, rating: 5, comment: 'Great' });
    expect(review.status).toBe(201);

    sellerInbox = await sellerAgent.get('/api/notifications');
    expect(sellerInbox.body.unreadCount).toBe(2);
    expect(sellerInbox.body.notifications[0].type).toBe('review_received');
  });

  it('marks one and all as read, only for the owner', async () => {
    const inbox = await sellerAgent.get('/api/notifications');
    const first = inbox.body.notifications[0];

    const stranger = await buyerAgent.post(`/api/notifications/${first._id}/read`)
      .set('X-CSRF-Token', buyerCsrf);
    expect(stranger.status).toBe(404);

    const read = await sellerAgent.post(`/api/notifications/${first._id}/read`)
      .set('X-CSRF-Token', sellerCsrf);
    expect(read.status).toBe(200);
    expect(read.body.notification.read).toBe(true);

    await sellerAgent.post('/api/notifications/read-all').set('X-CSRF-Token', sellerCsrf);
    const after = await sellerAgent.get('/api/notifications');
    expect(after.body.unreadCount).toBe(0);
  });
});

describe('price drop alerts', () => {
  let sellerAgent;
  let sellerCsrf;
  let saverAgent;
  let productId;

  beforeAll(async () => {
    const User = mongoose.model('User');
    const Product = mongoose.model('Product');
    const seller = await User.create({
      name: 'Drop Seller', email: 'drop-seller@localkart.test',
      password: 'Password@123', college: 'GLA',
    });
    const product = await Product.create({
      title: 'Drop Laptop', description: 'Watch the price', category: 'Laptops',
      price: 20000, seller: seller._id, college: 'GLA',
    });
    productId = String(product._id);
    const saver = await User.create({
      name: 'Drop Saver', email: 'drop-saver@localkart.test',
      password: 'Password@123', college: 'GLA', savedProducts: [product._id],
    });
    await User.create({
      name: 'Drop Bystander', email: 'drop-bystander@localkart.test',
      password: 'Password@123', college: 'GLA',
    });

    const { default: jwt } = await import('jsonwebtoken');
    const sign = (user) => jwt.sign({ id: user._id, authVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '7d' });
    const sellerCtx = await agentFor();
    sellerAgent = sellerCtx.agent;
    sellerCsrf = sellerCtx.csrfToken;
    sellerAgent.set('Cookie', `lk_session=${sign(seller)}; lk_csrf=${sellerCsrf}`);
    const saverCtx = await agentFor();
    saverAgent = saverCtx.agent;
    saverAgent.set('Cookie', `lk_session=${sign(saver)}; lk_csrf=${saverCtx.csrfToken}`);
  });

  it('notifies savers on a price drop, not on a rise or no change', async () => {
    const setPrice = (price) => sellerAgent.put(`/api/products/${productId}`)
      .set('X-CSRF-Token', sellerCsrf).send({ price });

    expect((await setPrice(20000)).status).toBe(200);
    expect((await setPrice(21000)).status).toBe(200);
    let inbox = await saverAgent.get('/api/notifications');
    expect(inbox.body.unreadCount).toBe(0);

    expect((await setPrice(18000)).status).toBe(200);
    inbox = await saverAgent.get('/api/notifications');
    expect(inbox.body.unreadCount).toBe(1);
    expect(inbox.body.notifications[0].type).toBe('price_drop');
    expect(inbox.body.notifications[0].body).toContain('18,000');
    expect(inbox.body.notifications[0].link).toBe(`/product/${productId}`);
  });
});
