// Sentry error reporting (optional) — env-gated. When SENTRY_DSN is unset,
// initSentry() is a no-op and captureError() drops the error, so the app
// behaves exactly as today. The DSN is read from process.env only — never
// logged, never hardcoded. The SDK is required lazily so importing this
// module never initialises Sentry by itself.
let Sentry = null;
let initialised = false;

function initSentry(sdk) {
  if (initialised) return true;
  if (!process.env.SENTRY_DSN) return false;
  // `sdk` is a test seam: production callers pass nothing and the real
  // @sentry/node is required here.
  Sentry = sdk || require('@sentry/node');
  const rate = Number(process.env.SENTRY_TRACES_SAMPLE_RATE);
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV || 'development',
    // Performance tracing off unless explicitly enabled.
    tracesSampleRate: Number.isFinite(rate) ? Math.min(Math.max(rate, 0), 1) : 0,
    sendDefaultPii: false,
  });
  initialised = true;
  return true;
}

function captureError(err) {
  if (initialised && Sentry) Sentry.captureException(err);
}

function isSentryInitialised() {
  return initialised;
}

module.exports = { initSentry, captureError, isSentryInitialised };
