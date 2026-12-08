import bcrypt from 'bcrypt';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/db.js';
import { parseEnv } from '../../src/config/env.js';
import { Company } from '../../src/models/Company.js';
import { User } from '../../src/models/User.js';
import { AUTH_COOKIE_NAME } from '../../src/utils/authCookie.js';

const CRM_ORIGIN = 'http://localhost:5173';
const DEMO_ORIGIN = 'http://localhost:5500';
const JWT_SECRET = 'companies-integration-jwt-secret-1234';
const TEST_CAMPAIGN_ACCOUNTS_COLLECTION = 'test_campaign_accounts';

function buildApp(extraOptions = {}) {
  const config = parseEnv({
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/marketpulse_test',
    JWT_SECRET,
    JWT_EXPIRES_IN: '1h',
    CRM_ORIGIN,
    DEMO_ORIGIN,
    TRUST_PROXY: '0',
  });

  return createApp(config, {
    rateLimitOverrides: {
      login: { windowMs: 60_000, max: 200 },
      register: { windowMs: 60_000, max: 200 },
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

function createReplicaSetCampaignAudienceDouble({ matchingCampaignIds = [], failOn = null } = {}) {
  return {
    async closeCompanyMemberships({ companyId, closedAt, session }) {
      const col = mongoose.connection.db.collection(TEST_CAMPAIGN_ACCOUNTS_COLLECTION);
      await col.updateMany(
        { companyId, leftAt: null },
        { $set: { leftAt: closedAt } },
        { session }
      );
      if (failOn === 'close') {
        throw new Error('forced closeCompanyMemberships failure');
      }
    },

    async recomputeForCompany({ company, now, session }) {
      const col = mongoose.connection.db.collection(TEST_CAMPAIGN_ACCOUNTS_COLLECTION);
      if (matchingCampaignIds.length > 0) {
        const docs = matchingCampaignIds.map((campaignId) => ({
          campaignId,
          companyId: company._id,
          companyNameSnapshot: company.name,
          joinedAt: now,
          leftAt: null,
        }));
        await col.insertMany(docs, { session });
      }
      if (failOn === 'restore') {
        throw new Error('forced recomputeForCompany failure');
      }
    },
  };
}

describe('TASK-007 Companies CRUD, ownership assignment, archive/restore integration', () => {
  let replSet;
  let passwordHash;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    await connectDatabase(replSet.getUri());
    await User.init();
    await Company.init();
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
    await mongoose.connection.db
      .collection(TEST_CAMPAIGN_ACCOUNTS_COLLECTION)
      .deleteMany({});
  });

  async function seedUsers() {
    const [admin, smA, smB, marketing, pendingRep, disabledRep] = await User.create([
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
        name: 'Sales Manager B',
        email: 'smb@example.com',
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
      {
        name: 'Pending Rep',
        email: 'pending@example.com',
        passwordHash,
        role: 'Sales Representative',
        status: 'Pending',
      },
      {
        name: 'Disabled Rep',
        email: 'disabled@example.com',
        passwordHash,
        role: 'Sales Representative',
        status: 'Disabled',
      },
    ]);

    const [repA1, repA2, repB1] = await User.create([
      {
        name: 'Rep A1',
        email: 'repa1@example.com',
        passwordHash,
        role: 'Sales Representative',
        status: 'Active',
        managerId: smA._id,
      },
      {
        name: 'Rep A2',
        email: 'repa2@example.com',
        passwordHash,
        role: 'Sales Representative',
        status: 'Active',
        managerId: smA._id,
      },
      {
        name: 'Rep B1',
        email: 'repb1@example.com',
        passwordHash,
        role: 'Sales Representative',
        status: 'Active',
        managerId: smB._id,
      },
    ]);

    return {
      admin,
      smA,
      smB,
      marketing,
      pendingRep,
      disabledRep,
      repA1,
      repA2,
      repB1,
    };
  }

  it('creates all documented §2.2 Company indexes including partial active indexes and non-unique domain', async () => {
    const indexes = await Company.collection.indexes();
    const indexKeys = indexes.map((idx) => ({
      key: idx.key,
      unique: Boolean(idx.unique),
      partialFilterExpression: idx.partialFilterExpression || null,
    }));

    expect(indexKeys).toContainEqual({
      key: { ownerId: 1, updatedAt: -1 },
      unique: false,
      partialFilterExpression: { archivedAt: null },
    });
    expect(indexKeys).toContainEqual({
      key: { industry: 1, location: 1, companySize: 1, accountStatus: 1 },
      unique: false,
      partialFilterExpression: { archivedAt: null },
    });
    expect(indexKeys).toContainEqual({
      key: { intentScore: -1, updatedAt: -1 },
      unique: false,
      partialFilterExpression: { archivedAt: null },
    });
    expect(indexKeys).toContainEqual({
      key: { annualRevenue: -1 },
      unique: false,
      partialFilterExpression: { archivedAt: null },
    });
    expect(indexKeys).toContainEqual({
      key: { archivedAt: 1, purgeEligibleAt: 1 },
      unique: false,
      partialFilterExpression: null,
    });
    expect(indexKeys).toContainEqual({
      key: { domain: 1 },
      unique: false,
      partialFilterExpression: null,
    });
    expect(indexKeys).toContainEqual({
      key: { name: 1 },
      unique: false,
      partialFilterExpression: null,
    });

    const app = buildApp();
    const { admin } = await seedUsers();
    const adminCookie = await loginCookie(app, admin.email);

    const first = await request(app)
      .post('/api/companies')
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({ name: 'Duplicate Domain One', domain: 'SHARED.COM' });
    expect(first.status).toBe(201);

    const second = await request(app)
      .post('/api/companies')
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({ name: 'Duplicate Domain Two', domain: 'shared.com' });
    expect(second.status).toBe(201);
  });

  it('derives companySize boundaries cleanly, stores Decimal128 annualRevenue, and derives intentTier on reads only', async () => {
    const app = buildApp();
    const { admin } = await seedUsers();
    const adminCookie = await loginCookie(app, admin.email);

    const boundaryCases = [
      { employeeCount: 49, expected: 'Small' },
      { employeeCount: 50, expected: 'Medium' },
      { employeeCount: 249, expected: 'Medium' },
      { employeeCount: 250, expected: 'Large' },
    ];

    for (const tc of boundaryCases) {
      const res = await request(app)
        .post('/api/companies')
        .set('Cookie', adminCookie)
        .set(csrfHeaders())
        .send({
          name: `Boundary ${tc.employeeCount}`,
          employeeCount: tc.employeeCount,
        });
      expect(res.status).toBe(201);
      expect(res.body.data.company.companySize).toBe(tc.expected);
    }

    const absentRes = await request(app)
      .post('/api/companies')
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({
        name: 'No Headcount Corp',
        domain: '  ACME-INDIA.IN ',
        website: 'https://acme-india.in',
        industry: 'Jewellery',
        annualRevenue: '1500000.5',
      });
    expect(absentRes.status).toBe(201);
    const createdId = absentRes.body.data.company.id;
    expect(absentRes.body.data.company.companySize).toBeNull();
    expect(absentRes.body.data.company.domain).toBe('acme-india.in');
    expect(absentRes.body.data.company.annualRevenue).toBe('1500000.50');
    expect(absentRes.body.data.company.intentScore).toBe(0);
    expect(absentRes.body.data.company.intentTier).toBe('Low');

    const rawCreated = await Company.collection.findOne({
      _id: new mongoose.Types.ObjectId(createdId),
    });
    expect(rawCreated.companySize).toBeUndefined();
    expect(rawCreated.intentTier).toBeUndefined();
    expect(rawCreated.annualRevenue).toBeInstanceOf(mongoose.Types.Decimal128);

    const addSizeRes = await request(app)
      .patch(`/api/companies/${createdId}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({ employeeCount: 50 });
    expect(addSizeRes.status).toBe(200);
    expect(addSizeRes.body.data.company.companySize).toBe('Medium');

    const clearSizeRes = await request(app)
      .patch(`/api/companies/${createdId}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({ employeeCount: null });
    expect(clearSizeRes.status).toBe(200);
    expect(clearSizeRes.body.data.company.employeeCount).toBeNull();
    expect(clearSizeRes.body.data.company.companySize).toBeNull();

    const rawCleared = await Company.collection.findOne({
      _id: new mongoose.Types.ObjectId(createdId),
    });
    expect(rawCleared.employeeCount).toBeUndefined();
    expect(rawCleared.companySize).toBeUndefined();

    for (const [score, expectedTier] of [
      [39, 'Low'],
      [40, 'Medium'],
      [69, 'Medium'],
      [70, 'High'],
      [80, 'High'],
    ]) {
      await Company.updateOne({ _id: createdId }, { $set: { intentScore: score } });
      const readRes = await request(app)
        .get(`/api/companies/${createdId}`)
        .set('Cookie', adminCookie);
      expect(readRes.status).toBe(200);
      expect(readRes.body.data.company.intentScore).toBe(score);
      expect(readRes.body.data.company.intentTier).toBe(expectedTier);

      const rawRead = await Company.collection.findOne({
        _id: new mongoose.Types.ObjectId(createdId),
      });
      expect(rawRead.intentTier).toBeUndefined();
    }
  });

  it('rejects protected fields, unknown keys, Mongo operators, invalid ObjectIds, and bad inputs', async () => {
    const app = buildApp();
    const { admin } = await seedUsers();
    const adminCookie = await loginCookie(app, admin.email);

    const existing = await Company.create({ name: 'Target Co', domain: 'target.co' });

    const invalidPayloads = [
      { name: 'X', companySize: 'Large' },
      { name: 'X', intentScore: 50 },
      { name: 'X', intentBreakdown: { pricingPageVisit: 1 } },
      { name: 'X', archivedAt: new Date().toISOString() },
      { name: 'X', archivedBy: admin._id.toString() },
      { name: 'X', purgeEligibleAt: new Date().toISOString() },
      { name: 'X', extraField: true },
      { name: 'X', industry: 'InvalidIndustry' },
      { name: 'X', website: 'ftp://invalid.example.com' },
      { name: 'X', domain: 'https://bad.com/path' },
      { name: 'X', annualRevenue: '-500' },
      { name: 'X', ownerId: 'not-an-objectid' },
      { name: 'X', employeeCount: 0 },
      { name: { $ne: '' } },
    ];

    for (const body of invalidPayloads) {
      const res = await request(app)
        .post('/api/companies')
        .set('Cookie', adminCookie)
        .set(csrfHeaders())
        .send(body);
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }

    const patchOwnerRes = await request(app)
      .patch(`/api/companies/${existing._id}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({ ownerId: admin._id.toString() });
    expect(patchOwnerRes.status).toBe(422);

    const badParamRes = await request(app)
      .get('/api/companies/not-a-valid-id')
      .set('Cookie', adminCookie);
    expect(badParamRes.status).toBe(422);
    expect(badParamRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('enforces RBAC and data scopes for Admin, Sales Manager (T+P), Sales Rep (O), and Marketing Manager (R)', async () => {
    const app = buildApp();
    const { admin, smA, marketing, repA1, repB1 } = await seedUsers();

    const adminCookie = await loginCookie(app, admin.email);
    const smACookie = await loginCookie(app, smA.email);
    const repA1Cookie = await loginCookie(app, repA1.email);
    const marketingCookie = await loginCookie(app, marketing.email);

    // Sales Rep create forces ownerId=self and rejects different/null ownerId
    const repCreateMissingOwner = await request(app)
      .post('/api/companies')
      .set('Cookie', repA1Cookie)
      .set(csrfHeaders())
      .send({ name: 'Rep A1 Co', location: 'Mumbai', domain: 'repa1.co' });
    expect(repCreateMissingOwner.status).toBe(201);
    expect(repCreateMissingOwner.body.data.company.ownerId).toBe(repA1._id.toString());

    const repCreateSelfOwner = await request(app)
      .post('/api/companies')
      .set('Cookie', repA1Cookie)
      .set(csrfHeaders())
      .send({ name: 'Rep A1 Explicit', ownerId: repA1._id.toString() });
    expect(repCreateSelfOwner.status).toBe(201);
    expect(repCreateSelfOwner.body.data.company.ownerId).toBe(repA1._id.toString());

    for (const badOwner of [null, repB1._id.toString()]) {
      const res = await request(app)
        .post('/api/companies')
        .set('Cookie', repA1Cookie)
        .set(csrfHeaders())
        .send({ name: 'Should Fail', ownerId: badOwner });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }

    // Seed companies across owners, unassigned pool, and archived
    const poolCompany = await Company.create({
      name: 'Pool (Special.) Co',
      domain: 'pool.co',
      industry: 'Technology',
      location: 'Bengaluru',
      intentScore: 75,
      intentBreakdown: {
        homepageVisit: 1,
        productPageVisit: 1,
        pricingPageVisit: 1,
        brochureDownload: 1,
        contactFormSubmission: 1,
        repeatVisit: 3,
      },
    });
    const teamBCompany = await Company.create({
      name: 'Team B Co',
      ownerId: repB1._id,
      location: 'Delhi',
    });
    const archivedTeamACompany = await Company.create({
      name: 'Archived Team A Co',
      ownerId: repA1._id,
      archivedAt: new Date('2026-12-01T00:00:00Z'),
      archivedBy: smA._id,
      purgeEligibleAt: new Date('2026-12-31T00:00:00Z'),
    });

    // Sales Manager (T+P): sees repA1 active + pool; excludes repB1 and archived by default
    const smListRes = await request(app)
      .get('/api/companies')
      .set('Cookie', smACookie);
    expect(smListRes.status).toBe(200);
    const smNames = smListRes.body.data.items.map((c) => c.name);
    expect(smNames).toContain('Rep A1 Co');
    expect(smNames).toContain('Pool (Special.) Co');
    expect(smNames).not.toContain('Team B Co');
    expect(smNames).not.toContain('Archived Team A Co');

    // Sales Manager can inspect archived in T+P via archived=true / includeArchived=true
    const smArchivedList = await request(app)
      .get('/api/companies?archived=true')
      .set('Cookie', smACookie);
    expect(smArchivedList.status).toBe(200);
    expect(smArchivedList.body.data.items.map((c) => c.id)).toEqual([
      archivedTeamACompany._id.toString(),
    ]);

    const smArchivedDetail = await request(app)
      .get(`/api/companies/${archivedTeamACompany._id}?includeArchived=true`)
      .set('Cookie', smACookie);
    expect(smArchivedDetail.status).toBe(200);

    // Out-of-scope returns 404 (no existence leak)
    const smTeamBGet = await request(app)
      .get(`/api/companies/${teamBCompany._id}`)
      .set('Cookie', smACookie);
    expect(smTeamBGet.status).toBe(404);

    // Sales Rep (O): sees only active own companies; cannot read pool, other team, or archived
    const repListRes = await request(app)
      .get('/api/companies')
      .set('Cookie', repA1Cookie);
    expect(repListRes.status).toBe(200);
    expect(repListRes.body.data.items).toHaveLength(2);
    expect(
      (await request(app).get(`/api/companies/${poolCompany._id}`).set('Cookie', repA1Cookie))
        .status
    ).toBe(404);
    expect(
      (
        await request(app)
          .get(`/api/companies/${archivedTeamACompany._id}`)
          .set('Cookie', repA1Cookie)
      ).status
    ).toBe(404);

    // Sales Rep cannot query unassigned=true, other ownerId, archived=true, or includeArchived=true -> 403
    expect(
      (await request(app).get('/api/companies?unassigned=true').set('Cookie', repA1Cookie))
        .status
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/companies?ownerId=${repB1._id}`)
          .set('Cookie', repA1Cookie)
      ).status
    ).toBe(403);
    expect(
      (await request(app).get('/api/companies?archived=true').set('Cookie', repA1Cookie))
        .status
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/companies/${repCreateMissingOwner.body.data.company.id}?includeArchived=true`)
          .set('Cookie', repA1Cookie)
      ).status
    ).toBe(403);

    // Sales Rep write restrictions
    expect(
      (
        await request(app)
          .patch(`/api/companies/${poolCompany._id}`)
          .set('Cookie', repA1Cookie)
          .set(csrfHeaders())
          .send({ name: 'Hijack' })
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/companies/${repCreateMissingOwner.body.data.company.id}/owner`)
          .set('Cookie', repA1Cookie)
          .set(csrfHeaders())
          .send({ ownerId: null })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/companies/${repCreateMissingOwner.body.data.company.id}`)
          .set('Cookie', repA1Cookie)
          .set(csrfHeaders())
      ).status
    ).toBe(403);

    // Marketing Manager (R): reads all active with intent breakdown; writes & archived forbidden
    const mmRead = await request(app)
      .get(`/api/companies/${poolCompany._id}`)
      .set('Cookie', marketingCookie);
    expect(mmRead.status).toBe(200);
    expect(mmRead.body.data.company.intentScore).toBe(75);
    expect(mmRead.body.data.company.intentTier).toBe('High');
    expect(mmRead.body.data.company.intentBreakdown).toEqual({
      homepageVisit: 1,
      productPageVisit: 1,
      pricingPageVisit: 1,
      brochureDownload: 1,
      contactFormSubmission: 1,
      repeatVisit: 3,
    });
    expect(
      (await request(app).get('/api/companies?archived=true').set('Cookie', marketingCookie))
        .status
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/companies/${archivedTeamACompany._id}?includeArchived=true`)
          .set('Cookie', marketingCookie)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/companies')
          .set('Cookie', marketingCookie)
          .set(csrfHeaders())
          .send({ name: 'Denied' })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/companies/${poolCompany._id}`)
          .set('Cookie', marketingCookie)
          .set(csrfHeaders())
          .send({ name: 'Denied' })
      ).status
    ).toBe(403);

    // Regex-escaped search + intentTier filtering for Admin
    const searchRes = await request(app)
      .get('/api/companies?q=(Special.)&intentTier=High')
      .set('Cookie', adminCookie);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.items.map((c) => c.id)).toEqual([
      poolCompany._id.toString(),
    ]);
  });

  it('validates owner assignment roles, active status, manager team scope, and §B11 fail-closed self-assignment', async () => {
    const app = buildApp();
    const {
      admin,
      smA,
      smB,
      marketing,
      pendingRep,
      disabledRep,
      repA1,
      repB1,
    } = await seedUsers();

    const adminCookie = await loginCookie(app, admin.email);
    const smACookie = await loginCookie(app, smA.email);

    const company = await Company.create({ name: 'Assign Target', ownerId: repA1._id });

    // Sales Manager rejects out-of-team rep, another Sales Manager, inactive/ineligible users
    for (const invalidTarget of [
      repB1._id.toString(),
      smB._id.toString(),
      pendingRep._id.toString(),
      disabledRep._id.toString(),
      marketing._id.toString(),
      admin._id.toString(),
      new mongoose.Types.ObjectId().toString(),
    ]) {
      const res = await request(app)
        .patch(`/api/companies/${company._id}/owner`)
        .set('Cookie', smACookie)
        .set(csrfHeaders())
        .send({ ownerId: invalidTarget });
      expect(res.status).toBe(409);
    }

    // Sales Manager self-assignment fails closed (501 NOT_IMPLEMENTED) pending §B11 clarification
    const smSelfAssign = await request(app)
      .patch(`/api/companies/${company._id}/owner`)
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({ ownerId: smA._id.toString() });
    expect(smSelfAssign.status).toBe(501);

    const smSelfCreate = await request(app)
      .post('/api/companies')
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({ name: 'Self Create', ownerId: smA._id.toString() });
    expect(smSelfCreate.status).toBe(501);

    // Sales Manager can unassign to pool (null)
    const unassignRes = await request(app)
      .patch(`/api/companies/${company._id}/owner`)
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({ ownerId: null });
    expect(unassignRes.status).toBe(200);
    expect(unassignRes.body.data.company.ownerId).toBeNull();

    // Admin can assign Active Sales Manager or Active Sales Rep, and rejects Admin/Marketing/Pending
    const adminAssignSm = await request(app)
      .patch(`/api/companies/${company._id}/owner`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({ ownerId: smB._id.toString() });
    expect(adminAssignSm.status).toBe(200);
    expect(adminAssignSm.body.data.company.ownerId).toBe(smB._id.toString());

    const adminAssignPending = await request(app)
      .patch(`/api/companies/${company._id}/owner`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({ ownerId: pendingRep._id.toString() });
    expect(adminAssignPending.status).toBe(409);
  });

  it('fails closed (501) on archive/restore when TASK-011 campaignAudienceService is not configured', async () => {
    const app = buildApp();
    const { admin, repA1 } = await seedUsers();
    const adminCookie = await loginCookie(app, admin.email);
    const repCookie = await loginCookie(app, repA1.email);

    const company = await Company.create({ name: 'Live Lifecycle Co', ownerId: repA1._id });

    const repDelete = await request(app)
      .delete(`/api/companies/${company._id}`)
      .set('Cookie', repCookie)
      .set(csrfHeaders());
    expect(repDelete.status).toBe(403);

    const adminDelete = await request(app)
      .delete(`/api/companies/${company._id}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders());
    expect(adminDelete.status).toBe(501);

    const untouched = await Company.findById(company._id).lean();
    expect(untouched.archivedAt).toBeNull();
  });

  it('atomically archives and restores Company + CampaignAccounts in replica-set transactions, enforcing exact 30-day window and rollback', async () => {
    const baseTime = new Date('2026-01-01T10:00:00.000Z');
    let currentTime = baseTime;
    const oldCampaignId = new mongoose.Types.ObjectId();
    const activeCampaignId = new mongoose.Types.ObjectId();
    const matchedRestoreCampaignId = new mongoose.Types.ObjectId();

    const app = buildApp({
      campaignAudienceService: createReplicaSetCampaignAudienceDouble({
        matchingCampaignIds: [matchedRestoreCampaignId],
      }),
      companyNowProvider: () => currentTime,
    });

    const { admin } = await seedUsers();
    const adminCookie = await loginCookie(app, admin.email);

    const company = await Company.create({ name: 'Lifecycle Co', industry: 'Jewellery' });
    const col = mongoose.connection.db.collection(TEST_CAMPAIGN_ACCOUNTS_COLLECTION);

    const historicalLeftAt = new Date('2025-12-01T00:00:00.000Z');
    await col.insertMany([
      {
        campaignId: oldCampaignId,
        companyId: company._id,
        companyNameSnapshot: company.name,
        joinedAt: new Date('2025-11-01T00:00:00.000Z'),
        leftAt: historicalLeftAt,
      },
      {
        campaignId: activeCampaignId,
        companyId: company._id,
        companyNameSnapshot: company.name,
        joinedAt: new Date('2025-12-15T00:00:00.000Z'),
        leftAt: null,
      },
    ]);

    // Archive at baseTime
    const archiveRes = await request(app)
      .delete(`/api/companies/${company._id}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders());
    expect(archiveRes.status).toBe(200);
    const expectedPurgeAt = new Date(baseTime.getTime() + 30 * 24 * 60 * 60 * 1000);
    expect(archiveRes.body.data).toEqual({
      companyId: company._id.toString(),
      archivedAt: baseTime.toISOString(),
      archivedBy: admin._id.toString(),
      purgeEligibleAt: expectedPurgeAt.toISOString(),
    });

    // Repeat archive conflicts (409)
    const repeatArchiveRes = await request(app)
      .delete(`/api/companies/${company._id}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders());
    expect(repeatArchiveRes.status).toBe(409);

    // Active CampaignAccounts closed while historical row preserved
    const afterArchiveRows = await col.find({ companyId: company._id }).toArray();
    expect(afterArchiveRows).toHaveLength(2);
    const closedOld = afterArchiveRows.find((r) => r.campaignId.equals(oldCampaignId));
    const closedActive = afterArchiveRows.find((r) => r.campaignId.equals(activeCampaignId));
    expect(closedOld.leftAt).toEqual(historicalLeftAt);
    expect(closedActive.leftAt).toEqual(baseTime);

    // Excluded from default reads and rejects normal updates with 409
    expect((await request(app).get('/api/companies').set('Cookie', adminCookie)).body.data.items).toEqual([]);
    expect((await request(app).get(`/api/companies/${company._id}`).set('Cookie', adminCookie)).status).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/companies/${company._id}`)
          .set('Cookie', adminCookie)
          .set(csrfHeaders())
          .send({ name: 'Should Not Update' })
      ).status
    ).toBe(409);

    // Restore at exact 30-day boundary (now === purgeEligibleAt) succeeds
    currentTime = expectedPurgeAt;
    const restoreExactRes = await request(app)
      .post(`/api/companies/${company._id}/restore`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders());
    expect(restoreExactRes.status).toBe(200);
    expect(restoreExactRes.body.data.company.archivedAt).toBeNull();
    expect(restoreExactRes.body.data.company.purgeEligibleAt).toBeNull();

    // Historical closed rows preserved AND new active row added with joinedAt = currentTime
    const afterRestoreRows = await col.find({ companyId: company._id }).toArray();
    expect(afterRestoreRows).toHaveLength(3);
    expect(afterRestoreRows.filter((r) => r.leftAt !== null)).toHaveLength(2);
    const activeRestored = afterRestoreRows.find((r) => r.leftAt === null);
    expect(activeRestored.campaignId.equals(matchedRestoreCampaignId)).toBe(true);
    expect(activeRestored.joinedAt).toEqual(expectedPurgeAt);

    // Restoring an already-active company returns 409
    const repeatRestore = await request(app)
      .post(`/api/companies/${company._id}/restore`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders());
    expect(repeatRestore.status).toBe(409);

    // Expired retention window (now = purgeEligibleAt + 1 ms) fails with 409
    currentTime = new Date('2026-02-01T00:00:00.000Z');
    const archive2Res = await request(app)
      .delete(`/api/companies/${company._id}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders());
    expect(archive2Res.status).toBe(200);
    const secondPurgeAt = new Date(archive2Res.body.data.purgeEligibleAt);

    currentTime = new Date(secondPurgeAt.getTime() + 1);
    const expiredRestoreRes = await request(app)
      .post(`/api/companies/${company._id}/restore`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders());
    expect(expiredRestoreRes.status).toBe(409);
    expect((await Company.findById(company._id).lean()).archivedAt).not.toBeNull();
  });

  it('rolls back both Company and CampaignAccounts cleanly when a transaction fails mid-flight', async () => {
    const col = mongoose.connection.db.collection(TEST_CAMPAIGN_ACCOUNTS_COLLECTION);
    const campId = new mongoose.Types.ObjectId();

    const failingArchiveApp = buildApp({
      campaignAudienceService: createReplicaSetCampaignAudienceDouble({ failOn: 'close' }),
      companyNowProvider: () => new Date('2026-03-01T00:00:00.000Z'),
    });

    const { admin } = await seedUsers();
    const adminCookie = await loginCookie(failingArchiveApp, admin.email);

    const activeCo = await Company.create({ name: 'Rollback Archive Co' });
    await col.insertOne({
      campaignId: campId,
      companyId: activeCo._id,
      companyNameSnapshot: activeCo.name,
      joinedAt: new Date('2026-02-01T00:00:00.000Z'),
      leftAt: null,
    });

    const failArchiveRes = await request(failingArchiveApp)
      .delete(`/api/companies/${activeCo._id}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders());
    expect(failArchiveRes.status).toBe(500);

    const afterFailedArchive = await Company.findById(activeCo._id).lean();
    expect(afterFailedArchive.archivedAt).toBeNull();
    expect(afterFailedArchive.archivedBy).toBeNull();
    expect(afterFailedArchive.purgeEligibleAt).toBeNull();
    const membershipAfterFailedArchive = await col.findOne({ companyId: activeCo._id });
    expect(membershipAfterFailedArchive.leftAt).toBeNull();

    // Also test restore rollback
    const failingRestoreApp = buildApp({
      campaignAudienceService: createReplicaSetCampaignAudienceDouble({
        matchingCampaignIds: [new mongoose.Types.ObjectId()],
        failOn: 'restore',
      }),
      companyNowProvider: () => new Date('2026-03-05T00:00:00.000Z'),
    });
    const restoreCookie = await loginCookie(failingRestoreApp, admin.email);
    const archivedAt = new Date('2026-03-01T00:00:00.000Z');
    const purgeEligibleAt = new Date(archivedAt.getTime() + 30 * 24 * 60 * 60 * 1000);
    const archivedCo = await Company.create({
      name: 'Rollback Restore Co',
      archivedAt,
      archivedBy: admin._id,
      purgeEligibleAt,
    });

    const failRestoreRes = await request(failingRestoreApp)
      .post(`/api/companies/${archivedCo._id}/restore`)
      .set('Cookie', restoreCookie)
      .set(csrfHeaders());
    expect(failRestoreRes.status).toBe(500);

    const afterFailedRestore = await Company.findById(archivedCo._id).lean();
    expect(afterFailedRestore.archivedAt).toEqual(archivedAt);
    expect(afterFailedRestore.purgeEligibleAt).toEqual(purgeEligibleAt);
    expect(await col.countDocuments({ companyId: archivedCo._id })).toBe(0);
  });
});
