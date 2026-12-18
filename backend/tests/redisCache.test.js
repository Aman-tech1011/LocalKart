// Redis-backed rate limiter + listings cache, tested against a fake
// in-memory Redis — no live Upstash needed, and no credentials anywhere
// in this file. The fake honours TTLs and has a clock the tests can
// advance, so window expiry is tested without real waiting.
import { describe, expect, it, beforeEach } from 'vitest';
import {
  buildListingsCacheKey,
  getCachedListings,
  setCachedListings,
  invalidateListingsCache,
  getCacheStats,
  resetCacheStats,
  isRedisConfigured,
  getRedisClient,
} from '../utils/redis';
import createRedisRateLimitStore from '../middleware/redisRateLimitStore';

// Short TTL so the expiry test advances the fake clock, not real time.
process.env.LISTINGS_CACHE_TTL_SECONDS = '1';

class FakeRedis {
  constructor() {
    this.store = new Map();
    this.clockOffsetMs = 0;
  }

  now() {
    return Date.now() + this.clockOffsetMs;
  }

  advance(ms) {
    this.clockOffsetMs += ms;
  }

  entry(key) {
    const found = this.store.get(key);
    if (!found) return undefined;
    if (found.expiresAt !== null && found.expiresAt <= this.now()) {
      this.store.delete(key);
      return undefined;
    }
    return found;
  }

  async get(key) {
    const found = this.entry(key);
    return found ? found.value : null;
  }

  async set(key, value, options) {
    const expiresAt = options && options.ex ? this.now() + options.ex * 1000 : null;
    this.store.set(key, { value: String(value), expiresAt });
    return 'OK';
  }

  async incr(key) {
    const found = this.entry(key);
    const next = (found ? Number(found.value) || 0 : 0) + 1;
    this.store.set(key, { value: String(next), expiresAt: found ? found.expiresAt : null });
    return next;
  }

  async decr(key) {
    const found = this.entry(key);
    const next = (found ? Number(found.value) || 0 : 0) - 1;
    this.store.set(key, { value: String(next), expiresAt: found ? found.expiresAt : null });
    return next;
  }

  async expire(key, seconds) {
    const found = this.entry(key);
    if (!found) return 0;
    found.expiresAt = this.now() + seconds * 1000;
    return 1;
  }

  async ttl(key) {
    const found = this.entry(key);
    if (!found) return -2;
    if (found.expiresAt === null) return -1;
    return Math.ceil((found.expiresAt - this.now()) / 1000);
  }

  async del(key) {
    return this.store.delete(key) ? 1 : 0;
  }
}

// Every method throws: the store/cache must fail open, never fail the request.
const throwingRedis = new Proxy({}, {
  get: () => async () => { throw new Error('redis down'); },
});

const sampleListings = [
  { _id: 'a', title: 'Java Notes', price: 100 },
  { _id: 'b', title: 'Python Book', price: 200 },
];

describe('redis rate-limit store', () => {
  it('counts hits per key and returns a reset time inside the window', async () => {
    const redis = new FakeRedis();
    const store = createRedisRateLimitStore({ redis, windowMs: 60 * 1000 });
    const first = await store.increment('user-1');
    expect(first.totalHits).toBe(1);
    expect(first.resetTime.getTime()).toBeGreaterThan(Date.now());
    expect(first.resetTime.getTime()).toBeLessThanOrEqual(Date.now() + 60 * 1000);
    const second = await store.increment('user-1');
    expect(second.totalHits).toBe(2);
    const other = await store.increment('user-2');
    expect(other.totalHits).toBe(1);
  });

  it('decrement lowers the count and resetKey restarts it', async () => {
    const redis = new FakeRedis();
    const store = createRedisRateLimitStore({ redis, windowMs: 60 * 1000 });
    await store.increment('user-1');
    await store.increment('user-1');
    await store.decrement('user-1');
    expect((await store.increment('user-1')).totalHits).toBe(2);
    await store.resetKey('user-1');
    expect((await store.increment('user-1')).totalHits).toBe(1);
  });

  it('starts a fresh window once the TTL passes', async () => {
    const redis = new FakeRedis();
    const store = createRedisRateLimitStore({ redis, windowMs: 1000 });
    expect((await store.increment('user-1')).totalHits).toBe(1);
    redis.advance(1100);
    expect((await store.increment('user-1')).totalHits).toBe(1);
  });

  it('fails open when Redis is down: never blocks, never throws', async () => {
    const store = createRedisRateLimitStore({ redis: throwingRedis, windowMs: 60 * 1000 });
    const result = await store.increment('user-1');
    expect(result.totalHits).toBe(0);
    await expect(store.decrement('user-1')).resolves.toBeUndefined();
    await expect(store.resetKey('user-1')).resolves.toBeUndefined();
  });
});

describe('listings cache', () => {
  beforeEach(() => {
    resetCacheStats();
  });

  it('builds the same key for the same query, different keys for different queries', async () => {
    const redis = new FakeRedis();
    const a = await buildListingsCacheKey({ search: 'Java', category: 'Books' }, redis);
    const b = await buildListingsCacheKey({ category: 'Books', search: 'Java' }, redis);
    const c = await buildListingsCacheKey({ search: 'Python', category: 'Books' }, redis);
    const d = await buildListingsCacheKey({ category: 'Books', search: '' }, redis);
    const e = await buildListingsCacheKey({ category: 'Books' }, redis);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(d).toBe(e);
    expect(a).toMatch(/^localkart:products:v0:[0-9a-f]{32}$/);
  });

  it('separates cache keys per pagination page', async () => {
    const redis = new FakeRedis();
    const page1 = await buildListingsCacheKey({ category: 'Books', limit: '50', offset: '0' }, redis);
    const page1Again = await buildListingsCacheKey({ offset: '0', limit: '50', category: 'Books' }, redis);
    const page2 = await buildListingsCacheKey({ category: 'Books', limit: '50', offset: '50' }, redis);
    const smallerPage = await buildListingsCacheKey({ category: 'Books', limit: '10', offset: '0' }, redis);
    const unpaged = await buildListingsCacheKey({ category: 'Books' }, redis);
    expect(page1).toBe(page1Again);
    expect(page1).not.toBe(page2);
    expect(page1).not.toBe(smallerPage);
    // Pre-pagination entries (no page in the key) never collide with a page.
    expect(page1).not.toBe(unpaged);
  });

  it('returns a miss before set, a hit after set, and counts both', async () => {
    const redis = new FakeRedis();
    const query = { category: 'Books' };
    expect(await getCachedListings(query, redis)).toEqual({ hit: false, value: null });
    await setCachedListings(query, sampleListings, redis);
    const cached = await getCachedListings(query, redis);
    expect(cached.hit).toBe(true);
    expect(cached.value).toEqual(sampleListings);
    expect(getCacheStats()).toEqual({ hits: 1, misses: 1 });
  });

  it('retires cached listings when the version is invalidated', async () => {
    const redis = new FakeRedis();
    const query = { category: 'Books' };
    await setCachedListings(query, sampleListings, redis);
    expect((await getCachedListings(query, redis)).hit).toBe(true);
    await invalidateListingsCache(redis);
    expect(await getCachedListings(query, redis)).toEqual({ hit: false, value: null });
    await setCachedListings(query, sampleListings, redis);
    expect((await getCachedListings(query, redis)).hit).toBe(true);
  });

  it('expires entries after the TTL', async () => {
    const redis = new FakeRedis();
    const query = { category: 'Books' };
    await setCachedListings(query, sampleListings, redis);
    expect((await getCachedListings(query, redis)).hit).toBe(true);
    redis.advance(1100);
    expect(await getCachedListings(query, redis)).toEqual({ hit: false, value: null });
  });

  it('fails open when Redis is down: miss on read, no throw on write/invalidate', async () => {
    const query = { category: 'Books' };
    expect(await getCachedListings(query, throwingRedis)).toEqual({ hit: false, value: null });
    await expect(setCachedListings(query, sampleListings, throwingRedis)).resolves.toBeUndefined();
    await expect(invalidateListingsCache(throwingRedis)).resolves.toBeUndefined();
  });
});

describe('redis env gating', () => {
  it('is off without Upstash env vars, so the app keeps today’s behaviour', () => {
    expect(isRedisConfigured()).toBe(false);
    expect(getRedisClient()).toBeNull();
  });
});
