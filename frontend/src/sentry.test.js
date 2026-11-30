// Sentry init is env-gated: no DSN = no-op, fake DSN = init called with
// it. The DSN below is a clearly-fake placeholder, never a real project's
// DSN; no test sends anything to Sentry.
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@sentry/react', () => ({
  init: vi.fn(),
}));

const FAKE_DSN = 'https://examplePublicKey@o0.ingest.sentry.io/0';

describe('sentry init', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.clearAllMocks();
  });

  it('does nothing when VITE_SENTRY_DSN is unset', async () => {
    const { initSentry, isSentryInitialised } = await import('./sentry');
    expect(initSentry()).toBe(false);
    expect(isSentryInitialised()).toBe(false);
    const Sentry = await import('@sentry/react');
    expect(Sentry.init).not.toHaveBeenCalled();
  });

  it('initialises with the DSN when VITE_SENTRY_DSN is set', async () => {
    vi.stubEnv('VITE_SENTRY_DSN', FAKE_DSN);
    const { initSentry, isSentryInitialised } = await import('./sentry');
    expect(initSentry()).toBe(true);
    expect(isSentryInitialised()).toBe(true);
    const Sentry = await import('@sentry/react');
    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({ dsn: FAKE_DSN, tracesSampleRate: 0 })
    );
  });
});
