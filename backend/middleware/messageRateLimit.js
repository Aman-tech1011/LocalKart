const { rateLimit } = require('express-rate-limit');
const { getRedisClient, isRedisConfigured } = require('../utils/redis');
const createRedisRateLimitStore = require('./redisRateLimitStore');

// Per-user, not per-IP: campus WiFi/NAT shares one public IP across many
// students, so an IP key would let one spammer block a whole hostel.
// protect runs before this middleware, so req.user is always set.
// The window/limit are env-overridable so tests can use a short window
// (MESSAGE_RATE_LIMIT_WINDOW_MS / MESSAGE_RATE_LIMIT_MAX); production
// defaults are 30 messages per minute per user.
const windowMs = Number(process.env.MESSAGE_RATE_LIMIT_WINDOW_MS) || 60 * 1000;
const limit = Number(process.env.MESSAGE_RATE_LIMIT_MAX) || 30;

const options = {
  windowMs,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user._id.toString(),
  message: { message: 'Too many messages, please wait a bit and try again.' },
};

// With Upstash configured every Render instance shares one counter, so
// the 30/min cap holds across instances. Without it the default
// process-local MemoryStore is used — exactly today's behaviour.
if (isRedisConfigured()) {
  options.store = createRedisRateLimitStore({ redis: getRedisClient(), windowMs });
}

const messageRateLimiter = rateLimit(options);

module.exports = messageRateLimiter;
