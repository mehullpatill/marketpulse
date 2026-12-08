import bcrypt from 'bcrypt';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/db.js';
import { parseEnv } from '../../src/config/env.js';
import { Company } from '../../src/models/Company.js';
import { User } from '../../src/models/User.js';
import { AUTH_COOKIE_NAME } from '../../src/utils/authCookie.js';

const CRM_ORIGIN = 'http://localhost:5173';
const DEMO_ORIGIN = 'http://localhost:5500';
const JWT_SECRET = 'companies-integration-jwt-secret-1234';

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

  it('allows Sales Manager ownership, treats self-owned companies as in-team scope, and validates owner targets', async () => {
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
    const smBCookie = await loginCookie(app, smB.email);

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

    // Sales Manager may create a company owned by self and assign an in-scope company to self
    const smSelfCreate = await request(app)
      .post('/api/companies')
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({ name: 'Manager Self Co', ownerId: smA._id.toString() });
    expect(smSelfCreate.status).toBe(201);
    expect(smSelfCreate.body.data.company.ownerId).toBe(smA._id.toString());
    const selfCompanyId = smSelfCreate.body.data.company.id;

    const smSelfAssign = await request(app)
      .patch(`/api/companies/${company._id}/owner`)
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({ ownerId: smA._id.toString() });
    expect(smSelfAssign.status).toBe(200);
    expect(smSelfAssign.body.data.company.ownerId).toBe(smA._id.toString());

    // Self-owned company is within manager's T+P scope, and excluded from other managers
    const smListSelf = await request(app)
      .get(`/api/companies?ownerId=${smA._id}`)
      .set('Cookie', smACookie);
    expect(smListSelf.status).toBe(200);
    expect(smListSelf.body.data.items.map((c) => c.id)).toContain(selfCompanyId);

    const smPatchSelf = await request(app)
      .patch(`/api/companies/${selfCompanyId}`)
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({ location: 'Pune' });
    expect(smPatchSelf.status).toBe(200);
    expect(smPatchSelf.body.data.company.location).toBe('Pune');

    const otherManagerRead = await request(app)
      .get(`/api/companies/${selfCompanyId}`)
      .set('Cookie', smBCookie);
    expect(otherManagerRead.status).toBe(404);

    // Sales Manager can reassign from self to direct-report Active Sales Rep or unassign (null)
    const smReassignToRep = await request(app)
      .patch(`/api/companies/${selfCompanyId}/owner`)
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({ ownerId: repA1._id.toString() });
    expect(smReassignToRep.status).toBe(200);
    expect(smReassignToRep.body.data.company.ownerId).toBe(repA1._id.toString());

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

  it('archives and restores companies in replica-set transactions without a campaign service, enforcing scope and 30-day retention', async () => {
    const baseTime = new Date('2026-01-01T10:00:00.000Z');
    let currentTime = baseTime;
    const app = buildApp({ companyNowProvider: () => currentTime });

    const { admin, smA, smB, marketing, repA1 } = await seedUsers();
    const adminCookie = await loginCookie(app, admin.email);
    const smACookie = await loginCookie(app, smA.email);
    const smBCookie = await loginCookie(app, smB.email);
    const repCookie = await loginCookie(app, repA1.email);
    const marketingCookie = await loginCookie(app, marketing.email);

    const company = await Company.create({
      name: 'Lifecycle Co',
      industry: 'Jewellery',
      ownerId: smA._id,
    });

    // Unauthorized roles cannot archive or restore (403); out-of-scope returns 404
    expect(
      (
        await request(app)
          .delete(`/api/companies/${company._id}`)
          .set('Cookie', repCookie)
          .set(csrfHeaders())
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/companies/${company._id}`)
          .set('Cookie', marketingCookie)
          .set(csrfHeaders())
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/companies/${company._id}`)
          .set('Cookie', smBCookie)
          .set(csrfHeaders())
      ).status
    ).toBe(404);

    // Sales Manager archives own company cleanly without campaignAudienceService inside a transaction
    const sessionSpy = vi.spyOn(mongoose, 'startSession');
    const archiveRes = await request(app)
      .delete(`/api/companies/${company._id}`)
      .set('Cookie', smACookie)
      .set(csrfHeaders());
    expect(archiveRes.status).toBe(200);
    expect(sessionSpy).toHaveBeenCalledTimes(1);

    const expectedPurgeAt = new Date(baseTime.getTime() + 30 * 24 * 60 * 60 * 1000);
    expect(archiveRes.body.data).toEqual({
      companyId: company._id.toString(),
      archivedAt: baseTime.toISOString(),
      archivedBy: smA._id.toString(),
      purgeEligibleAt: expectedPurgeAt.toISOString(),
    });

    // Repeat archive conflicts (409)
    const repeatArchiveRes = await request(app)
      .delete(`/api/companies/${company._id}`)
      .set('Cookie', smACookie)
      .set(csrfHeaders());
    expect(repeatArchiveRes.status).toBe(409);

    // Excluded from default reads and rejects normal updates/owner assignment with 409
    expect((await request(app).get('/api/companies').set('Cookie', smACookie)).body.data.items).toEqual([]);
    expect((await request(app).get(`/api/companies/${company._id}`).set('Cookie', smACookie)).status).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/companies/${company._id}`)
          .set('Cookie', smACookie)
          .set(csrfHeaders())
          .send({ name: 'Should Not Update' })
      ).status
    ).toBe(409);

    // Out-of-scope manager cannot restore (404); Rep/MM forbidden (403)
    expect(
      (
        await request(app)
          .post(`/api/companies/${company._id}/restore`)
          .set('Cookie', smBCookie)
          .set(csrfHeaders())
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(`/api/companies/${company._id}/restore`)
          .set('Cookie', repCookie)
          .set(csrfHeaders())
      ).status
    ).toBe(403);

    // Restore at exact 30-day boundary (now === purgeEligibleAt) succeeds
    currentTime = expectedPurgeAt;
    const restoreExactRes = await request(app)
      .post(`/api/companies/${company._id}/restore`)
      .set('Cookie', smACookie)
      .set(csrfHeaders());
    expect(restoreExactRes.status).toBe(200);
    expect(sessionSpy).toHaveBeenCalledTimes(2);
    expect(restoreExactRes.body.data.company.archivedAt).toBeNull();
    expect(restoreExactRes.body.data.company.purgeEligibleAt).toBeNull();

    // Company is visible in active queries again
    const visibleAfterRestore = await request(app)
      .get(`/api/companies/${company._id}`)
      .set('Cookie', smACookie);
    expect(visibleAfterRestore.status).toBe(200);

    // Restoring an already-active company returns 409
    const repeatRestore = await request(app)
      .post(`/api/companies/${company._id}/restore`)
      .set('Cookie', smACookie)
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

    sessionSpy.mockRestore();
  });
});
