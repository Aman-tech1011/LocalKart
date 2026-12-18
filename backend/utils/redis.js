const { Redis } = require('@upstash/redis');
const crypto = require('node:crypto');

// Upstash Redis (REST) — optional. When UPSTASH_REDIS_REST_URL and
// UPSTASH_REDIS_REST_TOKEN are set (Render env vars), the message rate
// limiter and the listings cache share one Redis so every Render
// instance counts the same bucket and serves the same cached list.
// When they are absent the app behaves exactly as before: the limiter
// stays process-local and listings are never cached.
// Secrets are read from process.env only — never logged, never hardcoded.

const LISTINGS_CACHE_PREFIX = 'localkart:products:';
const LISTINGS_VERSION_KEY = 'localkart:products:version';

const cacheStats = { hits: 0, misses: 0 };

let client = null;
let configured = null;

function isRedisConfigured() {
  if (configured === null) {
    configured = Boolean(
      process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    );
  }
  return configured;
}

function getRedisClient() {
  if (!isRedisConfigured()) return null;
  if (!client) {
    client = new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL,
      token: process.env.UPSTASH_REDIS_REST_TOKEN,
      // A limiter/cache must never stall a request on retries: one
      // attempt, then fail open (every helper below swallows the error).
      retry: false,
    });
  }
  return client;
}

// Short on purpose: listings change rarely, but a sold/created listing
// must not linger. 60s absorbs homepage reload bursts while keeping
// the list at most a minute stale. Env-overridable for tests/tuning.
function getListingsCacheTtlSeconds() {
  const ttl = Number(process.env.LISTINGS_CACHE_TTL_SECONDS);
  return Number.isFinite(ttl) && ttl > 0 ? Math.floor(ttl) : 60;
}

// Only the params that change the listing result belong in the key;
// anything else (e.g. a tracking param) must not split the cache.
function buildListingsQueryHash(query) {
  const picked = {};
  for (const field of ['category', 'minPrice', 'maxPrice', 'search', 'status', 'college', 'limit', 'offset']) {
    if (query[field] !== undefined && query[field] !== '') picked[field] = String(query[field]);
  }
  return crypto.createHash('sha256').update(JSON.stringify(picked)).digest('hex').slice(0, 32);
}

async function getListingsVersion(redisClient = getRedisClient()) {
  if (!redisClient) return 0;
  try {
    const parsed = Number(await redisClient.get(LISTINGS_VERSION_KEY));
    return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 0;
  } catch (error) {
    console.error('Listings cache version read failed:', error.message);
    return 0;
  }
}

async function buildListingsCacheKey(query, redisClient = getRedisClient()) {
  if (!redisClient) return null;
  const version = await getListingsVersion(redisClient);
  return `${LISTINGS_CACHE_PREFIX}v${version}:${buildListingsQueryHash(query)}`;
}

async function getCachedListings(query, redisClient = getRedisClient()) {
  if (!redisClient) return { hit: false, value: null };
  try {
    const key = await buildListingsCacheKey(query, redisClient);
    const raw = await redisClient.get(key);
    if (raw === null || raw === undefined) {
      cacheStats.misses += 1;
      return { hit: false, value: null };
    }
    cacheStats.hits += 1;
    // The real client auto-parses stored JSON; a raw string (tests,
    // or a plain-text value) is parsed here instead.
    const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return { hit: true, value };
  } catch (error) {
    console.error('Listings cache read failed:', error.message);
    return { hit: false, value: null };
  }
}

async function setCachedListings(query, products, redisClient = getRedisClient()) {
  if (!redisClient) return;
  try {
    const key = await buildListingsCacheKey(query, redisClient);
    await redisClient.set(key, JSON.stringify(products), { ex: getListingsCacheTtlSeconds() });
  } catch (error) {
    console.error('Listings cache write failed:', error.message);
  }
}

// Bumping the version retires every cached listing at once; the old
// versioned entries just expire on their TTL, so no KEYS/SCAN needed.
async function invalidateListingsCache(redisClient = getRedisClient()) {
  if (!redisClient) return;
  try {
    await redisClient.incr(LISTINGS_VERSION_KEY);
  } catch (error) {
    console.error('Listings cache invalidation failed:', error.message);
  }
}

function getCacheStats() {
  return { ...cacheStats };
}

function resetCacheStats() {
  cacheStats.hits = 0;
  cacheStats.misses = 0;
}

module.exports = {
  isRedisConfigured,
  getRedisClient,
  getListingsCacheTtlSeconds,
  buildListingsQueryHash,
  getListingsVersion,
  buildListingsCacheKey,
  getCachedListings,
  setCachedListings,
  invalidateListingsCache,
  getCacheStats,
  resetCacheStats,
};
