// express-rate-limit store backed by Upstash Redis (fixed window).
// The store receives the key the middleware's keyGenerator produced
// (the logged-in user's id) and prefixes it, so rate-limit keys never
// collide with the listings cache.
// Fail-open by design: any Redis error returns "not limited" instead
// of failing the request — a down cache must never block chat.
function createRedisRateLimitStore({ redis, windowMs }) {
  const prefix = 'localkart:ratelimit:messages:';
  const windowSeconds = Math.max(1, Math.ceil(windowMs / 1000));

  const safeResetTime = () => new Date(Date.now() + windowMs);

  return {
    async increment(key) {
      const redisKey = prefix + key;
      try {
        // INCR is atomic, so only the first hit in a window sets the
        // expiry; every instance sees the same counter.
        const totalHits = await redis.incr(redisKey);
        if (totalHits === 1) await redis.expire(redisKey, windowSeconds);
        const ttl = await redis.ttl(redisKey);
        const resetTime = ttl > 0
          ? new Date(Date.now() + ttl * 1000)
          : safeResetTime();
        return { totalHits, resetTime };
      } catch (error) {
        console.error('Redis rate-limit increment failed:', error.message);
        return { totalHits: 0, resetTime: safeResetTime() };
      }
    },

    async decrement(key) {
      try {
        await redis.decr(prefix + key);
      } catch (error) {
        console.error('Redis rate-limit decrement failed:', error.message);
      }
    },

    async resetKey(key) {
      try {
        await redis.del(prefix + key);
      } catch (error) {
        console.error('Redis rate-limit reset failed:', error.message);
      }
    },
  };
}

module.exports = createRedisRateLimitStore;
