import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getOrCreateSessionId,
  getOrCreateVisitorId,
  resetTrackingDedupeForTests,
  sanitizeTrackingMetadata,
  submitPublicIdentify,
  trackPublicEvent,
  trackReturningSessionIfNeeded,
} from '../../src/services/trackingClient.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
}

describe('Unified public visitor trackingClient', () => {
  beforeEach(() => {
    resetTrackingDedupeForTests({ resetSessionMemory: true });
    globalThis.localStorage = createMemoryStorage();
    globalThis.sessionStorage = createMemoryStorage();
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ success: true, data: { recorded: true } }),
    });
  });

  it('persists visitorId in localStorage and scopes sessionId to sessionStorage', () => {
    const vis1 = getOrCreateVisitorId();
    const vis2 = getOrCreateVisitorId();
    const sess1 = getOrCreateSessionId();
    const sess2 = getOrCreateSessionId();

    expect(vis1).toBeTruthy();
    expect(vis1).toBe(vis2);
    expect(sess1).toBeTruthy();
    expect(sess1).toBe(sess2);
    expect(vis1).not.toBe(sess1);

    // Simulate new browser session (fresh sessionStorage, preserved localStorage)
    globalThis.sessionStorage = createMemoryStorage();
    const visAfterRestart = getOrCreateVisitorId();
    const newSessionId = getOrCreateSessionId();
    expect(visAfterRestart).toBe(vis1);
    expect(newSessionId).not.toBe(sess1);
  });

  it('records repeat_visit once per returning session and never in the first session', async () => {
    // First session should not emit repeat_visit
    const firstResult = await trackReturningSessionIfNeeded({
      targetEventType: 'homepage_visit',
      page: '/',
    });
    expect(firstResult.skipped).toBe(true);
    expect(globalThis.fetch).not.toHaveBeenCalled();

    // New session with preserved localStorage emits repeat_visit once
    globalThis.sessionStorage = createMemoryStorage();
    const returningFirstCall = await trackReturningSessionIfNeeded({
      targetEventType: 'pricing_page_visit',
      page: '/pricing',
    });
    const returningSecondCall = await trackReturningSessionIfNeeded({
      targetEventType: 'product_page_visit',
      page: '/product',
    });

    expect(returningFirstCall.ok).toBe(true);
    expect(returningSecondCall.skipped).toBe(true);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const [, options] = globalThis.fetch.mock.calls[0];
    const parsedBody = JSON.parse(options.body);
    expect(parsedBody.eventType).toBe('repeat_visit');
    expect(parsedBody.metadata).toEqual({ targetEventType: 'pricing_page_visit' });
  });

  it('strips unapproved metadata keys and sends requests with credentials: omit and Idempotency-Key', async () => {
    expect(
      sanitizeTrackingMetadata('pricing_page_visit', {
        pricingPlan: 'custom-quote',
        billingCycle: 'custom',
        password: 'secret',
        intentScore: '80',
      })
    ).toEqual({
      pricingPlan: 'custom-quote',
      billingCycle: 'custom',
    });

    await trackPublicEvent({
      eventType: 'pricing_page_visit',
      page: '/pricing',
      metadata: { pricingPlan: 'custom-quote', unauthorizedKey: 'drop-me' },
    });

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const [url, options] = globalThis.fetch.mock.calls[0];
    expect(url).toBe('/api/public/tracking/events');
    expect(options.credentials).toBe('omit');
    expect(options.headers['X-Requested-With']).toBeUndefined();
    expect(options.headers['Idempotency-Key']).toBeTruthy();

    const body = JSON.parse(options.body);
    expect(body.eventType).toBe('pricing_page_visit');
    expect(body.metadata).toEqual({ pricingPlan: 'custom-quote' });
  });

  it('deduplicates rapid identical StrictMode remount events and survives network failures', async () => {
    const first = trackPublicEvent({
      eventType: 'homepage_visit',
      page: '/',
      metadata: { landingSection: 'hero' },
    });
    const duplicate = trackPublicEvent({
      eventType: 'homepage_visit',
      page: '/',
      metadata: { landingSection: 'hero' },
    });
    await Promise.all([first, duplicate]);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    resetTrackingDedupeForTests();
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Network offline'));
    const failedResult = await trackPublicEvent({
      eventType: 'product_page_visit',
      page: '/product',
    });
    expect(failedResult).toEqual({ ok: false });
  });

  it('submits identify payload with approved fields, credentials: omit, and explicit Idempotency-Key', async () => {
    const result = await submitPublicIdentify({
      firstName: ' Jane ',
      lastName: ' Doe ',
      email: ' jane@acme.com ',
      phone: '+14155550100',
      jobTitle: 'VP Sales',
      companyName: 'Acme Corp',
      page: '/contact',
      metadata: {
        enquiryCategory: 'pricing_quote',
        subject: 'Team rollout',
        score: '999',
      },
      idempotencyKey: 'fixed-identify-key-1',
    });

    expect(result).toEqual({ ok: true });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const [url, options] = globalThis.fetch.mock.calls[0];
    expect(url).toBe('/api/public/tracking/identify');
    expect(options.credentials).toBe('omit');
    expect(options.headers['Idempotency-Key']).toBe('fixed-identify-key-1');
    const body = JSON.parse(options.body);
    expect(body).toMatchObject({
      firstName: 'Jane',
      lastName: 'Doe',
      email: 'jane@acme.com',
      phone: '+14155550100',
      jobTitle: 'VP Sales',
      companyName: 'Acme Corp',
      page: '/contact',
      metadata: {
        enquiryCategory: 'pricing_quote',
        subject: 'Team rollout',
      },
    });
  });

  it('maintains stable in-memory visitorId and sessionId when localStorage and sessionStorage are unavailable', async () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(globalThis, 'sessionStorage', {
      configurable: true,
      value: undefined,
    });

    const vis1 = getOrCreateVisitorId();
    const vis2 = getOrCreateVisitorId();
    const sess1 = getOrCreateSessionId();
    const sess2 = getOrCreateSessionId();

    expect(vis1).toBeTruthy();
    expect(vis1).toBe(vis2);
    expect(sess1).toBeTruthy();
    expect(sess1).toBe(sess2);

    const res = await trackPublicEvent({
      eventType: 'homepage_visit',
      page: '/',
    });
    expect(res).toEqual({ ok: true });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(globalThis.fetch.mock.calls[0][1].body);
    expect(body.visitorId).toBe(vis1);
    expect(body.sessionId).toBe(sess1);
  });

  it('handles storage method exceptions without breaking tracking or ID stability', async () => {
    const throwingStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    globalThis.localStorage = throwingStorage;
    globalThis.sessionStorage = throwingStorage;

    const vis1 = getOrCreateVisitorId();
    const vis2 = getOrCreateVisitorId();
    const sess1 = getOrCreateSessionId();
    const sess2 = getOrCreateSessionId();

    expect(vis1).toBe(vis2);
    expect(sess1).toBe(sess2);

    const res = await trackPublicEvent({
      eventType: 'product_page_visit',
      page: '/product',
    });
    expect(res).toEqual({ ok: true });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('retries failed repeat_visit requests in the same session and marks recorded only after backend acceptance', async () => {
    // Seed prior visit in localStorage, fresh sessionStorage for returning session
    globalThis.localStorage.setItem('mp_visitor_id', 'vis_existing');
    globalThis.localStorage.setItem('mp_has_prior_visit', '1');

    globalThis.fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error('Temporary network error'))
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ success: true, data: { recorded: true } }),
      });

    const firstAttempt = await trackReturningSessionIfNeeded({
      targetEventType: 'homepage_visit',
      page: '/',
    });
    expect(firstAttempt).toEqual({ ok: false });
    expect(globalThis.sessionStorage.getItem('mp_repeat_recorded')).toBeNull();

    const retryAttempt = await trackReturningSessionIfNeeded({
      targetEventType: 'product_page_visit',
      page: '/product',
    });
    expect(retryAttempt).toEqual({ ok: true });
    expect(globalThis.sessionStorage.getItem('mp_repeat_recorded')).toBe('1');
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    // Exact retry uses the same Idempotency-Key
    expect(globalThis.fetch.mock.calls[0][1].headers['Idempotency-Key']).toBe(
      globalThis.fetch.mock.calls[1][1].headers['Idempotency-Key']
    );

    const afterSuccess = await trackReturningSessionIfNeeded({
      targetEventType: 'pricing_page_visit',
      page: '/pricing',
    });
    expect(afterSuccess.skipped).toBe(true);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });

  it('coalesces concurrent repeat_visit calls so StrictMode remounts send only one request', async () => {
    globalThis.localStorage.setItem('mp_visitor_id', 'vis_existing');
    globalThis.localStorage.setItem('mp_has_prior_visit', '1');

    const [r1, r2] = await Promise.all([
      trackReturningSessionIfNeeded({ targetEventType: 'homepage_visit', page: '/' }),
      trackReturningSessionIfNeeded({ targetEventType: 'homepage_visit', page: '/' }),
    ]);

    expect(r1).toEqual({ ok: true });
    expect(r2).toEqual({ ok: true });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });
});
