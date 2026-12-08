import bcrypt from 'bcrypt';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/db.js';
import { parseEnv } from '../../src/config/env.js';
import { Campaign } from '../../src/models/Campaign.js';
import { Company } from '../../src/models/Company.js';
import { Lead } from '../../src/models/Lead.js';
import { Task } from '../../src/models/Task.js';
import { User } from '../../src/models/User.js';
import { AUTH_COOKIE_NAME } from '../../src/utils/authCookie.js';

const CRM_ORIGIN = 'http://localhost:5173';
const DEMO_ORIGIN = 'http://localhost:5500';
const JWT_SECRET = 'analytics-integration-jwt-secret-1234';

function buildApp(extraOptions = {}) {
  const config = parseEnv({
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/marketpulse_test',
    JWT_SECRET,
    JWT_EXPIRES_IN: '1h',
    CRM_ORIGIN,
    DEMO_ORIGIN,
    TRUST_PROXY: '0',
    APP_TIMEZONE: 'Asia/Kolkata',
  });

  return createApp(config, {
    rateLimitOverrides: {
      login: { windowMs: 60_000, max: 300 },
      register: { windowMs: 60_000, max: 300 },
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
  const raw = res.headers['set-cookie'].find((c) =>
    c.startsWith(`${AUTH_COOKIE_NAME}=`)
  );
  return raw.split(';')[0];
}

describe('Analytics API integration (B9 / TASK-014)', () => {
  let replSet;
  let passwordHash;
  let adminUser;
  let manager1;
  let manager2;
  let rep1; // direct report of manager1
  let rep2; // direct report of manager2
  let marketingUser;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await connectDatabase(replSet.getUri());
    passwordHash = await bcrypt.hash('Password123!', 10);
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (replSet) {
      await replSet.stop();
    }
  });

  beforeEach(async () => {
    await Promise.all([
      Campaign.deleteMany({}),
      Task.deleteMany({}),
      Lead.deleteMany({}),
      Company.deleteMany({}),
      User.deleteMany({}),
    ]);

    adminUser = await User.create({
      name: 'Admin User',
      email: 'admin@analytics.test',
      passwordHash,
      role: 'Admin',
      status: 'Active',
    });
    manager1 = await User.create({
      name: 'Manager One',
      email: 'mgr1@analytics.test',
      passwordHash,
      role: 'Sales Manager',
      status: 'Active',
    });
    manager2 = await User.create({
      name: 'Manager Two',
      email: 'mgr2@analytics.test',
      passwordHash,
      role: 'Sales Manager',
      status: 'Active',
    });
    rep1 = await User.create({
      name: 'Rep One',
      email: 'rep1@analytics.test',
      passwordHash,
      role: 'Sales Representative',
      status: 'Active',
      managerId: manager1._id,
    });
    rep2 = await User.create({
      name: 'Rep Two',
      email: 'rep2@analytics.test',
      passwordHash,
      role: 'Sales Representative',
      status: 'Active',
      managerId: manager2._id,
    });
    marketingUser = await User.create({
      name: 'Marketing User',
      email: 'mkt@analytics.test',
      passwordHash,
      role: 'Marketing Manager',
      status: 'Active',
    });
  });

  it('enforces role-scoped access, archived-company exclusion, APP_TIMEZONE overdue, and currency/winRate rules on GET /api/analytics/sales', async () => {
    // 2026-12-16 00:05:00 IST
    const nowIst = new Date('2026-12-15T18:35:00.000Z');
    const app = buildApp({ analyticsNowProvider: () => nowIst });

    const adminCookie = await loginCookie(app, adminUser.email);
    const mgr1Cookie = await loginCookie(app, manager1.email);
    const rep1Cookie = await loginCookie(app, rep1.email);
    const mktCookie = await loginCookie(app, marketingUser.email);

    // Marketing Manager denied 403
    const mktDenied = await request(app)
      .get('/api/analytics/sales')
      .set('Cookie', mktCookie);
    expect(mktDenied.status).toBe(403);

    // Validation errors (422)
    const badDate = await request(app)
      .get('/api/analytics/sales?from=2026-02-31')
      .set('Cookie', adminCookie);
    expect(badDate.status).toBe(422);

    const badRange = await request(app)
      .get('/api/analytics/sales?from=2026-12-20&to=2026-12-10')
      .set('Cookie', adminCookie);
    expect(badRange.status).toBe(422);

    // Companies across scopes + tiers + archived
    const coRep1High = await Company.create({
      name: 'Rep1 High Co',
      domain: 'r1h.test',
      ownerId: rep1._id,
      intentScore: 70,
    });
    const coMgr1Med = await Company.create({
      name: 'Mgr1 Med Co',
      domain: 'm1m.test',
      ownerId: manager1._id,
      intentScore: 40,
    });
    const coRep2Low = await Company.create({
      name: 'Rep2 Low Co',
      domain: 'r2l.test',
      ownerId: rep2._id,
      intentScore: 39,
    });
    await Company.create({
      name: 'Unowned Pool Co',
      domain: 'pool.test',
      ownerId: null,
      intentScore: 80,
    });
    const coArchived = await Company.create({
      name: 'Archived Co',
      domain: 'arch.test',
      ownerId: rep1._id,
      intentScore: 80,
      archivedAt: new Date('2026-12-01T00:00:00Z'),
    });

    // Leads:
    // - rep1: 1 Converted (1000.00 INR), 1 Lost (500.00 INR), 1 New (250.00 USD) -> mixed currencies!
    // - manager1: 1 Converted (300.00 INR)
    // - rep2: 1 Converted (999.00 INR)
    // - unassigned lead on coRep1High (excluded from Sales Manager/Rep)
    // - lead on coArchived (excluded everywhere)
    await Lead.create([
      {
        title: 'Rep1 Converted',
        companyId: coRep1High._id,
        assignedTo: rep1._id,
        createdBy: rep1._id,
        status: 'Converted',
        estimatedValue: mongoose.Types.Decimal128.fromString('1000.00'),
        currency: 'INR',
        createdAt: new Date('2026-12-10T10:00:00.000+05:30'),
      },
      {
        title: 'Rep1 Lost',
        companyId: coRep1High._id,
        assignedTo: rep1._id,
        createdBy: rep1._id,
        status: 'Lost',
        estimatedValue: mongoose.Types.Decimal128.fromString('500.00'),
        currency: 'INR',
        createdAt: new Date('2026-12-11T10:00:00.000+05:30'),
      },
      {
        title: 'Rep1 Open USD',
        companyId: coRep1High._id,
        assignedTo: rep1._id,
        createdBy: rep1._id,
        status: 'New',
        estimatedValue: mongoose.Types.Decimal128.fromString('250.00'),
        currency: 'USD',
        createdAt: new Date('2026-12-12T10:00:00.000+05:30'),
      },
      {
        title: 'Mgr1 Converted',
        companyId: coMgr1Med._id,
        assignedTo: manager1._id,
        createdBy: manager1._id,
        status: 'Converted',
        estimatedValue: mongoose.Types.Decimal128.fromString('300.00'),
        currency: 'INR',
        createdAt: new Date('2026-12-10T10:00:00.000+05:30'),
      },
      {
        title: 'Rep2 Converted',
        companyId: coRep2Low._id,
        assignedTo: rep2._id,
        createdBy: rep2._id,
        status: 'Converted',
        estimatedValue: mongoose.Types.Decimal128.fromString('999.00'),
        currency: 'INR',
        createdAt: new Date('2026-12-10T10:00:00.000+05:30'),
      },
      {
        title: 'Unassigned Lead',
        companyId: coRep1High._id,
        assignedTo: null,
        createdBy: adminUser._id,
        status: 'New',
        estimatedValue: mongoose.Types.Decimal128.fromString('400.00'),
        currency: null,
        createdAt: new Date('2026-12-10T10:00:00.000+05:30'),
      },
      {
        title: 'Archived Co Lead',
        companyId: coArchived._id,
        assignedTo: rep1._id,
        createdBy: adminUser._id,
        status: 'Converted',
        estimatedValue: mongoose.Types.Decimal128.fromString('5000.00'),
        currency: 'INR',
        createdAt: new Date('2026-12-10T10:00:00.000+05:30'),
      },
    ]);

    // Tasks:
    // - rep1: 1 Overdue (due Dec 15 23:59 IST), 1 Completed in past (never overdue)
    // - manager1: 1 In Progress due Dec 16 00:05 IST (not overdue)
    // - rep2: 1 Pending due Dec 16
    // - archived: 1 Overdue (excluded everywhere)
    await Task.create([
      {
        title: 'Rep1 Overdue',
        companyId: coRep1High._id,
        assignedTo: rep1._id,
        createdBy: manager1._id,
        status: 'Pending',
        dueAt: new Date('2026-12-15T23:59:59.000+05:30'),
      },
      {
        title: 'Rep1 Completed Past',
        companyId: coRep1High._id,
        assignedTo: rep1._id,
        createdBy: rep1._id,
        status: 'Completed',
        dueAt: new Date('2026-12-10T10:00:00.000+05:30'),
        completedAt: new Date('2026-12-10T09:00:00.000Z'),
      },
      {
        title: 'Mgr1 Due Today',
        companyId: coMgr1Med._id,
        assignedTo: manager1._id,
        createdBy: manager1._id,
        status: 'In Progress',
        dueAt: new Date('2026-12-16T00:05:00.000+05:30'),
      },
      {
        title: 'Rep2 Pending',
        companyId: coRep2Low._id,
        assignedTo: rep2._id,
        createdBy: manager2._id,
        status: 'Pending',
        dueAt: new Date('2026-12-16T10:00:00.000+05:30'),
      },
      {
        title: 'Archived Co Task',
        companyId: coArchived._id,
        assignedTo: rep1._id,
        createdBy: adminUser._id,
        status: 'Pending',
        dueAt: new Date('2026-12-10T10:00:00.000+05:30'),
      },
    ]);

    // 1. Sales Rep (own scope, repPerformance omitted)
    const repRes = await request(app)
      .get('/api/analytics/sales')
      .set('Cookie', rep1Cookie);
    expect(repRes.status).toBe(200);
    expect(repRes.body.data.scope).toBe('own');
    expect(repRes.body.data.repPerformance).toBeUndefined();
    expect(repRes.body.data.companySummary).toEqual({
      totalActive: 1,
      intentTierCounts: { Low: 0, Medium: 0, High: 1 },
    });
    expect(repRes.body.data.leadSummary).toEqual({
      total: 3,
      byStatus: {
        New: 1,
        Contacted: 0,
        Qualified: 0,
        Proposal: 0,
        Negotiation: 0,
        Converted: 1,
        Lost: 1,
      },
      totalEstimatedValue: null, // mixed INR + USD
      totalEstimatedCurrency: null,
      totalEstimatedValueByCurrency: [
        { currency: 'INR', amount: '1500.00' },
        { currency: 'USD', amount: '250.00' },
      ],
      convertedValue: '1000.00', // single currency INR among Converted
      convertedCurrency: 'INR',
      convertedValueByCurrency: [{ currency: 'INR', amount: '1000.00' }],
      winRate: 50, // 1 / (1 + 1) * 100
    });
    expect(repRes.body.data.taskSummary).toEqual({
      pending: 0,
      inProgress: 0,
      completed: 1,
      overdue: 1,
    });

    // 2. Sales Manager (self + direct-report rep1 in summaries; repPerformance = direct reports only)
    const mgrRes = await request(app)
      .get('/api/analytics/sales')
      .set('Cookie', mgr1Cookie);
    expect(mgrRes.status).toBe(200);
    expect(mgrRes.body.data.scope).toBe('team');
    expect(mgrRes.body.data.companySummary).toEqual({
      totalActive: 2,
      intentTierCounts: { Low: 0, Medium: 1, High: 1 },
    });
    expect(mgrRes.body.data.leadSummary.total).toBe(4);
    expect(mgrRes.body.data.leadSummary.convertedValue).toBe('1300.00');
    expect(mgrRes.body.data.leadSummary.convertedCurrency).toBe('INR');
    expect(mgrRes.body.data.leadSummary.winRate).toBe(66.67); // 2 / (2 + 1) * 100
    expect(mgrRes.body.data.taskSummary).toEqual({
      pending: 0,
      inProgress: 1,
      completed: 1,
      overdue: 1,
    });
    // repPerformance excludes manager1 self and rep2
    expect(mgrRes.body.data.repPerformance).toHaveLength(1);
    expect(mgrRes.body.data.repPerformance[0]).toEqual({
      userId: rep1._id.toString(),
      name: 'Rep One',
      role: 'Sales Representative',
      leadsTotal: 3,
      convertedLeads: 1,
      convertedValue: '1000.00',
      convertedCurrency: 'INR',
      convertedValueByCurrency: [{ currency: 'INR', amount: '1000.00' }],
      winRate: 50,
      tasksCompleted: 1,
      tasksOverdue: 1,
    });

    // 3. Admin (global active companies + global leads/tasks + all Sales Reps in repPerformance)
    const adminRes = await request(app)
      .get('/api/analytics/sales')
      .set('Cookie', adminCookie);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.scope).toBe('global');
    expect(adminRes.body.data.companySummary).toEqual({
      totalActive: 4, // coRep1High, coMgr1Med, coRep2Low, Unowned Pool Co (excludes coArchived)
      intentTierCounts: { Low: 1, Medium: 1, High: 2 },
    });
    // Global leads total = 6 (excludes Archived Co Lead); mixed currencies INR, USD, null
    expect(adminRes.body.data.leadSummary.total).toBe(6);
    expect(adminRes.body.data.leadSummary.totalEstimatedValue).toBeNull();
    expect(adminRes.body.data.leadSummary.totalEstimatedValueByCurrency).toEqual([
      { currency: 'INR', amount: '2799.00' },
      { currency: 'USD', amount: '250.00' },
      { currency: null, amount: '400.00' },
    ]);
    expect(adminRes.body.data.repPerformance).toHaveLength(2);
    expect(adminRes.body.data.repPerformance.map((r) => r.userId)).toEqual(
      expect.arrayContaining([rep1._id.toString(), rep2._id.toString()])
    );

    // 4. Date filter (from=2026-12-12&to=2026-12-16):
    // Rep1 has 1 Lead created on Dec 12, 1 Task due Dec 15; companySummary remains active snapshot (1)
    const datedRes = await request(app)
      .get('/api/analytics/sales?from=2026-12-12&to=2026-12-16')
      .set('Cookie', rep1Cookie);
    expect(datedRes.status).toBe(200);
    expect(datedRes.body.data.companySummary.totalActive).toBe(1);
    expect(datedRes.body.data.leadSummary.total).toBe(1);
    expect(datedRes.body.data.leadSummary.totalEstimatedValue).toBe('250.00');
    expect(datedRes.body.data.leadSummary.totalEstimatedCurrency).toBe('USD');
    expect(datedRes.body.data.taskSummary).toEqual({
      pending: 0,
      inProgress: 0,
      completed: 0,
      overdue: 1,
    });
  });

  it('enforces U-10 metrics, purge-adjusted conversionRate, date filters, and Sales Rep 403 on GET /api/analytics/marketing', async () => {
    const app = buildApp();
    const mktCookie = await loginCookie(app, marketingUser.email);
    const mgr1Cookie = await loginCookie(app, manager1.email);
    const rep1Cookie = await loginCookie(app, rep1.email);

    // Sales Rep denied 403
    const repDenied = await request(app)
      .get('/api/analytics/marketing')
      .set('Cookie', rep1Cookie);
    expect(repDenied.status).toBe(403);

    // Sales Manager allowed 200
    const mgrAllowed = await request(app)
      .get('/api/analytics/marketing')
      .set('Cookie', mgr1Cookie);
    expect(mgrAllowed.status).toBe(200);

    await Company.create([
      { name: 'High Active', domain: 'ha.test', intentScore: 70 },
      { name: 'Med Active', domain: 'ma.test', intentScore: 69 },
      {
        name: 'High Archived',
        domain: 'har.test',
        intentScore: 80,
        archivedAt: new Date('2026-12-01T00:00:00Z'),
      },
    ]);

    const activeCo = await Company.findOne({ domain: 'ha.test' });

    const [activeCampaign] = await Campaign.create([
      {
        name: 'Active Q4',
        status: 'Active',
        createdBy: marketingUser._id,
        startAt: new Date('2026-12-01T00:00:00.000+05:30'),
        endAt: new Date('2026-12-31T23:59:59.999+05:30'),
        targetMetric: 'conversions',
        targetValue: 5,
        purgedEnquiryCount: 2,
        purgedConversionCount: 1,
        targetReachedAt: new Date('2026-12-10T00:00:00.000Z'),
      },
      {
        name: 'Draft Q1',
        status: 'Draft',
        createdBy: marketingUser._id,
        startAt: new Date('2027-01-01T00:00:00.000+05:30'),
        endAt: new Date('2027-01-31T23:59:59.999+05:30'),
        targetMetric: 'enquiries',
        targetValue: 10,
      },
      {
        name: 'Completed Q3',
        status: 'Completed',
        createdBy: marketingUser._id,
        startAt: new Date('2026-09-01T00:00:00.000+05:30'),
        endAt: new Date('2026-09-30T23:59:59.999+05:30'),
        targetMetric: 'enquiries',
        targetValue: 10,
      },
    ]);

    // 2 retained website_form enquiries (1 Converted, 1 New) + 1 unattributed lead
    await Lead.create([
      {
        title: 'Enquiry 1',
        companyId: activeCo._id,
        assignedTo: rep1._id,
        createdBy: null,
        source: 'website_form',
        campaignId: activeCampaign._id,
        status: 'Converted',
        createdAt: new Date('2026-12-05T10:00:00.000+05:30'),
      },
      {
        title: 'Enquiry 2',
        companyId: activeCo._id,
        assignedTo: rep1._id,
        createdBy: null,
        source: 'website_form',
        campaignId: activeCampaign._id,
        status: 'New',
        createdAt: new Date('2026-12-20T10:00:00.000+05:30'),
      },
      {
        title: 'Unattributed',
        companyId: activeCo._id,
        assignedTo: rep1._id,
        createdBy: rep1._id,
        source: 'manual',
        campaignId: null,
        status: 'New',
        createdAt: new Date('2026-12-05T10:00:00.000+05:30'),
      },
    ]);

    const res = await request(app)
      .get('/api/analytics/marketing')
      .set('Cookie', mktCookie);
    expect(res.status).toBe(200);

    // Strictly U-10 shape — no repPerformance or rep names/IDs
    expect(Object.keys(res.body.data).sort()).toEqual([
      'activeCampaigns',
      'attributedLeadsByStatus',
      'campaignTotals',
      'highIntentCompanyCount',
    ]);
    expect(JSON.stringify(res.body.data)).not.toContain('Rep One');
    expect(JSON.stringify(res.body.data)).not.toContain(rep1._id.toString());

    expect(res.body.data.campaignTotals).toEqual({
      total: 3,
      draft: 1,
      active: 1,
      completed: 1,
    });
    expect(res.body.data.highIntentCompanyCount).toBe(1);
    expect(res.body.data.attributedLeadsByStatus).toEqual({
      New: 1,
      Contacted: 0,
      Qualified: 0,
      Proposal: 0,
      Negotiation: 0,
      Converted: 1,
      Lost: 0,
    });

    // Purge-adjusted: enquiriesCount = 2 + 2 = 4; conversionsCount = 1 + 1 = 2; conversionRate = 50%
    expect(res.body.data.activeCampaigns).toEqual([
      {
        id: activeCampaign._id.toString(),
        name: 'Active Q4',
        startAt: activeCampaign.startAt.toISOString(),
        endAt: activeCampaign.endAt.toISOString(),
        targetMetric: 'conversions',
        targetValue: 5,
        enquiriesCount: 4,
        conversionsCount: 2,
        conversionRate: 50,
        targetReached: true,
      },
    ]);

    // Date filter (2026-12-01..2026-12-10): overlaps activeCampaign, includes only Enquiry 1
    const dated = await request(app)
      .get('/api/analytics/marketing?from=2026-12-01&to=2026-12-10')
      .set('Cookie', mktCookie);
    expect(dated.status).toBe(200);
    expect(dated.body.data.activeCampaigns).toHaveLength(1);
    expect(dated.body.data.attributedLeadsByStatus.Converted).toBe(1);
    expect(dated.body.data.attributedLeadsByStatus.New).toBe(0);
    expect(dated.body.data.highIntentCompanyCount).toBe(1);
  });

  it('preserves exact 3-decimal, integer, 1-decimal, large Decimal128, and null-currency precision end-to-end', async () => {
    const app = buildApp();
    const adminCookie = await loginCookie(app, adminUser.email);

    const co = await Company.create({
      name: 'Precision Co',
      domain: 'precision.test',
      ownerId: rep1._id,
    });

    await Lead.create([
      {
        title: 'KWD 1',
        companyId: co._id,
        assignedTo: rep1._id,
        createdBy: rep1._id,
        status: 'Converted',
        estimatedValue: mongoose.Types.Decimal128.fromString('1.234'),
        currency: 'KWD',
      },
      {
        title: 'KWD 2',
        companyId: co._id,
        assignedTo: rep1._id,
        createdBy: rep1._id,
        status: 'Converted',
        estimatedValue: mongoose.Types.Decimal128.fromString('2.345'),
        currency: 'KWD',
      },
      {
        title: 'Large USD',
        companyId: co._id,
        assignedTo: rep1._id,
        createdBy: rep1._id,
        status: 'New',
        estimatedValue: mongoose.Types.Decimal128.fromString('9007199254740993.5'),
        currency: 'USD',
      },
      {
        title: 'Null Currency Int',
        companyId: co._id,
        assignedTo: rep1._id,
        createdBy: rep1._id,
        status: 'Proposal',
        estimatedValue: mongoose.Types.Decimal128.fromString('42'),
        currency: null,
      },
    ]);

    const res = await request(app)
      .get('/api/analytics/sales')
      .set('Cookie', adminCookie);
    expect(res.status).toBe(200);

    // Converted leads are all KWD: scalar preserved as exact '3.579'
    expect(res.body.data.leadSummary.convertedValue).toBe('3.579');
    expect(res.body.data.leadSummary.convertedCurrency).toBe('KWD');
    expect(res.body.data.leadSummary.convertedValueByCurrency).toEqual([
      { currency: 'KWD', amount: '3.579' },
    ]);

    // Total estimated across KWD, USD, null: scalar null + exact per-currency breakdown
    expect(res.body.data.leadSummary.totalEstimatedValue).toBeNull();
    expect(res.body.data.leadSummary.totalEstimatedCurrency).toBeNull();
    expect(res.body.data.leadSummary.totalEstimatedValueByCurrency).toEqual([
      { currency: 'KWD', amount: '3.579' },
      { currency: 'USD', amount: '9007199254740993.50' },
      { currency: null, amount: '42.00' },
    ]);

    const rep1Perf = res.body.data.repPerformance.find(
      (r) => r.userId === rep1._id.toString()
    );
    expect(rep1Perf.convertedValue).toBe('3.579');
    expect(rep1Perf.convertedCurrency).toBe('KWD');
    expect(rep1Perf.convertedValueByCurrency).toEqual([
      { currency: 'KWD', amount: '3.579' },
    ]);
  });
});
