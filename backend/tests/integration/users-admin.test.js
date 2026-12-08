import bcrypt from 'bcrypt';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/db.js';
import { parseEnv } from '../../src/config/env.js';
import { Campaign } from '../../src/models/Campaign.js';
import { Company } from '../../src/models/Company.js';
import { Lead } from '../../src/models/Lead.js';
import { Notification } from '../../src/models/Notification.js';
import { Task } from '../../src/models/Task.js';
import { User } from '../../src/models/User.js';
import { AUTH_COOKIE_NAME } from '../../src/utils/authCookie.js';

const CRM_ORIGIN = 'http://localhost:5173';
const DEMO_ORIGIN = 'http://localhost:5500';
const JWT_SECRET = 'users-admin-integration-jwt-secret-1234';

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

  it('supports TASK-006 role change, disablement, deletion, compatibility matrix, socket disconnect, rollback, and last-Admin race safety', async () => {
    const mockSocket = { disconnectUserSockets: vi.fn().mockResolvedValue(undefined) };
    const app = buildApp({ socketService: mockSocket });
    const passwordHash = await bcrypt.hash('Password123!', 10);

    const [admin1, admin2, sm1, sm2, rep1, rep2, mm1, mm2, pendingUser] =
      await User.create([
        { name: 'Admin 1', email: 'a1@t.com', passwordHash, role: 'Admin', status: 'Active' },
        { name: 'Admin 2', email: 'a2@t.com', passwordHash, role: 'Admin', status: 'Active' },
        { name: 'SM 1', email: 'sm1@t.com', passwordHash, role: 'Sales Manager', status: 'Active' },
        { name: 'SM 2', email: 'sm2@t.com', passwordHash, role: 'Sales Manager', status: 'Active' },
        { name: 'Rep 1', email: 'rep1@t.com', passwordHash, role: 'Sales Representative', status: 'Active' },
        { name: 'Rep 2', email: 'rep2@t.com', passwordHash, role: 'Sales Representative', status: 'Active' },
        { name: 'MM 1', email: 'mm1@t.com', passwordHash, role: 'Marketing Manager', status: 'Active' },
        { name: 'MM 2', email: 'mm2@t.com', passwordHash, role: 'Marketing Manager', status: 'Active' },
        { name: 'Pend', email: 'pend@t.com', passwordHash, role: 'Sales Representative', status: 'Pending' },
      ]);

    rep1.managerId = sm1._id;
    rep2.managerId = sm2._id;
    await Promise.all([rep1.save(), rep2.save()]);

    const admin1Cookie = await loginCookie(app, 'a1@t.com');
    const sm1Cookie = await loginCookie(app, 'sm1@t.com');
    const rep1Cookie = await loginCookie(app, 'rep1@t.com');

    // Non-Admin receives 403 on all three endpoints
    for (const cookie of [sm1Cookie, rep1Cookie]) {
      expect(
        (
          await request(app)
            .patch(`/api/users/${rep1._id}/role`)
            .set(csrfHeaders())
            .set('Cookie', cookie)
            .send({ role: 'Sales Manager' })
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(`/api/users/${rep1._id}/status`)
            .set(csrfHeaders())
            .set('Cookie', cookie)
            .send({ status: 'Disabled' })
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .delete(`/api/users/${rep1._id}`)
            .set(csrfHeaders())
            .set('Cookie', cookie)
            .send({ replacementUserId: rep2._id.toString() })
        ).status
      ).toBe(403);
    }

    // Invalid ObjectId / unknown fields -> 422
    expect(
      (
        await request(app)
          .patch('/api/users/not-oid/role')
          .set(csrfHeaders())
          .set('Cookie', admin1Cookie)
          .send({ role: 'Sales Manager' })
      ).status
    ).toBe(422);
    expect(
      (
        await request(app)
          .patch(`/api/users/${mm1._id}/status`)
          .set(csrfHeaders())
          .set('Cookie', admin1Cookie)
          .send({ status: 'Disabled', extra: true })
      ).status
    ).toBe(422);

    // Seed dependent records for sm1 (has direct report rep1) & mm1
    const coSm1 = await Company.create({
      name: 'SM1 Co',
      ownerId: sm1._id,
      archivedBy: sm1._id,
    });
    const leadSm1 = await Lead.create({
      title: 'SM1 Lead',
      companyId: coSm1._id,
      assignedTo: sm1._id,
      createdBy: sm1._id,
      notes: [{ body: 'Historical note', authorId: sm1._id }],
    });
    const taskSm1 = await Task.create({
      title: 'SM1 Task',
      companyId: coSm1._id,
      assignedTo: sm1._id,
      createdBy: sm1._id,
      dueAt: new Date('2026-12-20T10:00:00Z'),
    });
    const campSm1 = await Campaign.create({
      name: 'SM1 Camp',
      status: 'Draft',
      createdBy: sm1._id,
      startAt: new Date('2026-12-01T00:00:00Z'),
      endAt: new Date('2026-12-31T23:59:59Z'),
      targetMetric: 'enquiries',
      targetValue: 5,
    });
    await Notification.create({
      recipientId: sm1._id,
      type: 'lead_assigned',
      title: 'SM1 Notif',
      message: 'Should be deleted on user delete',
    });

    // Missing replacementUserId when dependencies exist -> 409 REPLACEMENT_REQUIRED
    const missingReplRole = await request(app)
      .patch(`/api/users/${sm1._id}/role`)
      .set(csrfHeaders())
      .set('Cookie', admin1Cookie)
      .send({ role: 'Admin' });
    expect(missingReplRole.status).toBe(409);
    expect(missingReplRole.body.error.code).toBe('REPLACEMENT_REQUIRED');

    // SM with direct reports CANNOT use Admin as replacementUserId -> 409 CONFLICT
    const adminReplForSmWithReports = await request(app)
      .patch(`/api/users/${sm1._id}/role`)
      .set(csrfHeaders())
      .set('Cookie', admin1Cookie)
      .send({ role: 'Admin', replacementUserId: admin2._id.toString() });
    expect(adminReplForSmWithReports.status).toBe(409);

    // Incompatible replacement (MM cannot replace SM, Pending cannot replace anyone) -> 409
    expect(
      (
        await request(app)
          .patch(`/api/users/${sm1._id}/role`)
          .set(csrfHeaders())
          .set('Cookie', admin1Cookie)
          .send({ role: 'Admin', replacementUserId: mm1._id.toString() })
      ).status
    ).toBe(409);
    expect(
      (
        await request(app)
          .patch(`/api/users/${rep1._id}/role`)
          .set(csrfHeaders())
          .set('Cookie', admin1Cookie)
          .send({ role: 'Sales Manager', replacementUserId: pendingUser._id.toString() })
      ).status
    ).toBe(409);

    // Role change SM1 -> Sales Representative (requires managerId = sm2, replacementUserId = sm2 for direct report rep1 & records)
    const demoteSm1 = await request(app)
      .patch(`/api/users/${sm1._id}/role`)
      .set(csrfHeaders())
      .set('Cookie', admin1Cookie)
      .send({
        role: 'Sales Representative',
        managerId: sm2._id.toString(),
        replacementUserId: sm2._id.toString(),
      });
    expect(demoteSm1.status).toBe(200);
    expect(demoteSm1.body.data.user.role).toBe('Sales Representative');
    expect(demoteSm1.body.data.user.managerId).toBe(sm2._id.toString());
    expect(demoteSm1.body.data.reassignedCounts).toEqual({
      companies: 1,
      leads: 1,
      tasks: 1,
      directReports: 1,
    });
    expect(mockSocket.disconnectUserSockets).toHaveBeenCalledWith(sm1._id.toString());
    expect((await User.findById(rep1._id)).managerId.toString()).toBe(sm2._id.toString());

    // Disable mm1 (with 0 Company/Lead/Task dependencies) -> disconnects sockets and blocks login/me
    const disableMm1 = await request(app)
      .patch(`/api/users/${mm1._id}/status`)
      .set(csrfHeaders())
      .set('Cookie', admin1Cookie)
      .send({ status: 'Disabled', replacementUserId: mm2._id.toString() });
    expect(disableMm1.status).toBe(200);
    expect(disableMm1.body.data.user.status).toBe('Disabled');
    expect(disableMm1.body.data.reassignedCounts.companies).toBe(0);
    expect(mockSocket.disconnectUserSockets).toHaveBeenCalledWith(mm1._id.toString());

    // Disabled user cannot login
    const disabledLogin = await request(app)
      .post('/api/auth/login')
      .set(csrfHeaders())
      .send({ email: 'mm1@t.com', password: 'Password123!' });
    expect(disabledLogin.status).toBe(403);

    // Self-delete forbidden (409 SELF_DELETE_FORBIDDEN)
    const selfDel = await request(app)
      .delete(`/api/users/${admin1._id}`)
      .set(csrfHeaders())
      .set('Cookie', admin1Cookie)
      .send({ replacementUserId: admin2._id.toString() });
    expect(selfDel.status).toBe(409);
    expect(selfDel.body.error.code).toBe('SELF_DELETE_FORBIDDEN');

    // Transaction rollback test on delete: forced Notification.deleteMany failure preserves user, records, notifications, and does not disconnect
    mockSocket.disconnectUserSockets.mockClear();
    const notifSpy = vi
      .spyOn(Notification, 'deleteMany')
      .mockRejectedValueOnce(new Error('Forced notification cleanup failure'));
    const rollbackRes = await request(app)
      .delete(`/api/users/${sm1._id}`)
      .set(csrfHeaders())
      .set('Cookie', admin1Cookie)
      .send({ replacementUserId: sm2._id.toString() });
    expect(rollbackRes.status).toBe(500);
    notifSpy.mockRestore();

    expect(await User.findById(sm1._id)).not.toBeNull();
    expect(await Notification.countDocuments({ recipientId: sm1._id })).toBe(1);
    expect(mockSocket.disconnectUserSockets).not.toHaveBeenCalled();

    // Successful delete of sm1 (notifications deleted, historical actor refs preserved, sockets disconnected)
    const deleteSm1 = await request(app)
      .delete(`/api/users/${sm1._id}`)
      .set(csrfHeaders())
      .set('Cookie', admin1Cookie)
      .send({ replacementUserId: sm2._id.toString() });
    expect(deleteSm1.status).toBe(200);
    expect(deleteSm1.body.data.deletedUserId).toBe(sm1._id.toString());
    expect(deleteSm1.body.data.replacementUserId).toBe(sm2._id.toString());
    expect(await User.findById(sm1._id)).toBeNull();
    expect(await Notification.countDocuments({ recipientId: sm1._id })).toBe(0);
    expect(mockSocket.disconnectUserSockets).toHaveBeenCalledWith(sm1._id.toString());

    // Historical references preserved
    expect((await Company.findById(coSm1._id)).archivedBy.toString()).toBe(sm1._id.toString());
    const reloadedLead = await Lead.findById(leadSm1._id);
    expect(reloadedLead.createdBy.toString()).toBe(sm1._id.toString());
    expect(reloadedLead.notes[0].authorId.toString()).toBe(sm1._id.toString());
    expect((await Task.findById(taskSm1._id)).createdBy.toString()).toBe(sm1._id.toString());
    expect((await Campaign.findById(campSm1._id)).createdBy.toString()).toBe(sm1._id.toString());

    // Repeat delete returns 404
    expect(
      (
        await request(app)
          .delete(`/api/users/${sm1._id}`)
          .set(csrfHeaders())
          .set('Cookie', admin1Cookie)
          .send({ replacementUserId: sm2._id.toString() })
      ).status
    ).toBe(404);

    // Concurrent last-Active-Admin race: admin1 tries to disable admin2 while admin1 tries to demote admin2/admin1 -> only one succeeds!
    const admin2Cookie = await loginCookie(app, 'a2@t.com');
    const [race1, race2] = await Promise.all([
      request(app)
        .patch(`/api/users/${admin2._id}/status`)
        .set(csrfHeaders())
        .set('Cookie', admin1Cookie)
        .send({ status: 'Disabled' }),
      request(app)
        .patch(`/api/users/${admin1._id}/role`)
        .set(csrfHeaders())
        .set('Cookie', admin2Cookie)
        .send({ role: 'Sales Manager' }),
    ]);
    const statuses = [race1.status, race2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);
    const failedRace = race1.status === 409 ? race1 : race2;
    expect(failedRace.body.error.code).toBe('LAST_ADMIN');
  });

  it('enforces dependent-field role constraints for replacements and serializes 3-Admin concurrent races', async () => {
    const app = buildApp();
    const passwordHash = await bcrypt.hash('Password123!', 10);

    const [adminA, adminB, adminC, smWithCo, smTasksOnly, smBackup] =
      await User.create([
        { name: 'Admin A', email: 'aa@t.com', passwordHash, role: 'Admin', status: 'Active' },
        { name: 'Admin B', email: 'ab@t.com', passwordHash, role: 'Admin', status: 'Active' },
        { name: 'Admin C', email: 'ac@t.com', passwordHash, role: 'Admin', status: 'Active' },
        { name: 'SM Co', email: 'smco@t.com', passwordHash, role: 'Sales Manager', status: 'Active' },
        { name: 'SM Tasks', email: 'smtasks@t.com', passwordHash, role: 'Sales Manager', status: 'Active' },
        { name: 'SM Backup', email: 'smbak@t.com', passwordHash, role: 'Sales Manager', status: 'Active' },
      ]);

    const adminACookie = await loginCookie(app, 'aa@t.com');
    const adminBCookie = await loginCookie(app, 'ab@t.com');

    // smWithCo owns a Company (no direct reports) -> Admin replacement must be rejected (409)
    const coOwnedBySm = await Company.create({ name: 'SM Owned Co', ownerId: smWithCo._id });
    const smCoAdminRepl = await request(app)
      .patch(`/api/users/${smWithCo._id}/status`)
      .set(csrfHeaders())
      .set('Cookie', adminACookie)
      .send({ status: 'Disabled', replacementUserId: adminB._id.toString() });
    expect(smCoAdminRepl.status).toBe(409);
    expect((await User.findById(smWithCo._id)).status).toBe('Active');
    expect((await Company.findById(coOwnedBySm._id)).ownerId.toString()).toBe(
      smWithCo._id.toString()
    );

    // Sales Manager with assigned Lead (no direct reports, no owned Company) -> Admin replacement rejected (409)
    const smLeadHolder = await User.create({
      name: 'SM Lead Holder',
      email: 'smlead@t.com',
      passwordHash,
      role: 'Sales Manager',
      status: 'Active',
    });
    const leadForSm = await Lead.create({
      title: 'SM Assigned Lead',
      companyId: coOwnedBySm._id,
      assignedTo: smLeadHolder._id,
      createdBy: adminA._id,
    });
    const smLeadAdminRepl = await request(app)
      .patch(`/api/users/${smLeadHolder._id}/status`)
      .set(csrfHeaders())
      .set('Cookie', adminACookie)
      .send({ status: 'Disabled', replacementUserId: adminB._id.toString() });
    expect(smLeadAdminRepl.status).toBe(409);
    expect((await User.findById(smLeadHolder._id)).status).toBe('Active');
    expect((await Lead.findById(leadForSm._id)).assignedTo.toString()).toBe(
      smLeadHolder._id.toString()
    );
    await Lead.deleteOne({ _id: leadForSm._id });

    // Admin with Company dependency cannot be deleted using an Admin replacement (409)
    const coOwnedByAdminC = await Company.create({ name: 'AdminC Co', ownerId: adminC._id });
    const adminWithCoDel = await request(app)
      .delete(`/api/users/${adminC._id}`)
      .set(csrfHeaders())
      .set('Cookie', adminACookie)
      .send({ replacementUserId: adminB._id.toString() });
    expect(adminWithCoDel.status).toBe(409);
    expect(await User.findById(adminC._id)).not.toBeNull();
    // Clean up coOwnedByAdminC before 3-Admin race
    await Company.deleteOne({ _id: coOwnedByAdminC._id });

    // smTasksOnly has ONLY a Task (no Companies, Leads, or direct reports) -> Admin replacement allowed (200)
    const taskForSm = await Task.create({
      title: 'SM Task Only',
      companyId: coOwnedBySm._id,
      assignedTo: smTasksOnly._id,
      createdBy: adminA._id,
      dueAt: new Date('2026-12-20T10:00:00Z'),
    });
    const smTasksAdminRepl = await request(app)
      .patch(`/api/users/${smTasksOnly._id}/role`)
      .set(csrfHeaders())
      .set('Cookie', adminACookie)
      .send({ role: 'Admin', replacementUserId: adminB._id.toString() });
    expect(smTasksAdminRepl.status).toBe(200);
    expect((await Task.findById(taskForSm._id)).assignedTo.toString()).toBe(
      adminB._id.toString()
    );
    // Clean up taskForSm so adminA, adminB, adminC have 0 dependencies before the 3-Admin race test
    await Task.deleteOne({ _id: taskForSm._id });
    await request(app)
      .patch(`/api/users/${smTasksOnly._id}/role`)
      .set(csrfHeaders())
      .set('Cookie', adminACookie)
      .send({ role: 'Sales Manager' });
    expect(smBackup._id).toBeDefined();

    // 3 Active Admins (adminA, adminB, adminC) race concurrently -> 2 succeed, 1 gets 409 LAST_ADMIN, 1 Active Admin remains!
    const [rA, rB, rC] = await Promise.all([
      request(app)
        .patch(`/api/users/${adminB._id}/status`)
        .set(csrfHeaders())
        .set('Cookie', adminACookie)
        .send({ status: 'Disabled' }),
      request(app)
        .patch(`/api/users/${adminC._id}/role`)
        .set(csrfHeaders())
        .set('Cookie', adminACookie)
        .send({ role: 'Sales Manager' }),
      request(app)
        .patch(`/api/users/${adminA._id}/status`)
        .set(csrfHeaders())
        .set('Cookie', adminBCookie)
        .send({ status: 'Disabled' }),
    ]);

    const raceStatuses = [rA.status, rB.status, rC.status].sort((a, b) => a - b);
    expect(raceStatuses).toEqual([200, 200, 409]);
    const rejected = [rA, rB, rC].find((r) => r.status === 409);
    expect(rejected.body.error.code).toBe('LAST_ADMIN');

    const remainingActiveAdmins = await User.countDocuments({
      role: 'Admin',
      status: 'Active',
    });
    expect(remainingActiveAdmins).toBe(1);
  });

  it('does not modify updatedAt on unrelated Active Admins during Admin lock', async () => {
    const app = buildApp();
    const passwordHash = await bcrypt.hash('Password123!', 10);

    const [admin1, admin2, admin3] = await User.create([
      { name: 'Lock Admin 1', email: 'la1@t.com', passwordHash, role: 'Admin', status: 'Active' },
      { name: 'Lock Admin 2', email: 'la2@t.com', passwordHash, role: 'Admin', status: 'Active' },
      { name: 'Lock Admin 3', email: 'la3@t.com', passwordHash, role: 'Admin', status: 'Active' },
    ]);

    const admin2Before = admin2.updatedAt.toISOString();
    const admin3Before = admin3.updatedAt.toISOString();

    await new Promise((resolve) => setTimeout(resolve, 25));

    const admin1Cookie = await loginCookie(app, 'la1@t.com');
    const disableRes = await request(app)
      .patch(`/api/users/${admin1._id}/status`)
      .set(csrfHeaders())
      .set('Cookie', admin1Cookie)
      .send({ status: 'Disabled' });
    expect(disableRes.status).toBe(200);

    const admin2After = (await User.findById(admin2._id)).updatedAt.toISOString();
    const admin3After = (await User.findById(admin3._id)).updatedAt.toISOString();
    expect(admin2After).toBe(admin2Before);
    expect(admin3After).toBe(admin3Before);
  });
});
