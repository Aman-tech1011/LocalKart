// Sentry init + capture are env-gated: no DSN = no-op, fake DSN = init
// called with it. The fake SDK is injected via initSentry's test seam
// (the real @sentry/node is only required when no SDK is passed), and
// the DSN below is a clearly-fake placeholder, never a real project's
// DSN; no test sends anything to Sentry.
import { afterEach, describe, expect, it, vi } from 'vitest';

const FAKE_DSN = 'https://examplePublicKey@o0.ingest.sentry.io/0';

function fakeSdk() {
  return { init: vi.fn(), captureException: vi.fn() };
}

describe('sentry init', () => {
  afterEach(() => {
    delete process.env.SENTRY_DSN;
    delete process.env.SENTRY_TRACES_SAMPLE_RATE;
    vi.resetModules();
  });

  it('does nothing when SENTRY_DSN is unset', async () => {
    vi.resetModules();
    const sdk = fakeSdk();
    const { initSentry, isSentryInitialised } = await import('../utils/sentry');
    expect(initSentry(sdk)).toBe(false);
    expect(isSentryInitialised()).toBe(false);
    expect(sdk.init).not.toHaveBeenCalled();
  });

  it('initialises with the DSN when SENTRY_DSN is set', async () => {
    process.env.SENTRY_DSN = FAKE_DSN;
    vi.resetModules();
    const sdk = fakeSdk();
    const { initSentry, isSentryInitialised } = await import('../utils/sentry');
    expect(initSentry(sdk)).toBe(true);
    expect(isSentryInitialised()).toBe(true);
    expect(sdk.init).toHaveBeenCalledWith(
      expect.objectContaining({ dsn: FAKE_DSN, tracesSampleRate: 0 })
    );
  });

  it('captureError drops the error when not initialised and forwards it when initialised', async () => {
    vi.resetModules();
    const sdk = fakeSdk();
    const before = await import('../utils/sentry');
    before.captureError(new Error('boom'));
    expect(sdk.captureException).not.toHaveBeenCalled();

    process.env.SENTRY_DSN = FAKE_DSN;
    vi.resetModules();
    const sdkAfter = fakeSdk();
    const after = await import('../utils/sentry');
    after.initSentry(sdkAfter);
    const err = new Error('boom');
    after.captureError(err);
    expect(sdkAfter.captureException).toHaveBeenCalledWith(err);
  });
});

describe('errorHandler forwards server errors to Sentry only', () => {
  // errorHandler loads ../utils/sentry via CJS require while the tests
  // above load it via ESM import, and vitest hands those two paths
  // different module instances — so this block uses Node's require for
  // both files, which share one require cache and therefore one
  // initialised flag.
  it('forwards 500s and ignores 400s', async () => {
    process.env.SENTRY_DSN = FAKE_DSN;
    const { createRequire } = await import('node:module');
    const require = createRequire(import.meta.url);
    const sdk = fakeSdk();
    const sentry = require('../utils/sentry');
    sentry.initSentry(sdk);
    const errorHandler = require('../middleware/errorHandler');
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };

    errorHandler(new Error('db exploded'), {}, res, vi.fn());
    expect(res.status).toHaveBeenCalledWith(500);
    expect(sdk.captureException).toHaveBeenCalledTimes(1);

    const err400 = new Error('bad input');
    err400.status = 400;
    errorHandler(err400, {}, res, vi.fn());
    expect(res.status).toHaveBeenCalledWith(400);
    expect(sdk.captureException).toHaveBeenCalledTimes(1);
    delete process.env.SENTRY_DSN;
  });
});
