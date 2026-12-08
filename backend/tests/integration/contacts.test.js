import bcrypt from 'bcrypt';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/db.js';
import { parseEnv } from '../../src/config/env.js';
import { Activity } from '../../src/models/Activity.js';
import { Company } from '../../src/models/Company.js';
import { Contact } from '../../src/models/Contact.js';
import { Lead } from '../../src/models/Lead.js';
import { User } from '../../src/models/User.js';
import { getAccessibleActiveCompanyIds } from '../../src/services/companyService.js';
import { AUTH_COOKIE_NAME } from '../../src/utils/authCookie.js';

const CRM_ORIGIN = 'http://localhost:5173';
const DEMO_ORIGIN = 'http://localhost:5500';
const JWT_SECRET = 'contacts-integration-jwt-secret-1234';

function buildApp() {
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

describe('TASK-008 Contacts CRUD, active-company scope, and indexes integration', () => {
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
  });

  async function seedActors() {
    const [admin, smA, smB, marketing] = await User.create([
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
    ]);

    const [repA1, repB1] = await User.create([
      {
        name: 'Rep A1',
        email: 'repa1@example.com',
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

    return { admin, smA, smB, marketing, repA1, repB1 };
  }

  it('creates exact §2.3 Contact indexes, allows duplicate emails, and enforces unique partial visitorId index', async () => {
    const indexes = await Contact.collection.indexes();
    const indexDefs = indexes.map((idx) => ({
      key: idx.key,
      unique: Boolean(idx.unique),
      partialFilterExpression: idx.partialFilterExpression || null,
    }));

    expect(indexDefs).toContainEqual({
      key: { companyId: 1, lastName: 1, firstName: 1 },
      unique: false,
      partialFilterExpression: null,
    });
    expect(indexDefs).toContainEqual({
      key: { visitorId: 1 },
      unique: true,
      partialFilterExpression: { visitorId: { $type: 'string' } },
    });
    expect(indexDefs).toContainEqual({
      key: { email: 1 },
      unique: false,
      partialFilterExpression: null,
    });

    const company = await Company.create({ name: 'Acme Co' });

    // Multiple contacts without visitorId and with identical emails succeed
    const [c1, c2] = await Contact.create([
      { companyId: company._id, firstName: 'Ananya', email: 'shared@acme.com' },
      { companyId: company._id, firstName: 'Rohan', email: 'shared@acme.com' },
    ]);
    expect(c1.email).toBe('shared@acme.com');
    expect(c2.email).toBe('shared@acme.com');

    // Duplicate string visitorId is rejected by partial unique index (11000)
    await Contact.create({
      companyId: company._id,
      firstName: 'VisitorOne',
      visitorId: 'vis-unique-1',
    });

    let duplicateErr = null;
    try {
      await Contact.create({
        companyId: company._id,
        firstName: 'VisitorTwo',
        visitorId: 'vis-unique-1',
      });
    } catch (err) {
      duplicateErr = err;
    }
    expect(duplicateErr).not.toBeNull();
    expect(duplicateErr.code).toBe(11000);
  });

  it('resolves active accessible companies consistently via shared getAccessibleActiveCompanyIds helper', async () => {
    const { admin, smA, marketing, repA1, repB1 } = await seedActors();

    const [smACo, repA1Co, poolCo, repB1Co, archivedRepA1Co] = await Company.create([
      { name: 'SM A Owned', ownerId: smA._id },
      { name: 'Rep A1 Owned', ownerId: repA1._id },
      { name: 'Unassigned Pool' },
      { name: 'Rep B1 Owned', ownerId: repB1._id },
      {
        name: 'Archived Rep A1 Co',
        ownerId: repA1._id,
        archivedAt: new Date('2026-12-01T00:00:00Z'),
        archivedBy: admin._id,
        purgeEligibleAt: new Date('2026-12-31T00:00:00Z'),
      },
    ]);

    const adminIds = (await getAccessibleActiveCompanyIds(admin)).map(String);
    expect(adminIds.sort()).toEqual(
      [smACo._id, repA1Co._id, poolCo._id, repB1Co._id].map(String).sort()
    );

    const mmIds = (await getAccessibleActiveCompanyIds(marketing)).map(String);
    expect(mmIds.sort()).toEqual(adminIds.sort());

    const smAIds = (await getAccessibleActiveCompanyIds(smA)).map(String);
    expect(smAIds.sort()).toEqual([smACo._id, repA1Co._id, poolCo._id].map(String).sort());

    const repA1Ids = (await getAccessibleActiveCompanyIds(repA1)).map(String);
    expect(repA1Ids).toEqual([repA1Co._id.toString()]);

    // Archived company never returned even when requested explicitly
    expect(await getAccessibleActiveCompanyIds(admin, archivedRepA1Co._id)).toEqual([]);
    expect(await getAccessibleActiveCompanyIds(repA1, poolCo._id)).toEqual([]);
  });

  it('supports CRUD, duplicate email, search, sorting, pagination, and rejects unknown or immutable fields', async () => {
    const app = buildApp();
    const { admin, repA1, repB1 } = await seedActors();
    const adminCookie = await loginCookie(app, admin.email);
    const repA1Cookie = await loginCookie(app, repA1.email);

    const companyA = await Company.create({ name: 'Company A', ownerId: repA1._id });
    const companyB = await Company.create({ name: 'Company B', ownerId: repB1._id });

    // Create two contacts with duplicate email cleanly
    const res1 = await request(app)
      .post('/api/contacts')
      .set('Cookie', repA1Cookie)
      .set(csrfHeaders())
      .send({
        companyId: companyA._id.toString(),
        firstName: ' Kavya ',
        lastName: ' Iyer ',
        email: ' Team@CompanyA.IN ',
        phone: '+91 (22) 6000-1111',
        jobTitle: 'Director (Ops.)',
      });
    expect(res1.status).toBe(201);
    const contact1 = res1.body.data.contact;
    expect(contact1.email).toBe('team@companya.in');
    expect(contact1.phone).toBe('+912260001111');
    expect(contact1.visitorId).toBeNull();

    const res2 = await request(app)
      .post('/api/contacts')
      .set('Cookie', repA1Cookie)
      .set(csrfHeaders())
      .send({
        companyId: companyA._id.toString(),
        firstName: 'Arjun',
        lastName: 'Verma',
        email: 'team@companya.in',
        phone: '+1 415 555 2671',
        jobTitle: 'Buyer',
      });
    expect(res2.status).toBe(201);

    const contactB = await Contact.create({
      companyId: companyB._id,
      firstName: 'Beta',
      lastName: 'Lead',
      email: 'beta@companyb.in',
    });

    // Validation rejections: visitorId, companyId change, unknown key, invalid email/phone, Mongo operator
    expect(
      (
        await request(app)
          .post('/api/contacts')
          .set('Cookie', adminCookie)
          .set(csrfHeaders())
          .send({
            companyId: companyA._id.toString(),
            firstName: 'Blocked',
            visitorId: 'vis-manual',
          })
      ).status
    ).toBe(422);
    expect(
      (
        await request(app)
          .post('/api/contacts')
          .set('Cookie', adminCookie)
          .set(csrfHeaders())
          .send({
            companyId: companyA._id.toString(),
            firstName: 'Blocked',
            extraProp: 'x',
          })
      ).status
    ).toBe(422);
    expect(
      (
        await request(app)
          .patch(`/api/contacts/${contact1.id}`)
          .set('Cookie', repA1Cookie)
          .set(csrfHeaders())
          .send({ companyId: companyB._id.toString() })
      ).status
    ).toBe(422);
    expect(
      (
        await request(app)
          .patch(`/api/contacts/${contact1.id}`)
          .set('Cookie', repA1Cookie)
          .set(csrfHeaders())
          .send({ visitorId: 'vis-manual' })
      ).status
    ).toBe(422);
    expect(
      (
        await request(app)
          .patch(`/api/contacts/${contact1.id}`)
          .set('Cookie', repA1Cookie)
          .set(csrfHeaders())
          .send({ phone: 'bad-phone' })
      ).status
    ).toBe(422);
    expect(
      (
        await request(app)
          .post('/api/contacts')
          .set('Cookie', adminCookie)
          .set(csrfHeaders())
          .send({ companyId: companyA._id.toString(), firstName: { $gt: '' } })
      ).status
    ).toBe(422);

    // Detail + Update success
    const detailRes = await request(app)
      .get(`/api/contacts/${contact1.id}`)
      .set('Cookie', repA1Cookie);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.contact.firstName).toBe('Kavya');

    const updateRes = await request(app)
      .patch(`/api/contacts/${contact1.id}`)
      .set('Cookie', repA1Cookie)
      .set(csrfHeaders())
      .send({ firstName: 'Kavya S', phone: null });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.contact.firstName).toBe('Kavya S');
    expect(updateRes.body.data.contact.phone).toBeNull();

    // List pagination, sorting, regex-escaped search, and companyId filter (Admin sees all 3 across companies)
    const sortedRes = await request(app)
      .get('/api/contacts?sortBy=firstName&sortOrder=asc&page=1&pageSize=2')
      .set('Cookie', adminCookie);
    expect(sortedRes.status).toBe(200);
    expect(sortedRes.body.data.items.map((c) => c.firstName)).toEqual(['Arjun', 'Beta']);
    expect(sortedRes.body.meta.pagination).toEqual({
      page: 1,
      pageSize: 2,
      totalItems: 3,
      totalPages: 2,
    });

    const filteredRes = await request(app)
      .get(`/api/contacts?companyId=${companyA._id}&q=(Ops.)`)
      .set('Cookie', adminCookie);
    expect(filteredRes.status).toBe(200);
    expect(filteredRes.body.data.items.map((c) => c.id)).toEqual([contact1.id]);

    // Rep cannot filter by out-of-scope companyId -> 404
    const outOfScopeFilter = await request(app)
      .get(`/api/contacts?companyId=${companyB._id}`)
      .set('Cookie', repA1Cookie);
    expect(outOfScopeFilter.status).toBe(404);
    expect(contactB._id).toBeDefined();
  });

  it('hides archived-company contacts from list/detail and rejects create/update against archived or out-of-scope companies', async () => {
    const app = buildApp();
    const { admin, smA, repA1, repB1 } = await seedActors();
    const adminCookie = await loginCookie(app, admin.email);
    const smACookie = await loginCookie(app, smA.email);
    const repA1Cookie = await loginCookie(app, repA1.email);

    const activeRepACo = await Company.create({ name: 'Active Rep A Co', ownerId: repA1._id });
    const poolCo = await Company.create({ name: 'Pool Co' });
    const repBCo = await Company.create({ name: 'Rep B Co', ownerId: repB1._id });
    const archivedCo = await Company.create({
      name: 'Archived Co',
      ownerId: repA1._id,
      archivedAt: new Date('2026-12-01T00:00:00Z'),
      archivedBy: admin._id,
      purgeEligibleAt: new Date('2026-12-31T00:00:00Z'),
    });

    const visibleContact = await Contact.create({
      companyId: activeRepACo._id,
      firstName: 'Visible',
    });
    const poolContact = await Contact.create({
      companyId: poolCo._id,
      firstName: 'PoolMember',
    });
    const repBContact = await Contact.create({
      companyId: repBCo._id,
      firstName: 'TeamBMember',
    });
    const archivedContact = await Contact.create({
      companyId: archivedCo._id,
      firstName: 'HiddenByArchive',
    });

    // Archived company contact excluded from list, companyId filter, detail, create, update even for Admin
    const adminList = await request(app).get('/api/contacts').set('Cookie', adminCookie);
    expect(adminList.status).toBe(200);
    expect(adminList.body.data.items.map((c) => c.id)).not.toContain(archivedContact._id.toString());

    expect(
      (await request(app).get(`/api/contacts?companyId=${archivedCo._id}`).set('Cookie', adminCookie)).status
    ).toBe(404);
    expect(
      (await request(app).get(`/api/contacts/${archivedContact._id}`).set('Cookie', adminCookie)).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .post('/api/contacts')
          .set('Cookie', adminCookie)
          .set(csrfHeaders())
          .send({ companyId: archivedCo._id.toString(), firstName: 'CannotCreate' })
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/contacts/${archivedContact._id}`)
          .set('Cookie', adminCookie)
          .set(csrfHeaders())
          .send({ firstName: 'CannotUpdate' })
      ).status
    ).toBe(404);

    // Sales Manager (T+P): sees RepA + pool, not Team B or archived
    const smList = await request(app).get('/api/contacts').set('Cookie', smACookie);
    expect(smList.status).toBe(200);
    expect(smList.body.data.items.map((c) => c.id).sort()).toEqual(
      [visibleContact._id, poolContact._id].map(String).sort()
    );
    expect(
      (await request(app).get(`/api/contacts/${repBContact._id}`).set('Cookie', smACookie)).status
    ).toBe(404);

    // Sales Rep (O): sees only own companies; pool/Team B/archived return 404 on create/read/update
    const repList = await request(app).get('/api/contacts').set('Cookie', repA1Cookie);
    expect(repList.status).toBe(200);
    expect(repList.body.data.items.map((c) => c.id)).toEqual([visibleContact._id.toString()]);

    expect(
      (await request(app).get(`/api/contacts/${poolContact._id}`).set('Cookie', repA1Cookie)).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .post('/api/contacts')
          .set('Cookie', repA1Cookie)
          .set(csrfHeaders())
          .send({ companyId: poolCo._id.toString(), firstName: 'RepPoolBlocked' })
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/contacts/${poolContact._id}`)
          .set('Cookie', repA1Cookie)
          .set(csrfHeaders())
          .send({ firstName: 'RepPoolBlocked' })
      ).status
    ).toBe(404);

    // Archiving activeRepACo hides visibleContact immediately; restoring shows it again
    await Company.updateOne(
      { _id: activeRepACo._id },
      {
        $set: {
          archivedAt: new Date('2026-12-02T00:00:00Z'),
          archivedBy: admin._id,
          purgeEligibleAt: new Date('2027-01-01T00:00:00Z'),
        },
      }
    );
    expect(
      (await request(app).get(`/api/contacts/${visibleContact._id}`).set('Cookie', repA1Cookie)).status
    ).toBe(404);
    expect(
      (await request(app).get('/api/contacts').set('Cookie', repA1Cookie)).body.data.items
    ).toEqual([]);

    await Company.updateOne(
      { _id: activeRepACo._id },
      { $set: { archivedAt: null, archivedBy: null, purgeEligibleAt: null } }
    );
    expect(
      (await request(app).get(`/api/contacts/${visibleContact._id}`).set('Cookie', repA1Cookie)).status
    ).toBe(200);
  });

  it('enforces Marketing Manager read-only access with companyIntent projection and omits DELETE route in TASK-008', async () => {
    const app = buildApp();
    const { admin, marketing, repA1 } = await seedActors();
    const adminCookie = await loginCookie(app, admin.email);
    const marketingCookie = await loginCookie(app, marketing.email);
    const repCookie = await loginCookie(app, repA1.email);

    const activeCo = await Company.create({
      name: 'High Intent Jewels',
      intentScore: 70,
      intentBreakdown: {
        homepageVisit: 1,
        productPageVisit: 1,
        pricingPageVisit: 1,
        brochureDownload: 1,
        contactFormSubmission: 1,
        repeatVisit: 4,
      },
    });
    const archivedCo = await Company.create({
      name: 'Archived Intent Co',
      intentScore: 80,
      archivedAt: new Date('2026-12-01T00:00:00Z'),
      archivedBy: admin._id,
      purgeEligibleAt: new Date('2026-12-31T00:00:00Z'),
    });

    const activeContact = await Contact.create({
      companyId: activeCo._id,
      firstName: 'Nisha',
      email: 'nisha@jewels.in',
    });
    await Contact.create({
      companyId: archivedCo._id,
      firstName: 'Hidden',
    });

    const mmListRes = await request(app)
      .get('/api/contacts')
      .set('Cookie', marketingCookie);
    expect(mmListRes.status).toBe(200);
    expect(mmListRes.body.data.items).toHaveLength(1);
    expect(mmListRes.body.data.items[0].companyIntent).toEqual({
      companyId: activeCo._id.toString(),
      name: 'High Intent Jewels',
      intentScore: 70,
      intentTier: 'High',
      intentBreakdown: {
        homepageVisit: 1,
        productPageVisit: 1,
        pricingPageVisit: 1,
        brochureDownload: 1,
        contactFormSubmission: 1,
        repeatVisit: 4,
      },
    });

    const mmDetailRes = await request(app)
      .get(`/api/contacts/${activeContact._id}`)
      .set('Cookie', marketingCookie);
    expect(mmDetailRes.status).toBe(200);
    expect(mmDetailRes.body.data.contact.companyIntent).toEqual(
      mmListRes.body.data.items[0].companyIntent
    );

    // Admin does not receive Marketing-specific companyIntent bloat unless requested by MM
    const adminDetailRes = await request(app)
      .get(`/api/contacts/${activeContact._id}`)
      .set('Cookie', adminCookie);
    expect(adminDetailRes.status).toBe(200);
    expect(adminDetailRes.body.data.contact.companyIntent).toBeUndefined();

    // Marketing Manager write operations rejected with 403 FORBIDDEN
    expect(
      (
        await request(app)
          .post('/api/contacts')
          .set('Cookie', marketingCookie)
          .set(csrfHeaders())
          .send({ companyId: activeCo._id.toString(), firstName: 'Blocked' })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/contacts/${activeContact._id}`)
          .set('Cookie', marketingCookie)
          .set(csrfHeaders())
          .send({ firstName: 'Blocked' })
      ).status
    ).toBe(403);

    // Contact deletion is allowed only for Admin and Sales Manager (TASK-019)
    expect(
      (
        await request(app)
          .delete(`/api/contacts/${activeContact._id}`)
          .set('Cookie', marketingCookie)
          .set(csrfHeaders())
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/contacts/${activeContact._id}`)
          .set('Cookie', repCookie)
          .set(csrfHeaders())
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/contacts/${activeContact._id}`)
          .set('Cookie', adminCookie)
          .set(csrfHeaders())
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .delete(`/api/contacts/${activeContact._id}`)
          .set('Cookie', adminCookie)
          .set(csrfHeaders())
      ).status
    ).toBe(404);
  });

  it('supports transactional Contact deletion with same-company Lead reassignment, Activity cleanup, scope enforcement, and rollback', async () => {
    const app = buildApp();
    const { admin, smA, repA1, repB1 } = await seedActors();
    const adminCookie = await loginCookie(app, admin.email);
    const smACookie = await loginCookie(app, smA.email);

    const coA = await Company.create({ name: 'Co A', ownerId: repA1._id });
    const coB = await Company.create({ name: 'Co B', ownerId: repB1._id });
    const coArch = await Company.create({
      name: 'Co Arch',
      ownerId: repA1._id,
      archivedAt: new Date('2026-12-01T00:00:00Z'),
    });

    const [c1, c2, cOtherCo, cArch] = await Contact.create([
      { companyId: coA._id, firstName: 'Primary', email: 'primary@coa.test' },
      { companyId: coA._id, firstName: 'Backup', email: 'backup@coa.test' },
      { companyId: coB._id, firstName: 'OtherCo', email: 'other@cob.test' },
      { companyId: coArch._id, firstName: 'ArchCo', email: 'arch@coarch.test' },
    ]);

    const lead1 = await Lead.create({
      title: 'Lead 1',
      companyId: coA._id,
      contactId: c1._id,
      assignedTo: repA1._id,
      createdBy: admin._id,
    });
    const lead2 = await Lead.create({
      title: 'Lead 2',
      companyId: coA._id,
      contactId: c1._id,
      assignedTo: repA1._id,
      createdBy: admin._id,
    });
    const activity1 = await Activity.create({
      companyId: coA._id,
      contactId: c1._id,
      visitorId: 'vis-del-1',
      sessionId: 'sess-del-1',
      eventType: 'contact_form_submission',
      url: 'https://demo.test/contact',
      occurredAt: new Date('2026-12-05T10:00:00Z'),
      idempotencyKey: 'del-act-1',
      requestHash: 'hash-del-1',
    });

    // Sales Manager cannot delete out-of-scope or archived-company contact -> 404
    expect(
      (
        await request(app)
          .delete(`/api/contacts/${cOtherCo._id}`)
          .set('Cookie', smACookie)
          .set(csrfHeaders())
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .delete(`/api/contacts/${cArch._id}`)
          .set('Cookie', smACookie)
          .set(csrfHeaders())
      ).status
    ).toBe(404);

    // Missing replacement when Leads reference Contact -> 409 REPLACEMENT_REQUIRED; no writes
    const missingRepRes = await request(app)
      .delete(`/api/contacts/${c1._id}`)
      .set('Cookie', smACookie)
      .set(csrfHeaders());
    expect(missingRepRes.status).toBe(409);
    expect(missingRepRes.body.error.code).toBe('REPLACEMENT_REQUIRED');

    // Self, cross-company, malformed, and unknown-key replacements rejected
    const selfRepRes = await request(app)
      .delete(`/api/contacts/${c1._id}`)
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({ replacementContactId: c1._id.toString() });
    expect(selfRepRes.status).toBe(409);

    const crossRepRes = await request(app)
      .delete(`/api/contacts/${c1._id}`)
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({ replacementContactId: cOtherCo._id.toString() });
    expect(crossRepRes.status).toBe(409);

    const malformedRepRes = await request(app)
      .delete(`/api/contacts/${c1._id}`)
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({ replacementContactId: 'bad-id' });
    expect(malformedRepRes.status).toBe(422);

    // Rollback test: if Contact.deleteOne fails inside transaction, Contact, Leads, and Activity stay unchanged
    const deleteSpy = vi
      .spyOn(Contact, 'deleteOne')
      .mockRejectedValueOnce(new Error('Forced delete failure'));
    const failRes = await request(app)
      .delete(`/api/contacts/${c1._id}`)
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({ replacementContactId: c2._id.toString() });
    expect(failRes.status).toBe(500);
    deleteSpy.mockRestore();

    expect(await Contact.findById(c1._id)).not.toBeNull();
    expect((await Lead.findById(lead1._id)).contactId.toString()).toBe(c1._id.toString());
    expect((await Activity.findById(activity1._id)).contactId.toString()).toBe(
      c1._id.toString()
    );

    // Successful Sales Manager deletion with same-company replacement c2
    const okRes = await request(app)
      .delete(`/api/contacts/${c1._id}`)
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({ replacementContactId: c2._id.toString() });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data).toEqual({
      deletedContactId: c1._id.toString(),
      replacementContactId: c2._id.toString(),
      reassignedLeadCount: 2,
    });

    expect(await Contact.findById(c1._id)).toBeNull();
    expect((await Lead.findById(lead1._id)).contactId.toString()).toBe(c2._id.toString());
    expect((await Lead.findById(lead2._id)).contactId.toString()).toBe(c2._id.toString());
    expect((await Activity.findById(activity1._id)).contactId).toBeNull();

    // Now c2 is the sole contact in coA with 2 Leads -> deleting c2 fails (no replacement available)
    const soleContactFail = await request(app)
      .delete(`/api/contacts/${c2._id}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders());
    expect(soleContactFail.status).toBe(409);
    expect(await Contact.findById(c2._id)).not.toBeNull();
  });
});
