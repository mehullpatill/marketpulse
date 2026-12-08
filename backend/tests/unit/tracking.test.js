import { describe, expect, it } from 'vitest';
import { Activity, ACTIVITY_EVENT_TYPES } from '../../src/models/Activity.js';
import { EVENT_SCORE_CONFIG } from '../../src/services/scoringService.js';
import { computeTrackingRequestHash } from '../../src/services/trackingService.js';
import {
  trackingEventsBodySchema,
  trackingIdentifyBodySchema,
} from '../../src/validators/trackingValidators.js';

describe('TASK-010 Tracking validators, Activity model, and scoring config unit tests', () => {
  it('defines exact scoring table totaling raw max 80 and all 6 activity event types', () => {
    expect(ACTIVITY_EVENT_TYPES).toEqual([
      'homepage_visit',
      'product_page_visit',
      'pricing_page_visit',
      'brochure_download',
      'contact_form_submission',
      'repeat_visit',
    ]);
    const total = Object.values(EVENT_SCORE_CONFIG).reduce((acc, item) => acc + item.points, 0);
    expect(total).toBe(80);
  });

  it('rejects contact_form_submission on /events, unknown keys, sensitive metadata, and invalid page/occurredAt', () => {
    expect(
      trackingEventsBodySchema.safeParse({
        visitorId: 'vis-1',
        eventType: 'contact_form_submission',
      }).success
    ).toBe(false);

    expect(
      trackingEventsBodySchema.safeParse({
        visitorId: 'vis-1',
        eventType: 'homepage_visit',
        extraField: 'nope',
      }).success
    ).toBe(false);

    expect(
      trackingEventsBodySchema.safeParse({
        visitorId: 'vis-1',
        eventType: 'pricing_page_visit',
        metadata: { password: '123' },
      }).success
    ).toBe(false);

    expect(
      trackingEventsBodySchema.safeParse({
        visitorId: 'vis-1',
        eventType: 'pricing_page_visit',
        metadata: { landingSection: 'hero' },
      }).success
    ).toBe(false);

    expect(
      trackingEventsBodySchema.safeParse({
        visitorId: 'vis-1',
        eventType: 'pricing_page_visit',
        metadata: { pricingPlan: ['Pro'] },
      }).success
    ).toBe(false);

    expect(
      trackingEventsBodySchema.safeParse({
        visitorId: 'vis-1',
        eventType: 'homepage_visit',
        page: 'javascript:alert(1)',
      }).success
    ).toBe(false);

    expect(
      trackingEventsBodySchema.safeParse({
        visitorId: 'vis-1',
        eventType: 'homepage_visit',
        occurredAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      }).success
    ).toBe(false);

    expect(
      trackingIdentifyBodySchema.safeParse({
        visitorId: 'vis-1',
        firstName: 'Asha',
        email: 'asha@localhost',
      }).success
    ).toBe(false);

    expect(
      trackingIdentifyBodySchema.safeParse({
        visitorId: 'vis-1',
        firstName: 'Asha',
        email: 'asha@acme.com',
        metadata: { token: 'secret' },
      }).success
    ).toBe(false);
  });

  it('accepts bounded ISO-8601 date-times and rejects non-ISO occurredAt strings on both schemas', () => {
    const validUtc = new Date().toISOString();
    const validOffset = new Date(Date.now() - 60_000).toISOString().replace('Z', '+00:00');

    const okEvent = trackingEventsBodySchema.safeParse({
      visitorId: 'vis-1',
      eventType: 'homepage_visit',
      occurredAt: validUtc,
    });
    expect(okEvent.success).toBe(true);
    expect(okEvent.data.occurredAt).toBeInstanceOf(Date);

    const okIdentify = trackingIdentifyBodySchema.safeParse({
      visitorId: 'vis-1',
      firstName: 'Asha',
      email: 'asha@acme.com',
      occurredAt: validOffset,
    });
    expect(okIdentify.success).toBe(true);
    expect(okIdentify.data.occurredAt).toBeInstanceOf(Date);

    const invalidDates = [
      '12/08/2026',
      'December 8, 2026',
      '2026-12-08',
      '2026-12-08T10:00:00',
      'Thu, 08 Dec 2026 10:00:00 GMT',
      'not-a-date',
    ];
    for (const badDate of invalidDates) {
      expect(
        trackingEventsBodySchema.safeParse({
          visitorId: 'vis-1',
          eventType: 'homepage_visit',
          occurredAt: badDate,
        }).success
      ).toBe(false);
      expect(
        trackingIdentifyBodySchema.safeParse({
          visitorId: 'vis-1',
          firstName: 'Asha',
          email: 'asha@acme.com',
          occurredAt: badDate,
        }).success
      ).toBe(false);
    }
  });

  it('validates Activity model defaults and computes canonical request hash deterministically', () => {
    const act = new Activity({
      visitorId: 'vis-1',
      eventType: 'homepage_visit',
      idempotencyKey: 'idem-1',
      requestHash: 'abc',
    });
    expect(act.validateSync()).toBeUndefined();
    expect(act.companyId).toBeUndefined();
    expect(act.scorePoints).toBe(0);
    expect(act.scoreApplied).toBe(false);

    const h1 = computeTrackingRequestHash('events', {
      visitorId: 'v1',
      eventType: 'homepage_visit',
      metadata: { referrer: 'https://google.com', landingSection: 'top' },
    });
    const h2 = computeTrackingRequestHash('events', {
      eventType: 'homepage_visit',
      metadata: { landingSection: 'top', referrer: 'https://google.com' },
      visitorId: 'v1',
    });
    expect(h1).toBe(h2);
  });
});
