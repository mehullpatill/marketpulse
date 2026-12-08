import bcrypt from 'bcrypt';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/db.js';
import { parseEnv } from '../../src/config/env.js';
import { User } from '../../src/models/User.js';
import { AUTH_COOKIE_NAME } from '../../src/utils/authCookie.js';

const CRM_ORIGIN = 'http://localhost:5173';
const DEMO_ORIGIN = 'http://localhost:5500';
const JWT_SECRET = 'users-admin-integration-jwt-secret-1234';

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
      login: { windowMs: 60_000, max: 100 },
      register: { windowMs: 60_000, max: 100 },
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

describe('TASK-005 Admin user management endpoints integration', () => {
  let replSet;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    await connectDatabase(replSet.getUri());
    await User.init();
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (replSet) {
      await replSet.stop();
    }
  });

  beforeEach(async () => {
    await User.deleteMany({});
  });

  it('enforces Admin-only RBAC on all user-management endpoints', async () => {
    const app = buildApp();
    const passwordHash = await bcrypt.hash('Password123!', 10);

    const [manager, rep, marketing, pending] = await User.create([
      {
        name: 'Sales Manager',
        email: 'sm@example.com',
        passwordHash,
        role: 'Sales Manager',
        status: 'Active',
      },
      {
        name: 'Sales Rep',
        email: 'rep@example.com',
        passwordHash,
        role: 'Sales Representative',
        status: 'Active',
      },
      {
        name: 'Marketing Mgr',
        email: 'mm@example.com',
        passwordHash,
        role: 'Marketing Manager',
        status: 'Active',
      },
      {
        name: 'Pending User',
        email: 'pending@example.com',
        passwordHash,
        status: 'Pending',
      },
    ]);

    for (const nonAdminEmail of ['sm@example.com', 'rep@example.com', 'mm@example.com']) {
      const cookie = await loginCookie(app, nonAdminEmail);

      expect((await request(app).get('/api/users').set('Cookie', cookie)).status).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/users/${pending._id}/approve`)
            .set(csrfHeaders())
            .set('Cookie', cookie)
            .send({ role: 'Marketing Manager' })
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/users/${pending._id}/reject`)
            .set(csrfHeaders())
            .set('Cookie', cookie)
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(`/api/users/${rep._id}/manager`)
            .set(csrfHeaders())
            .set('Cookie', cookie)
            .send({ managerId: manager._id.toString() })
        ).status
      ).toBe(403);
    }
  });

  it('lists users across all statuses newest-first with filters, pagination, and zero passwordHash leakage', async () => {
    const app = buildApp();
    const passwordHash = await bcrypt.hash('Password123!', 10);

    await User.create([
      {
        name: 'Admin User',
        email: 'admin@example.com',
        passwordHash,
        role: 'Admin',
        status: 'Active',
        createdAt: new Date('2026-12-01T00:00:00Z'),
      },
      {
        name: 'Pending Rep',
        email: 'pending@example.com',
        passwordHash,
        role: 'Sales Representative',
        status: 'Pending',
        createdAt: new Date('2026-12-03T00:00:00Z'),
      },
      {
        name: 'Disabled MM',
        email: 'disabled@example.com',
        passwordHash,
        role: 'Marketing Manager',
        status: 'Disabled',
        createdAt: new Date('2026-12-02T00:00:00Z'),
      },
    ]);

    const adminCookie = await loginCookie(app, 'admin@example.com');

    const listAll = await request(app).get('/api/users').set('Cookie', adminCookie);
    expect(listAll.status).toBe(200);
    expect(listAll.body.data.items.map((u) => u.email)).toEqual([
      'pending@example.com',
      'disabled@example.com',
      'admin@example.com',
    ]);
    expect(listAll.body.meta.pagination).toEqual({
      page: 1,
      pageSize: 20,
      totalItems: 3,
      totalPages: 1,
    });
    for (const item of listAll.body.data.items) {
      expect(item.passwordHash).toBeUndefined();
    }

    const filtered = await request(app)
      .get('/api/users?status=Pending&q=pend')
      .set('Cookie', adminCookie);
    expect(filtered.status).toBe(200);
    expect(filtered.body.data.items).toHaveLength(1);
    expect(filtered.body.data.items[0].email).toBe('pending@example.com');

    const badSort = await request(app)
      .get('/api/users?sortBy=passwordHash')
      .set('Cookie', adminCookie);
    expect(badSort.status).toBe(422);
    expect(badSort.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('approves Pending users with role & Sales Manager invariants and rejects only Pending users', async () => {
    const app = buildApp();
    const passwordHash = await bcrypt.hash('Password123!', 10);

    const [admin, activeManager, inactiveManager, pendingRep, pendingMm, pendingToReject] =
      await User.create([
        {
          name: 'Admin',
          email: 'admin@example.com',
          passwordHash,
          role: 'Admin',
          status: 'Active',
        },
        {
          name: 'Active SM',
          email: 'sm1@example.com',
          passwordHash,
          role: 'Sales Manager',
          status: 'Active',
        },
        {
          name: 'Pending SM',
          email: 'sm2@example.com',
          passwordHash,
          role: 'Sales Manager',
          status: 'Pending',
        },
        {
          name: 'Pending Rep',
          email: 'rep1@example.com',
          passwordHash,
          status: 'Pending',
        },
        {
          name: 'Pending MM',
          email: 'mm1@example.com',
          passwordHash,
          status: 'Pending',
        },
        {
          name: 'Pending Reject',
          email: 'reject1@example.com',
          passwordHash,
          status: 'Pending',
        },
      ]);

    const adminCookie = await loginCookie(app, 'admin@example.com');

    // Missing managerId for Sales Rep -> 422
    const missingManager = await request(app)
      .post(`/api/users/${pendingRep._id}/approve`)
      .set(csrfHeaders())
      .set('Cookie', adminCookie)
      .send({ role: 'Sales Representative' });
    expect(missingManager.status).toBe(422);

    // Providing managerId for non-Sales-Rep -> 422
    const unexpectedManager = await request(app)
      .post(`/api/users/${pendingMm._id}/approve`)
      .set(csrfHeaders())
      .set('Cookie', adminCookie)
      .send({ role: 'Marketing Manager', managerId: activeManager._id.toString() });
    expect(unexpectedManager.status).toBe(422);

    // Non-Active Sales Manager -> 409 CONFLICT
    const inactiveMgrRes = await request(app)
      .post(`/api/users/${pendingRep._id}/approve`)
      .set(csrfHeaders())
      .set('Cookie', adminCookie)
      .send({ role: 'Sales Representative', managerId: inactiveManager._id.toString() });
    expect(inactiveMgrRes.status).toBe(409);

    // Admin cannot serve as managerId -> 409 CONFLICT
    const adminAsMgrRes = await request(app)
      .post(`/api/users/${pendingRep._id}/approve`)
      .set(csrfHeaders())
      .set('Cookie', adminCookie)
      .send({ role: 'Sales Representative', managerId: admin._id.toString() });
    expect(adminAsMgrRes.status).toBe(409);

    // Approve Sales Rep with Active Sales Manager
    const approveRep = await request(app)
      .post(`/api/users/${pendingRep._id}/approve`)
      .set(csrfHeaders())
      .set('Cookie', adminCookie)
      .send({ role: 'Sales Representative', managerId: activeManager._id.toString() });
    expect(approveRep.status).toBe(200);
    expect(approveRep.body.data.user).toMatchObject({
      id: pendingRep._id.toString(),
      role: 'Sales Representative',
      status: 'Active',
      managerId: activeManager._id.toString(),
      approvedBy: admin._id.toString(),
    });
    expect(approveRep.body.data.user.approvedAt).toBeTruthy();

    // Approve Marketing Manager without managerId
    const approveMm = await request(app)
      .post(`/api/users/${pendingMm._id}/approve`)
      .set(csrfHeaders())
      .set('Cookie', adminCookie)
      .send({ role: 'Marketing Manager' });
    expect(approveMm.status).toBe(200);
    expect(approveMm.body.data.user).toMatchObject({
      role: 'Marketing Manager',
      status: 'Active',
      managerId: null,
    });

    // Cannot re-approve already Active user -> 409 CONFLICT
    const reApprove = await request(app)
      .post(`/api/users/${pendingMm._id}/approve`)
      .set(csrfHeaders())
      .set('Cookie', adminCookie)
      .send({ role: 'Marketing Manager' });
    expect(reApprove.status).toBe(409);

    // Reject Pending user succeeds; second reject fails with 409
    const rejectOk = await request(app)
      .post(`/api/users/${pendingToReject._id}/reject`)
      .set(csrfHeaders())
      .set('Cookie', adminCookie);
    expect(rejectOk.status).toBe(200);
    expect(rejectOk.body.data.user.status).toBe('Rejected');

    const rejectAgain = await request(app)
      .post(`/api/users/${pendingToReject._id}/reject`)
      .set(csrfHeaders())
      .set('Cookie', adminCookie);
    expect(rejectAgain.status).toBe(409);
  });

  it('updates Sales Representative managerId and blocks invalid targets or managers', async () => {
    const app = buildApp();
    const passwordHash = await bcrypt.hash('Password123!', 10);

    const [sm1, sm2, rep, mm] = await User.create([
      { name: 'Admin', email: 'admin@example.com', passwordHash, role: 'Admin', status: 'Active' },
      {
        name: 'SM 2',
        email: 'sm2@example.com',
        passwordHash,
        role: 'Sales Manager',
        status: 'Active',
      },
      {
        name: 'Rep',
        email: 'rep@example.com',
        passwordHash,
        role: 'Sales Representative',
        status: 'Active',
      },
      {
        name: 'MM',
        email: 'mm@example.com',
        passwordHash,
        role: 'Marketing Manager',
        status: 'Active',
      },
    ]);

    const adminCookie = await loginCookie(app, 'admin@example.com');

    // Non-Sales-Rep target -> 409 CONFLICT
    const nonRepTarget = await request(app)
      .patch(`/api/users/${mm._id}/manager`)
      .set(csrfHeaders())
      .set('Cookie', adminCookie)
      .send({ managerId: sm2._id.toString() });
    expect(nonRepTarget.status).toBe(409);

    // Admin is not Active Sales Manager -> 409 CONFLICT
    const invalidManager = await request(app)
      .patch(`/api/users/${rep._id}/manager`)
      .set(csrfHeaders())
      .set('Cookie', adminCookie)
      .send({ managerId: sm1._id.toString() });
    expect(invalidManager.status).toBe(409);

    const updated = await request(app)
      .patch(`/api/users/${rep._id}/manager`)
      .set(csrfHeaders())
      .set('Cookie', adminCookie)
      .send({ managerId: sm2._id.toString() });
    expect(updated.status).toBe(200);
    expect(updated.body.data.user.managerId).toBe(sm2._id.toString());

    const missingTarget = await request(app)
      .patch('/api/users/507f1f77bcf86cd799439099/manager')
      .set(csrfHeaders())
      .set('Cookie', adminCookie)
      .send({ managerId: sm2._id.toString() });
    expect(missingTarget.status).toBe(404);
  });
});
