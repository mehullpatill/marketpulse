import bcrypt from 'bcrypt';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/db.js';
import { parseEnv } from '../../src/config/env.js';
import { Activity } from '../../src/models/Activity.js';
import { Company } from '../../src/models/Company.js';
import { Contact } from '../../src/models/Contact.js';
import { User } from '../../src/models/User.js';

const CRM_ORIGIN = 'http://localhost:5173';
const JWT_SECRET = 'activities-integration-jwt-secret-1234';

function buildApp() {
  const config = parseEnv({
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/marketpulse_test',
    JWT_SECRET,
    JWT_EXPIRES_IN: '1h',
    APP_TIMEZONE: 'Asia/Kolkata',
    CRM_ORIGIN,
    TRUST_PROXY: '0',
  });
  return createApp(config);
}

describe('§B4 Activities list & visitor timeline integration', () => {
  let replSet;
  let passwordHash;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    await connectDatabase(replSet.getUri());
    await Promise.all([User.init(), Company.init(), Contact.init(), Activity.init()]);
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
      User.deleteMany({}),
      Company.deleteMany({}),
      Contact.deleteMany({}),
      Activity.deleteMany({}),
    ]);
  });

  async function loginAs(app, email) {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', CRM_ORIGIN)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email, password: 'Password123!' });
    expect(res.status).toBe(200);
    return res.headers['set-cookie'];
  }

  it('enforces §B4 role scopes, archived-company exclusion, includeAnonymous Admin gate, and filters', async () => {
    const app = buildApp();

    const [admin, smA, smB, mm] = await User.create([
      {
        name: 'Admin User',
        email: 'admin@example.com',
        passwordHash,
        role: 'Admin',
        status: 'Active',
      },
      {
        name: 'Manager A',
        email: 'sma@example.com',
        passwordHash,
        role: 'Sales Manager',
        status: 'Active',
      },
      {
        name: 'Manager B',
        email: 'smb@example.com',
        passwordHash,
        role: 'Sales Manager',
        status: 'Active',
      },
      {
        name: 'Marketing User',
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

    const [compA1, compB1, compArchived] = await Company.create([
      { name: 'Alpha Team Co', ownerId: repA1._id, domain: 'alpha.test' },
      { name: 'Beta Team Co', ownerId: repB1._id, domain: 'beta.test' },
      {
        name: 'Archived Co',
        ownerId: admin._id,
        domain: 'archived.test',
        archivedAt: new Date(),
        purgeEligibleAt: new Date(Date.now() + 86_400_000),
      },
    ]);

    const contactA = await Contact.create({
      companyId: compA1._id,
      firstName: 'Alice',
      email: 'alice@alpha.test',
      visitorId: 'vis-a',
    });

    await Activity.create([
      {
        companyId: compA1._id,
        contactId: contactA._id,
        visitorId: 'vis-a',
        eventType: 'pricing_page_visit',
        page: '/pricing',
        occurredAt: new Date('2026-12-08T10:00:00Z'),
        idempotencyKey: 'act-a1',
        scorePoints: 20,
        scoreApplied: true,
        requestHash: 'h1',
      },
      {
        companyId: compA1._id,
        contactId: contactA._id,
        visitorId: 'vis-a',
        eventType: 'repeat_visit',
        page: '/pricing',
        occurredAt: new Date('2026-12-08T11:00:00Z'),
        idempotencyKey: 'act-a2',
        scorePoints: 0,
        scoreApplied: false,
        requestHash: 'h2',
      },
      {
        companyId: compB1._id,
        visitorId: 'vis-b',
        eventType: 'homepage_visit',
        page: '/',
        occurredAt: new Date('2026-12-08T12:00:00Z'),
        idempotencyKey: 'act-b1',
        scorePoints: 5,
        scoreApplied: true,
        requestHash: 'h3',
      },
      {
        companyId: compArchived._id,
        visitorId: 'vis-arch',
        eventType: 'product_page_visit',
        page: '/product',
        occurredAt: new Date('2026-12-08T13:00:00Z'),
        idempotencyKey: 'act-arch',
        scorePoints: 10,
        scoreApplied: true,
        requestHash: 'h4',
      },
      {
        visitorId: 'vis-anon',
        eventType: 'brochure_download',
        page: '/brochure',
        occurredAt: new Date('2026-12-08T14:00:00Z'),
        idempotencyKey: 'act-anon',
        scorePoints: 0,
        scoreApplied: false,
        requestHash: 'h5',
      },
    ]);

    const adminCookie = await loginAs(app, 'admin@example.com');
    const smACookie = await loginAs(app, 'sma@example.com');
    const repA1Cookie = await loginAs(app, 'repa1@example.com');
    const mmCookie = await loginAs(app, 'mm@example.com');

    // Marketing Manager denied (403)
    const mmRes = await request(app).get('/api/activities').set('Cookie', mmCookie);
    expect(mmRes.status).toBe(403);

    // Admin sees all active-company activities (excludes archived & anonymous by default)
    const adminDefault = await request(app).get('/api/activities').set('Cookie', adminCookie);
    expect(adminDefault.status).toBe(200);
    expect(adminDefault.body.data.items.map((a) => a.visitorId)).toEqual([
      'vis-b',
      'vis-a',
      'vis-a',
    ]);

    // Admin with includeAnonymous=true also sees anonymous unlinked event
    const adminAnon = await request(app)
      .get('/api/activities?includeAnonymous=true')
      .set('Cookie', adminCookie);
    expect(adminAnon.status).toBe(200);
    expect(adminAnon.body.data.items.map((a) => a.visitorId)).toEqual([
      'vis-anon',
      'vis-b',
      'vis-a',
      'vis-a',
    ]);

    // Non-Admin passing includeAnonymous=true -> 403
    const smAnon = await request(app)
      .get('/api/activities?includeAnonymous=true')
      .set('Cookie', smACookie);
    expect(smAnon.status).toBe(403);

    // Rep A1 sees only Alpha Team Co (repeat_visit included with scorePoints: 0)
    const repRes = await request(app).get('/api/activities').set('Cookie', repA1Cookie);
    expect(repRes.status).toBe(200);
    expect(repRes.body.data.items).toHaveLength(2);
    expect(repRes.body.data.items[0].eventType).toBe('repeat_visit');
    expect(repRes.body.data.items[0].scorePoints).toBe(0);

    // Rep A1 filtering by out-of-scope or archived companyId -> 404
    const repOutOfScope = await request(app)
      .get(`/api/activities?companyId=${compB1._id.toString()}`)
      .set('Cookie', repA1Cookie);
    expect(repOutOfScope.status).toBe(404);

    const adminArchived = await request(app)
      .get(`/api/activities?companyId=${compArchived._id.toString()}`)
      .set('Cookie', adminCookie);
    expect(adminArchived.status).toBe(404);

    // Filter by companyId + eventType works cleanly for Manager A
    const smFiltered = await request(app)
      .get(`/api/activities?companyId=${compA1._id.toString()}&eventType=pricing_page_visit`)
      .set('Cookie', smACookie);
    expect(smFiltered.status).toBe(200);
    expect(smFiltered.body.data.items).toHaveLength(1);
    expect(smFiltered.body.data.items[0].scorePoints).toBe(20);
  });
});
