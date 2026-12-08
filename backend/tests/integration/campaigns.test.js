import bcrypt from 'bcrypt';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/db.js';
import { parseEnv } from '../../src/config/env.js';
import { Activity } from '../../src/models/Activity.js';
import { Campaign } from '../../src/models/Campaign.js';
import { CampaignAccount } from '../../src/models/CampaignAccount.js';
import { Company } from '../../src/models/Company.js';
import { Contact } from '../../src/models/Contact.js';
import { Lead } from '../../src/models/Lead.js';
import { Notification } from '../../src/models/Notification.js';
import { User } from '../../src/models/User.js';
import { evaluateAndClaimCampaignTarget } from '../../src/services/campaignService.js';
import { AUTH_COOKIE_NAME } from '../../src/utils/authCookie.js';

const CRM_ORIGIN = 'http://localhost:5173';
const DEMO_ORIGIN = 'http://localhost:5500';
const JWT_SECRET = 'campaigns-integration-jwt-secret-1234';

function buildApp(extraOptions = {}) {
  const config = parseEnv({
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/marketpulse_test',
    JWT_SECRET,
    JWT_EXPIRES_IN: '1h',
    CRM_ORIGIN,
    DEMO_ORIGIN,
    APP_TIMEZONE: 'Asia/Kolkata',
    TRUST_PROXY: '0',
  });

  return createApp(config, {
    rateLimitOverrides: {
      login: { windowMs: 60_000, max: 300 },
      register: { windowMs: 60_000, max: 300 },
      trackingIp: { windowMs: 60_000, max: 300 },
      trackingVisitor: { windowMs: 60_000, max: 300 },
    },
    ...extraOptions,
  });
}

function csrfHeaders() {
  return {
    Origin: CRM_ORIGIN,
    'X-Requested-With': 'XMLHttpRequest',
  };
}

async function loginCookie(app, email, password = 'Password123!') {
  const res = await request(app)
    .post('/api/auth/login')
    .set(csrfHeaders())
    .send({ email, password });
  expect(res.status).toBe(200);
  const raw = res.headers['set-cookie'].find((c) => c.startsWith(`${AUTH_COOKIE_NAME}=`));
  return raw.split(';')[0];
}

describe('TASK-011 Campaigns, Dynamic Audience, Attribution & Reporting integration', () => {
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
    await Campaign.init();
    await CampaignAccount.init();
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
    await Campaign.deleteMany({});
    await CampaignAccount.deleteMany({});
    await Notification.deleteMany({});
  });

  async function seedUsers() {
    const [admin, mm1, mm2, smA] = await User.create([
      {
        name: 'Admin User',
        email: 'admin@example.com',
        passwordHash,
        role: 'Admin',
        status: 'Active',
      },
      {
        name: 'Marketing Manager 1',
        email: 'mm1@example.com',
        passwordHash,
        role: 'Marketing Manager',
        status: 'Active',
      },
      {
        name: 'Marketing Manager 2',
        email: 'mm2@example.com',
        passwordHash,
        role: 'Marketing Manager',
        status: 'Active',
      },
      {
        name: 'Sales Manager A',
        email: 'sma@example.com',
        passwordHash,
        role: 'Sales Manager',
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
    return { admin, mm1, mm2, smA, repA1 };
  }

  it('creates documented §2.6/§2.7 indexes and enforces strict role projections and Draft-only deletion', async () => {
    const campIndexes = await Campaign.collection.indexes();
    const campKeys = campIndexes.map((i) => i.key);
    expect(campKeys).toContainEqual({ status: 1, startAt: 1, endAt: 1 });
    expect(campKeys).toContainEqual({ createdBy: 1, status: 1 });
    expect(campKeys).toContainEqual({ status: 1, targetMetric: 1 });
    expect(campKeys).toContainEqual({ targetReachedAt: 1 });

    const caIndexes = await CampaignAccount.collection.indexes();
    const caDefs = caIndexes.map((i) => ({
      key: i.key,
      unique: Boolean(i.unique),
      partialFilterExpression: i.partialFilterExpression || null,
    }));
    expect(caDefs).toContainEqual({
      key: { campaignId: 1, companyId: 1 },
      unique: true,
      partialFilterExpression: { leftAt: null },
    });
    expect(caDefs).toContainEqual({
      key: { campaignId: 1, joinedAt: -1 },
      unique: false,
      partialFilterExpression: null,
    });
    expect(caDefs).toContainEqual({
      key: { companyId: 1, joinedAt: -1 },
      unique: false,
      partialFilterExpression: null,
    });

    const app = buildApp();
    const { admin, mm1, smA, repA1 } = await seedUsers();
    const adminCookie = await loginCookie(app, admin.email);
    const mmCookie = await loginCookie(app, mm1.email);
    const smCookie = await loginCookie(app, smA.email);
    const repCookie = await loginCookie(app, repA1.email);

    // Date validation: endAt < startAt in APP_TIMEZONE -> 422
    const badDateRes = await request(app)
      .post('/api/campaigns')
      .set('Cookie', mmCookie)
      .set(csrfHeaders())
      .send({
        name: 'Bad Dates',
        startAt: '2026-12-10',
        endAt: '2026-12-09',
        targetMetric: 'enquiries',
        targetValue: 5,
      });
    expect(badDateRes.status).toBe(422);

    // Create Draft campaign as Marketing Manager
    const draftRes = await request(app)
      .post('/api/campaigns')
      .set('Cookie', mmCookie)
      .set(csrfHeaders())
      .send({
        name: 'Festive Gold Drive',
        description: 'Jewellery outreach',
        status: 'Draft',
        startAt: '2026-12-01',
        endAt: '2026-12-31',
        audienceCriteria: { industry: 'Jewellery', minIntentScore: 20 },
        targetMetric: 'enquiries',
        targetValue: 5,
      });
    expect(draftRes.status).toBe(201);
    const campId = draftRes.body.data.campaign.id;

    // Sales roles see minimal metadata only; 403 on restricted filters, writes, members, report
    for (const salesCookie of [smCookie, repCookie]) {
      const listRes = await request(app).get('/api/campaigns').set('Cookie', salesCookie);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.items[0]).toEqual({
        id: campId,
        name: 'Festive Gold Drive',
        startAt: expect.any(String),
        endAt: expect.any(String),
        status: 'Draft',
      });
      expect(listRes.body.data.items[0].audienceCriteria).toBeUndefined();
      expect(listRes.body.data.items[0].targetValue).toBeUndefined();

      const detailRes = await request(app)
        .get(`/api/campaigns/${campId}`)
        .set('Cookie', salesCookie);
      expect(detailRes.status).toBe(200);
      expect(Object.keys(detailRes.body.data.campaign).sort()).toEqual([
        'endAt',
        'id',
        'name',
        'startAt',
        'status',
      ]);

      expect(
        (
          await request(app)
            .get('/api/campaigns?targetMetric=enquiries')
            .set('Cookie', salesCookie)
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .post('/api/campaigns')
            .set('Cookie', salesCookie)
            .set(csrfHeaders())
            .send({
              name: 'Denied',
              startAt: '2026-12-01',
              endAt: '2026-12-31',
              targetMetric: 'enquiries',
              targetValue: 5,
            })
        ).status
      ).toBe(403);
      expect(
        (await request(app).get(`/api/campaigns/${campId}/members`).set('Cookie', salesCookie))
          .status
      ).toBe(403);
      expect(
        (await request(app).get(`/api/campaigns/${campId}/report`).set('Cookie', salesCookie))
          .status
      ).toBe(403);
    }

    // Activate campaign -> Active campaign cannot be deleted (409)
    await request(app)
      .patch(`/api/campaigns/${campId}`)
      .set('Cookie', mmCookie)
      .set(csrfHeaders())
      .send({ status: 'Active' });
    expect(
      (
        await request(app)
          .delete(`/api/campaigns/${campId}`)
          .set('Cookie', adminCookie)
          .set(csrfHeaders())
      ).status
    ).toBe(409);

    // Revert to Draft -> attach an attributed Lead -> deletion blocked (409)
    await request(app)
      .patch(`/api/campaigns/${campId}`)
      .set('Cookie', mmCookie)
      .set(csrfHeaders())
      .send({ status: 'Draft' });
    const co = await Company.create({ name: 'Attr Co' });
    const attrLead = await Lead.create({
      title: 'Attr',
      companyId: co._id,
      campaignId: campId,
      source: 'website_form',
      createdBy: null,
    });
    expect(
      (
        await request(app)
          .delete(`/api/campaigns/${campId}`)
          .set('Cookie', mmCookie)
          .set(csrfHeaders())
      ).status
    ).toBe(409);

    // Delete Lead and add CampaignAccount row -> CampaignAccount rows alone do NOT block Draft deletion
    await Lead.deleteOne({ _id: attrLead._id });
    await CampaignAccount.create({
      campaignId: campId,
      companyId: co._id,
      companyNameSnapshot: co.name,
      leftAt: new Date(),
    });

    const delOk = await request(app)
      .delete(`/api/campaigns/${campId}`)
      .set('Cookie', mmCookie)
      .set(csrfHeaders());
    expect(delOk.status).toBe(200);
    expect(await Campaign.findById(campId)).toBeNull();
    expect(await CampaignAccount.countDocuments({ campaignId: campId })).toBe(0);
  });

  it('dynamically maintains CampaignAccounts across campaign activation, company CRUD, leave/re-enter, archive/restore, rename, and intent score crossing', async () => {
    const app = buildApp();
    const { admin, mm1 } = await seedUsers();
    const adminCookie = await loginCookie(app, admin.email);
    const mmCookie = await loginCookie(app, mm1.email);

    // Create matching company and non-matching company
    const matchingCo = await Company.create({
      name: 'Raj Jewels',
      industry: 'Jewellery',
      location: 'Mumbai',
      employeeCount: 100,
      companySize: 'Medium',
      intentScore: 20,
    });
    const lowIntentCo = await Company.create({
      name: 'Rising Gems',
      industry: 'Jewellery',
      location: 'Mumbai',
      employeeCount: 100,
      companySize: 'Medium',
      intentScore: 10,
      domain: 'rising-gems.in',
    });

    // Create Active campaign with minIntentScore: 20
    const createCamp = await request(app)
      .post('/api/campaigns')
      .set('Cookie', mmCookie)
      .set(csrfHeaders())
      .send({
        name: 'Mumbai Jewellery 20+',
        status: 'Active',
        startAt: '2026-12-01',
        endAt: '2026-12-31',
        audienceCriteria: {
          industry: 'Jewellery',
          location: 'Mumbai',
          minIntentScore: 20,
        },
        targetMetric: 'enquiries',
        targetValue: 5,
      });
    expect(createCamp.status).toBe(201);
    const campId = createCamp.body.data.campaign.id;

    let members = await request(app)
      .get(`/api/campaigns/${campId}/members?activeOnly=true`)
      .set('Cookie', mmCookie);
    expect(members.body.data.items.map((m) => m.companyId)).toEqual([
      matchingCo._id.toString(),
    ]);

    // Rename matchingCo -> active CampaignAccount.companyNameSnapshot refreshes in same transaction
    await request(app)
      .patch(`/api/companies/${matchingCo._id}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({ name: 'Raj Jewels Ltd' });

    members = await request(app)
      .get(`/api/campaigns/${campId}/members?activeOnly=true`)
      .set('Cookie', mmCookie);
    expect(members.body.data.items[0].companyNameSnapshot).toBe('Raj Jewels Ltd');

    // Change matchingCo location away from Mumbai -> leaves audience (leftAt set)
    await request(app)
      .patch(`/api/companies/${matchingCo._id}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({ location: 'Delhi' });

    expect(
      (
        await request(app)
          .get(`/api/campaigns/${campId}/members?activeOnly=true`)
          .set('Cookie', mmCookie)
      ).body.data.items
    ).toHaveLength(0);

    // Change matchingCo location back to Mumbai -> re-enters with NEW membership row (2 historical rows total)
    await request(app)
      .patch(`/api/companies/${matchingCo._id}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({ location: 'Mumbai' });

    const allHistory = await request(app)
      .get(`/api/campaigns/${campId}/members`)
      .set('Cookie', mmCookie);
    expect(allHistory.body.data.items).toHaveLength(2);
    expect(allHistory.body.data.items.filter((m) => m.isActiveMember)).toHaveLength(1);
    expect(allHistory.body.data.items.filter((m) => !m.isActiveMember)).toHaveLength(1);

    // Archive and restore matchingCo -> closes active row, then creates 3rd membership row on restore
    await request(app)
      .delete(`/api/companies/${matchingCo._id}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders());
    expect(
      (
        await request(app)
          .get(`/api/campaigns/${campId}/members?activeOnly=true`)
          .set('Cookie', mmCookie)
      ).body.data.items
    ).toHaveLength(0);

    await request(app)
      .post(`/api/companies/${matchingCo._id}/restore`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders());
    const afterRestoreHistory = await request(app)
      .get(`/api/campaigns/${campId}/members`)
      .set('Cookie', mmCookie);
    expect(afterRestoreHistory.body.data.items).toHaveLength(3);
    expect(afterRestoreHistory.body.data.items.filter((m) => m.isActiveMember)).toHaveLength(1);

    // Intent-score change via tracking crosses minIntentScore (10 + 20 = 30 >= 20) -> lowIntentCo enters audience!
    await Contact.create({
      companyId: lowIntentCo._id,
      firstName: 'Tracker',
      visitorId: 'vis-score-entry',
    });
    await request(app)
      .post('/api/public/tracking/events')
      .set('Idempotency-Key', 'score-entry-1')
      .send({ visitorId: 'vis-score-entry', eventType: 'pricing_page_visit' });

    const activeAfterScore = await request(app)
      .get(`/api/campaigns/${campId}/members?activeOnly=true`)
      .set('Cookie', mmCookie);
    expect(activeAfterScore.body.data.items.map((m) => m.companyId).sort()).toEqual(
      [matchingCo._id.toString(), lowIntentCo._id.toString()].sort()
    );
  });

  it('attributes website-form Leads via B4 tie-break, deduplicates open Leads, reports purge-safe counts, and claims target once under concurrency', async () => {
    const emitted = [];
    const socketService = {
      emitNotificationToUser(userId, payload) {
        emitted.push({ userId, payload });
      },
    };
    const app = buildApp({ socketService });
    const { admin, mm1, mm2, smA, repA1 } = await seedUsers();
    const adminCookie = await loginCookie(app, admin.email);
    const mmCookie = await loginCookie(app, mm1.email);
    const repCookie = await loginCookie(app, repA1.email);

    const company = await Company.create({
      name: 'B4 Attribution Co',
      domain: 'b4-co.in',
      industry: 'Technology',
      ownerId: repA1._id,
    });

    // Two Active campaigns both match company and span today in APP_TIMEZONE:
    // Campaign 1 has earlier startAt -> MUST win B4 tie-break!
    const todayKey = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
    }).format(new Date());

    const campLaterStart = await request(app)
      .post('/api/campaigns')
      .set('Cookie', mmCookie)
      .set(csrfHeaders())
      .send({
        name: 'Later Start Campaign',
        status: 'Active',
        startAt: todayKey,
        endAt: todayKey,
        audienceCriteria: { industry: 'Technology' },
        targetMetric: 'enquiries',
        targetValue: 5,
      });
    expect(campLaterStart.status).toBe(201);

    const campEarlierStart = await request(app)
      .post('/api/campaigns')
      .set('Cookie', mmCookie)
      .set(csrfHeaders())
      .send({
        name: 'Earlier Start Campaign',
        status: 'Active',
        startAt: '2026-01-01',
        endAt: '2027-12-31',
        audienceCriteria: { industry: 'Technology' },
        targetMetric: 'enquiries',
        targetValue: 2,
      });
    expect(campEarlierStart.status).toBe(201);
    const winnerId = campEarlierStart.body.data.campaign.id;

    // 1st website_form identify -> attributes Lead to winnerId, createdBy = null, leadRecorded = true
    const id1 = await request(app)
      .post('/api/public/tracking/identify')
      .set('Idempotency-Key', 'b4-id-1')
      .send({
        visitorId: 'vis-b4-1',
        firstName: 'Dev',
        email: 'dev@b4-co.in',
      });
    expect(id1.status).toBe(201);
    expect(id1.body.data.leadRecorded).toBe(true);

    const lead1 = await Lead.findOne({ companyId: company._id }).lean();
    expect(lead1.campaignId.toString()).toBe(winnerId);
    expect(lead1.createdBy).toBeNull();
    expect(lead1.source).toBe('website_form');

    // 2nd website_form identify while lead1 is open -> creates Activity, skips duplicate Lead -> leadRecorded: false
    const id2 = await request(app)
      .post('/api/public/tracking/identify')
      .set('Idempotency-Key', 'b4-id-2')
      .send({
        visitorId: 'vis-b4-2',
        firstName: 'SecondVisitor',
        email: 'second@b4-co.in',
      });
    expect(id2.status).toBe(201);
    expect(id2.body.data.leadRecorded).toBe(false);
    expect(await Lead.countDocuments({ companyId: company._id })).toBe(1);

    // Convert lead1 -> now no open Lead exists -> 3rd identify creates 2nd Lead & hits targetValue (2 enquiries)!
    await request(app)
      .put(`/api/leads/${lead1._id}`)
      .set('Cookie', repCookie)
      .set(csrfHeaders())
      .send({ status: 'Converted' });

    const id3 = await request(app)
      .post('/api/public/tracking/identify')
      .set('Idempotency-Key', 'b4-id-3')
      .send({
        visitorId: 'vis-b4-3',
        firstName: 'ThirdVisitor',
        email: 'third@b4-co.in',
      });
    expect(id3.status).toBe(201);
    expect(id3.body.data.leadRecorded).toBe(true);
    expect(await Lead.countDocuments({ companyId: company._id })).toBe(2);

    // Campaign targetReachedAt set and campaign_target_reached sent once to creator (mm1) + Active Marketing Managers (mm1, mm2)
    const targetNotifs = await Notification.find({
      entityId: winnerId,
      type: 'campaign_target_reached',
    }).lean();
    expect(targetNotifs.map((n) => n.recipientId.toString()).sort()).toEqual(
      [mm1._id.toString(), mm2._id.toString()].sort()
    );

    // Report check including purge counters & archive preservation
    await Campaign.updateOne(
      { _id: winnerId },
      { $set: { purgedEnquiryCount: 3, purgedConversionCount: 1 } }
    );
    await request(app)
      .delete(`/api/companies/${company._id}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders());

    const reportRes = await request(app)
      .get(`/api/campaigns/${winnerId}/report`)
      .set('Cookie', mmCookie);
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.data).toMatchObject({
      campaignId: winnerId,
      targetReached: true,
      activeMemberCount: 0,
      historicalMembershipCount: 1,
      enquiriesCount: 5, // 2 retained + 3 purged
      conversionsCount: 2, // 1 Converted + 1 purged
      conversionRate: 40, // 2 / 5 * 100
      attributedLeadsByStatus: {
        New: 1,
        Contacted: 0,
        Qualified: 0,
        Proposal: 0,
        Negotiation: 0,
        Converted: 1,
        Lost: 0,
      },
    });

    // Concurrent target claim race produces at most ONE target notification batch
    const raceCamp = await Campaign.create({
      name: 'Concurrent Target Race',
      status: 'Active',
      createdBy: admin._id,
      startAt: new Date('2026-01-01T00:00:00Z'),
      endAt: new Date('2027-12-31T23:59:59Z'),
      targetMetric: 'enquiries',
      targetValue: 1,
      purgedEnquiryCount: 1,
    });
    const raceResults = await Promise.all(
      Array.from({ length: 5 }, () =>
        evaluateAndClaimCampaignTarget({ campaignId: raceCamp._id })
      )
    );
    const totalClaimed = raceResults.filter((arr) => arr.length > 0);
    expect(totalClaimed).toHaveLength(1);
    expect(
      await Notification.countDocuments({
        entityId: raceCamp._id,
        type: 'campaign_target_reached',
      })
    ).toBe(3); // admin creator + mm1 + mm2

    // Target claim rollback on notification failure leaves targetReachedAt absent and emits 0 socket events
    const beforeRollbackEmitCount = emitted.length;
    const rollbackCamp = await Campaign.create({
      name: 'Rollback Target Camp',
      status: 'Active',
      createdBy: mm1._id,
      startAt: new Date('2026-01-01T00:00:00Z'),
      endAt: new Date('2027-12-31T23:59:59Z'),
      targetMetric: 'conversions',
      targetValue: 1,
    });
    const co2 = await Company.create({ name: 'Target Rollback Co', ownerId: repA1._id });
    const leadForTarget = await Lead.create({
      title: 'Target Lead',
      companyId: co2._id,
      assignedTo: repA1._id,
      campaignId: rollbackCamp._id,
      status: 'Qualified',
    });

    const insertManySpy = vi
      .spyOn(Notification, 'insertMany')
      .mockRejectedValueOnce(new Error('forced target notification failure'));

    const failConvert = await request(app)
      .put(`/api/leads/${leadForTarget._id}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({ status: 'Converted' });
    expect(failConvert.status).toBe(500);
    expect((await Campaign.findById(rollbackCamp._id).lean()).targetReachedAt).toBeUndefined();
    expect((await Lead.findById(leadForTarget._id).lean()).status).toBe('Qualified');
    expect(emitted).toHaveLength(beforeRollbackEmitCount);
    expect(smA._id).toBeDefined();

    insertManySpy.mockRestore();
  });
});
