// Sentry error reporting (optional) — env-gated. When VITE_SENTRY_DSN is
// unset, initSentry() is a no-op and the app behaves exactly as today.
// The DSN is read from import.meta.env only — never logged, never
// hardcoded. No error boundary was added: Sentry's global handlers
// capture unhandled errors and rejected promises.
import * as Sentry from '@sentry/react';

let initialised = false;

export function initSentry() {
  if (initialised) return true;
  if (!import.meta.env.VITE_SENTRY_DSN) return false;
  Sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    environment: import.meta.env.MODE,
    // Performance tracing off.
    tracesSampleRate: 0,
    sendDefaultPii: false,
  });
  initialised = true;
  return true;
}

export function isSentryInitialised() {
  return initialised;
}
