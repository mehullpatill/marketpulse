import bcrypt from 'bcrypt';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/db.js';
import { parseEnv } from '../../src/config/env.js';
import { Activity } from '../../src/models/Activity.js';
import { Company, deriveIntentTier } from '../../src/models/Company.js';
import { Contact } from '../../src/models/Contact.js';
import { Lead } from '../../src/models/Lead.js';
import { Notification } from '../../src/models/Notification.js';
import { User } from '../../src/models/User.js';

const CRM_ORIGIN = 'http://localhost:5173';
const JWT_SECRET = 'tracking-integration-jwt-secret-1234';

function buildApp(extraOptions = {}) {
  const config = parseEnv({
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/marketpulse_test',
    JWT_SECRET,
    JWT_EXPIRES_IN: '1h',
    CRM_ORIGIN,
    TRUST_PROXY: '0',
  });

  return createApp(config, {
    rateLimitOverrides: {
      trackingIp: { windowMs: 60_000, max: 200 },
      trackingVisitor: { windowMs: 60_000, max: 200 },
    },
    ...extraOptions,
  });
}

describe('TASK-010 Public tracking, identification, U-12, scoring, and notifications integration', () => {
  let replSet;
  let passwordHash;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    await connectDatabase(replSet.getUri());
    await User.init();
    await Company.init();
    await Contact.init();
    await Lead.init();
    await Activity.init();
    await Notification.init();
    passwordHash = await bcrypt.hash('Password123!', 10);
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (replSet) {
      await replSet.stop();
    }
  });

  beforeEach(async () => {
    await User.deleteMany({});
    await Company.deleteMany({});
    await Contact.deleteMany({});
    await Lead.deleteMany({});
    await Activity.deleteMany({});
    await Notification.deleteMany({});
  });

  async function seedCrmUsers() {
    const [admin, smA, marketing] = await User.create([
      {
        name: 'Admin User',
        email: 'admin@example.com',
        passwordHash,
        role: 'Admin',
        status: 'Active',
      },
      {
        name: 'Sales Manager A',
        email: 'sma@example.com',
        passwordHash,
        role: 'Sales Manager',
        status: 'Active',
      },
      {
        name: 'Marketing Manager',
        email: 'mm@example.com',
        passwordHash,
        role: 'Marketing Manager',
        status: 'Active',
      },
    ]);
    const repA1 = await User.create({
      name: 'Rep A1',
      email: 'repa1@example.com',
      passwordHash,
      role: 'Sales Representative',
      status: 'Active',
      managerId: smA._id,
    });
    return { admin, smA, marketing, repA1 };
  }

  it('creates §2.5 Activity indexes, enforces exact-origin CRM_ORIGIN CORS, rate limits, and idempotency', async () => {
    const indexes = await Activity.collection.indexes();
    const indexDefs = indexes.map((i) => ({ key: i.key, unique: Boolean(i.unique) }));
    expect(indexDefs).toContainEqual({ key: { idempotencyKey: 1 }, unique: true });
    expect(indexDefs).toContainEqual({ key: { companyId: 1, occurredAt: -1 }, unique: false });
    expect(indexDefs).toContainEqual({ key: { visitorId: 1, occurredAt: -1 }, unique: false });
    expect(indexDefs).toContainEqual({ key: { eventType: 1, occurredAt: -1 }, unique: false });

    const app = buildApp();

    // Allowed CRM_ORIGIN returns exact-origin CORS header without credentials; disallowed origin omits it
    const allowedRes = await request(app)
      .post('/api/public/tracking/events')
      .set('Origin', CRM_ORIGIN)
      .set('Idempotency-Key', 'cors-key-1')
      .send({ visitorId: 'vis-cors', eventType: 'homepage_visit' });
    expect(allowedRes.status).toBe(201);
    expect(allowedRes.headers['access-control-allow-origin']).toBe(CRM_ORIGIN);
    expect(allowedRes.headers['access-control-allow-origin']).not.toBe('*');
    expect(allowedRes.headers['access-control-allow-credentials']).toBeUndefined();
    expect(allowedRes.body.data).toEqual({
      activityId: expect.any(String),
      eventType: 'homepage_visit',
      recorded: true,
    });

    const disallowedRes = await request(app)
      .post('/api/public/tracking/events')
      .set('Origin', 'https://evil.example.com')
      .set('Idempotency-Key', 'cors-key-2')
      .send({ visitorId: 'vis-cors', eventType: 'homepage_visit' });
    expect(disallowedRes.headers['access-control-allow-origin']).toBeUndefined();

    // Missing Idempotency-Key -> 422
    const missingKey = await request(app)
      .post('/api/public/tracking/events')
      .send({ visitorId: 'vis-cors', eventType: 'homepage_visit' });
    expect(missingKey.status).toBe(422);

    // Exact retry -> 200 with original response; payload mismatch -> 409 IDEMPOTENCY_CONFLICT
    const retryRes = await request(app)
      .post('/api/public/tracking/events')
      .set('Idempotency-Key', 'cors-key-1')
      .send({ eventType: 'homepage_visit', visitorId: 'vis-cors' });
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.data).toEqual(allowedRes.body.data);

    const conflictRes = await request(app)
      .post('/api/public/tracking/events')
      .set('Idempotency-Key', 'cors-key-1')
      .send({ visitorId: 'vis-cors', eventType: 'product_page_visit' });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.error.code).toBe('IDEMPOTENCY_CONFLICT');

    // Concurrent duplicate Idempotency-Key inserts only 1 Activity
    const concurrentResults = await Promise.all(
      Array.from({ length: 4 }, () =>
        request(app)
          .post('/api/public/tracking/events')
          .set('Idempotency-Key', 'concurrent-idem-1')
          .send({ visitorId: 'vis-conc', eventType: 'homepage_visit' })
      )
    );
    expect(concurrentResults.filter((r) => r.status === 201)).toHaveLength(1);
    expect(concurrentResults.filter((r) => r.status === 200)).toHaveLength(3);
    expect(await Activity.countDocuments({ idempotencyKey: 'concurrent-idem-1' })).toBe(1);

    // Rate limiting per visitorId and per IP
    const limitedVisitorApp = buildApp({
      rateLimitOverrides: {
        trackingIp: { windowMs: 60_000, max: 100 },
        trackingVisitor: { windowMs: 60_000, max: 2 },
      },
    });
    await request(limitedVisitorApp)
      .post('/api/public/tracking/events')
      .set('Idempotency-Key', 'rl-v-1')
      .send({ visitorId: 'vis-rl', eventType: 'homepage_visit' });
    await request(limitedVisitorApp)
      .post('/api/public/tracking/events')
      .set('Idempotency-Key', 'rl-v-2')
      .send({ visitorId: 'vis-rl', eventType: 'product_page_visit' });
    const rlVisitorHit = await request(limitedVisitorApp)
      .post('/api/public/tracking/events')
      .set('Idempotency-Key', 'rl-v-3')
      .send({ visitorId: 'vis-rl', eventType: 'pricing_page_visit' });
    expect(rlVisitorHit.status).toBe(429);
    expect(rlVisitorHit.body.error.code).toBe('RATE_LIMITED');

    const limitedIpApp = buildApp({
      rateLimitOverrides: {
        trackingIp: { windowMs: 60_000, max: 2 },
        trackingVisitor: { windowMs: 60_000, max: 100 },
      },
    });
    await request(limitedIpApp)
      .post('/api/public/tracking/events')
      .set('Idempotency-Key', 'rl-ip-1')
      .send({ visitorId: 'v-a', eventType: 'homepage_visit' });
    await request(limitedIpApp)
      .post('/api/public/tracking/events')
      .set('Idempotency-Key', 'rl-ip-2')
      .send({ visitorId: 'v-b', eventType: 'homepage_visit' });
    const rlIpHit = await request(limitedIpApp)
      .post('/api/public/tracking/events')
      .set('Idempotency-Key', 'rl-ip-3')
      .send({ visitorId: 'v-c', eventType: 'homepage_visit' });
    expect(rlIpHit.status).toBe(429);
  });

  it('persists anonymous events, backfills by exact visitorId only (never sessionId), and scores once per company up to 80', async () => {
    const emitted = [];
    const socketService = {
      emitNotificationToUser(userId, payload) {
        emitted.push({ userId, payload });
      },
    };
    const app = buildApp({ socketService });
    const { smA, repA1 } = await seedCrmUsers();

    // Two active companies share domain; oldest by createdAt must be selected
    const olderCo = await Company.create({
      name: 'Older Match Co',
      domain: 'acme-jewels.in',
      ownerId: repA1._id,
      createdAt: new Date('2025-01-01T00:00:00Z'),
    });
    await Company.create({
      name: 'Newer Match Co',
      domain: 'acme-jewels.in',
      ownerId: smA._id,
      createdAt: new Date('2026-01-01T00:00:00Z'),
    });

    // Anonymous activities for vis-A and vis-B sharing the SAME sessionId
    await request(app)
      .post('/api/public/tracking/events')
      .set('Idempotency-Key', 'anon-a-1')
      .send({
        visitorId: 'vis-A',
        sessionId: 'shared-sess',
        eventType: 'homepage_visit',
        page: '/',
      });
    await request(app)
      .post('/api/public/tracking/events')
      .set('Idempotency-Key', 'anon-a-2')
      .send({
        visitorId: 'vis-A',
        sessionId: 'shared-sess',
        eventType: 'product_page_visit',
        page: '/products',
      });
    await request(app)
      .post('/api/public/tracking/events')
      .set('Idempotency-Key', 'anon-a-3')
      .send({
        visitorId: 'vis-A',
        sessionId: 'shared-sess',
        eventType: 'pricing_page_visit',
      });
    await request(app)
      .post('/api/public/tracking/events')
      .set('Idempotency-Key', 'anon-a-4')
      .send({
        visitorId: 'vis-A',
        sessionId: 'shared-sess',
        eventType: 'brochure_download',
      });
    await request(app)
      .post('/api/public/tracking/events')
      .set('Idempotency-Key', 'anon-a-5')
      .send({
        visitorId: 'vis-A',
        sessionId: 'shared-sess',
        eventType: 'repeat_visit',
      });
    await request(app)
      .post('/api/public/tracking/events')
      .set('Idempotency-Key', 'anon-b-1')
      .send({
        visitorId: 'vis-B',
        sessionId: 'shared-sess',
        eventType: 'homepage_visit',
      });

    const anonA = await Activity.findOne({ idempotencyKey: 'anon-a-1' }).lean();
    expect(anonA.companyId).toBeUndefined();
    expect(anonA.scorePoints).toBe(0);
    expect(anonA.scoreApplied).toBe(false);

    // Identify vis-A: matches olderCo, creates Contact, backfills vis-A (not vis-B!), scores 5+10+20+15+30 = 80
    const idRes = await request(app)
      .post('/api/public/tracking/identify')
      .set('Idempotency-Key', 'id-a-1')
      .send({
        visitorId: 'vis-A',
        sessionId: 'shared-sess',
        firstName: 'Kavya',
        email: 'kavya@ACME-JEWELS.IN',
        metadata: { enquiryCategory: 'Wholesale', subject: 'Gold Catalog' },
      });
    expect(idRes.status).toBe(201);
    expect(idRes.body.data).toEqual({
      activityId: expect.any(String),
      identified: true,
      leadRecorded: true,
    });

    const updatedOlder = await Company.findById(olderCo._id).lean();
    expect(updatedOlder.intentScore).toBe(80);
    expect(deriveIntentTier(updatedOlder.intentScore)).toBe('High');
    expect(updatedOlder.intentBreakdown).toEqual({
      homepageVisit: 1,
      productPageVisit: 1,
      pricingPageVisit: 1,
      brochureDownload: 1,
      contactFormSubmission: 1,
      repeatVisit: 1,
    });

    // vis-B sharing shared-sess remained anonymous
    const visBAct = await Activity.findOne({ idempotencyKey: 'anon-b-1' }).lean();
    expect(visBAct.companyId).toBeUndefined();
    expect(visBAct.contactId).toBeNull();

    // Website-form Lead created with createdBy = null and assignedTo = repA1
    const lead = await Lead.findOne({ companyId: olderCo._id }).lean();
    expect(lead.source).toBe('website_form');
    expect(lead.createdBy).toBeNull();
    expect(lead.assignedTo.toString()).toBe(repA1._id.toString());

    // Notifications: high_intent (repA1 + smA) and lead_assigned (repA1)
    const highIntentNotifs = await Notification.find({ type: 'high_intent' }).lean();
    expect(highIntentNotifs.map((n) => n.recipientId.toString()).sort()).toEqual(
      [repA1._id.toString(), smA._id.toString()].sort()
    );
    const assignedNotifs = await Notification.find({ type: 'lead_assigned' }).lean();
    expect(assignedNotifs).toHaveLength(1);
    expect(assignedNotifs[0].recipientId.toString()).toBe(repA1._id.toString());
    expect(emitted).toHaveLength(3);

    // Repeat identify for same visitorId preserves Contact profile fields and does NOT re-score
    const idRes2 = await request(app)
      .post('/api/public/tracking/identify')
      .set('Idempotency-Key', 'id-a-2')
      .send({
        visitorId: 'vis-A',
        firstName: 'Changed Name Should Preserve',
        email: 'kavya@acme-jewels.in',
      });
    expect(idRes2.status).toBe(201);
    const preservedContact = await Contact.findOne({ visitorId: 'vis-A' }).lean();
    expect(preservedContact.firstName).toBe('Kavya');
    expect((await Company.findById(olderCo._id).lean()).intentScore).toBe(80);

    // Concurrent repeat events for same eventType score once only
    const co2 = await Company.create({ name: 'Concurrent Co', ownerId: repA1._id });
    await Contact.create({
      companyId: co2._id,
      firstName: 'Conc',
      visitorId: 'vis-conc-score',
    });
    await Promise.all(
      ['k1', 'k2', 'k3', 'k4', 'k5'].map((k) =>
        request(app)
          .post('/api/public/tracking/events')
          .set('Idempotency-Key', `conc-${k}`)
          .send({ visitorId: 'vis-conc-score', eventType: 'pricing_page_visit' })
      )
    );
    const co2After = await Company.findById(co2._id).lean();
    expect(co2After.intentScore).toBe(20);
    expect(co2After.intentBreakdown.pricingPageVisit).toBe(1);
    expect(
      await Activity.countDocuments({ companyId: co2._id, scoreApplied: true })
    ).toBe(1);
  });

  it('creates an unowned Prospect and ownerless_website_lead notifications, and handles archived companies per B3', async () => {
    const emitted = [];
    const socketService = {
      emitNotificationToUser(userId, payload) {
        emitted.push({ userId, payload });
      },
    };
    const app = buildApp({ socketService });
    const { admin, smA, marketing } = await seedCrmUsers();

    // Unmatched domain -> creates unowned Prospect and notifies Active Admins + Sales Managers (not Marketing)
    const prospectRes = await request(app)
      .post('/api/public/tracking/identify')
      .set('Idempotency-Key', 'prospect-1')
      .send({
        visitorId: 'vis-prospect',
        firstName: 'Dev',
        email: 'dev@brand-new-gems.com',
        companyName: 'Brand New Gems',
      });
    expect(prospectRes.status).toBe(201);

    const prospect = await Company.findOne({ domain: 'brand-new-gems.com' }).lean();
    expect(prospect.name).toBe('Brand New Gems');
    expect(prospect.accountStatus).toBe('Prospect');
    expect(prospect.ownerId).toBeUndefined();
    expect(prospect.industry).toBeNull();
    expect(prospect.employeeCount).toBeUndefined();
    expect(prospect.companySize).toBeUndefined();
    expect(prospect.intentScore).toBe(30);

    const ownerlessLead = await Lead.findOne({ companyId: prospect._id }).lean();
    expect(ownerlessLead.assignedTo).toBeUndefined();
    expect(ownerlessLead.createdBy).toBeNull();

    const ownerlessNotifs = await Notification.find({
      type: 'ownerless_website_lead',
    }).lean();
    expect(ownerlessNotifs.map((n) => n.recipientId.toString()).sort()).toEqual(
      [admin._id.toString(), smA._id.toString()].sort()
    );
    expect(
      ownerlessNotifs.some((n) => n.recipientId.toString() === marketing._id.toString())
    ).toBe(false);
    expect(emitted).toHaveLength(2);

    // Returning visitor at an archived Company -> B3 HTTP 200, unlinked/unscored Activity, no Lead
    const archivedCo = await Company.create({
      name: 'Archived Corp',
      domain: 'archived-corp.com',
      archivedAt: new Date('2026-12-01T00:00:00Z'),
      archivedBy: admin._id,
      purgeEligibleAt: new Date('2026-12-31T00:00:00Z'),
    });
    const archivedContact = await Contact.create({
      companyId: archivedCo._id,
      firstName: 'Old',
      visitorId: 'vis-archived',
    });

    const archivedEventRes = await request(app)
      .post('/api/public/tracking/events')
      .set('Idempotency-Key', 'arch-evt-1')
      .send({ visitorId: 'vis-archived', eventType: 'pricing_page_visit' });
    expect(archivedEventRes.status).toBe(201);
    const archEvt = await Activity.findById(archivedEventRes.body.data.activityId).lean();
    expect(archEvt.scoreApplied).toBe(false);
    expect(archEvt.scorePoints).toBe(0);
    expect((await Company.findById(archivedCo._id).lean()).intentScore).toBe(0);

    const archivedIdentifyRes = await request(app)
      .post('/api/public/tracking/identify')
      .set('Idempotency-Key', 'arch-id-1')
      .send({
        visitorId: 'vis-archived',
        firstName: 'Old',
        email: 'old@archived-corp.com',
      });
    expect(archivedIdentifyRes.status).toBe(200);
    expect(archivedIdentifyRes.body.data).toEqual({
      activityId: expect.any(String),
      identified: false,
      leadRecorded: false,
    });
    const unlinkedAct = await Activity.findById(
      archivedIdentifyRes.body.data.activityId
    ).lean();
    expect(unlinkedAct.companyId).toBeUndefined();
    expect(unlinkedAct.contactId).toBeNull();
    expect(unlinkedAct.scoreApplied).toBe(false);
    expect(await Lead.countDocuments({ companyId: archivedCo._id })).toBe(0);
    expect(archivedContact._id).toBeDefined();
  });

  it('rolls back identification writes and notifications and emits zero socket events on transaction abort', async () => {
    const emitted = [];
    const socketService = {
      emitNotificationToUser(userId, payload) {
        emitted.push({ userId, payload });
      },
    };
    const app = buildApp({ socketService });
    await seedCrmUsers();

    const notifSpy = vi
      .spyOn(Notification, 'insertMany')
      .mockRejectedValueOnce(new Error('forced identification rollback'));

    const res = await request(app)
      .post('/api/public/tracking/identify')
      .set('Idempotency-Key', 'rollback-id-1')
      .send({
        visitorId: 'vis-rollback',
        firstName: 'Rollback',
        email: 'rb@rollback-co.com',
      });
    expect(res.status).toBe(500);
    expect(await Company.countDocuments({ domain: 'rollback-co.com' })).toBe(0);
    expect(await Contact.countDocuments({ visitorId: 'vis-rollback' })).toBe(0);
    expect(await Lead.countDocuments({})).toBe(0);
    expect(await Activity.countDocuments({ visitorId: 'vis-rollback' })).toBe(0);
    expect(await Notification.countDocuments({})).toBe(0);
    expect(emitted).toHaveLength(0);

    notifSpy.mockRestore();
  });

  it('rolls back event Activity and scoring when high-intent notification fails, emits zero socket events, and succeeds on retry', async () => {
    const emitted = [];
    const socketService = {
      emitNotificationToUser(userId, payload) {
        emitted.push({ userId, payload });
      },
    };
    const app = buildApp({ socketService });
    const { smA, repA1 } = await seedCrmUsers();

    const company = await Company.create({
      name: 'Event Rollback Co',
      ownerId: repA1._id,
      intentScore: 50,
      intentBreakdown: {
        homepageVisit: 1,
        productPageVisit: 0,
        pricingPageVisit: 0,
        brochureDownload: 1,
        contactFormSubmission: 1,
        repeatVisit: 0,
      },
    });
    await Contact.create({
      companyId: company._id,
      firstName: 'Evt',
      visitorId: 'vis-evt-rb',
    });

    const notifSpy = vi
      .spyOn(Notification, 'insertMany')
      .mockRejectedValueOnce(new Error('forced event notification failure'));

    const failedRes = await request(app)
      .post('/api/public/tracking/events')
      .set('Idempotency-Key', 'evt-rollback-1')
      .send({
        visitorId: 'vis-evt-rb',
        eventType: 'pricing_page_visit',
      });
    expect(failedRes.status).toBe(500);
    expect(await Activity.countDocuments({ idempotencyKey: 'evt-rollback-1' })).toBe(0);
    const companyAfterFail = await Company.findById(company._id).lean();
    expect(companyAfterFail.intentScore).toBe(50);
    expect(companyAfterFail.intentBreakdown.pricingPageVisit).toBe(0);
    expect(await Notification.countDocuments({})).toBe(0);
    expect(emitted).toHaveLength(0);

    notifSpy.mockRestore();

    // Retry with the exact same Idempotency-Key now succeeds normally
    const retryRes = await request(app)
      .post('/api/public/tracking/events')
      .set('Idempotency-Key', 'evt-rollback-1')
      .send({
        visitorId: 'vis-evt-rb',
        eventType: 'pricing_page_visit',
      });
    expect(retryRes.status).toBe(201);
    const activityAfterRetry = await Activity.findOne({
      idempotencyKey: 'evt-rollback-1',
    }).lean();
    expect(activityAfterRetry).not.toBeNull();
    expect(activityAfterRetry.scorePoints).toBe(20);
    expect(activityAfterRetry.scoreApplied).toBe(true);

    const companyAfterRetry = await Company.findById(company._id).lean();
    expect(companyAfterRetry.intentScore).toBe(70);
    expect(companyAfterRetry.intentBreakdown.pricingPageVisit).toBe(1);

    const notifsAfterRetry = await Notification.find({ type: 'high_intent' }).lean();
    expect(notifsAfterRetry.map((n) => n.recipientId.toString()).sort()).toEqual(
      [repA1._id.toString(), smA._id.toString()].sort()
    );
    expect(emitted).toHaveLength(2);
  });
});
