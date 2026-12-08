import bcrypt from 'bcrypt';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/db.js';
import { parseEnv } from '../../src/config/env.js';
import { Company } from '../../src/models/Company.js';
import { Lead } from '../../src/models/Lead.js';
import { Task } from '../../src/models/Task.js';
import { User } from '../../src/models/User.js';
import { AUTH_COOKIE_NAME } from '../../src/utils/authCookie.js';

const CRM_ORIGIN = 'http://localhost:5173';
const DEMO_ORIGIN = 'http://localhost:5500';
const JWT_SECRET = 'tasks-integration-jwt-secret-1234';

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

describe('Tasks API integration (B7)', () => {
  let replSet;
  let passwordHash;
  let adminUser;
  let manager1;
  let manager2;
  let rep1; // direct report of manager1
  let rep2; // direct report of manager2
  let marketingUser;
  let pendingRep;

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
      Task.deleteMany({}),
      Lead.deleteMany({}),
      Company.deleteMany({}),
      User.deleteMany({}),
    ]);

    adminUser = await User.create({
      name: 'Admin',
      email: 'admin@test.com',
      passwordHash,
      role: 'Admin',
      status: 'Active',
    });
    manager1 = await User.create({
      name: 'Manager 1',
      email: 'mgr1@test.com',
      passwordHash,
      role: 'Sales Manager',
      status: 'Active',
    });
    manager2 = await User.create({
      name: 'Manager 2',
      email: 'mgr2@test.com',
      passwordHash,
      role: 'Sales Manager',
      status: 'Active',
    });
    rep1 = await User.create({
      name: 'Rep 1',
      email: 'rep1@test.com',
      passwordHash,
      role: 'Sales Representative',
      status: 'Active',
      managerId: manager1._id,
    });
    rep2 = await User.create({
      name: 'Rep 2',
      email: 'rep2@test.com',
      passwordHash,
      role: 'Sales Representative',
      status: 'Active',
      managerId: manager2._id,
    });
    marketingUser = await User.create({
      name: 'Marketing',
      email: 'mkt@test.com',
      passwordHash,
      role: 'Marketing Manager',
      status: 'Active',
    });
    pendingRep = await User.create({
      name: 'Pending Rep',
      email: 'pending@test.com',
      passwordHash,
      role: 'Sales Representative',
      status: 'Pending',
      managerId: manager1._id,
    });
  });

  it('denies Marketing Manager with 403 on all five task endpoints', async () => {
    const app = buildApp();
    const mktCookie = await loginCookie(app, marketingUser.email);
    const fakeId = new mongoose.Types.ObjectId().toString();

    const listRes = await request(app)
      .get('/api/tasks')
      .set('Cookie', mktCookie);
    expect(listRes.status).toBe(403);

    const createRes = await request(app)
      .post('/api/tasks')
      .set('Cookie', mktCookie)
      .set(csrfHeaders())
      .send({
        title: 'Test',
        companyId: fakeId,
        assignedTo: rep1._id.toString(),
        dueAt: '2026-12-20',
      });
    expect(createRes.status).toBe(403);

    const getRes = await request(app)
      .get(`/api/tasks/${fakeId}`)
      .set('Cookie', mktCookie);
    expect(getRes.status).toBe(403);

    const patchRes = await request(app)
      .patch(`/api/tasks/${fakeId}`)
      .set('Cookie', mktCookie)
      .set(csrfHeaders())
      .send({ title: 'Updated' });
    expect(patchRes.status).toBe(403);

    const delRes = await request(app)
      .delete(`/api/tasks/${fakeId}`)
      .set('Cookie', mktCookie)
      .set(csrfHeaders());
    expect(delRes.status).toBe(403);
  });

  it('enforces CRUD, same-company Lead validation, completion timestamps, and field rejections', async () => {
    const fixedNow = new Date('2026-12-10T10:00:00.000+05:30');
    const app = buildApp({ taskNowProvider: () => fixedNow });
    const adminCookie = await loginCookie(app, adminUser.email);

    const companyA = await Company.create({
      name: 'Acme A',
      domain: 'acme-a.com',
      ownerId: rep1._id,
    });
    const companyB = await Company.create({
      name: 'Acme B',
      domain: 'acme-b.com',
      ownerId: rep1._id,
    });
    const leadA = await Lead.create({
      title: 'Lead A',
      companyId: companyA._id,
      assignedTo: rep1._id,
      createdBy: adminUser._id,
    });
    const leadB = await Lead.create({
      title: 'Lead B',
      companyId: companyB._id,
      assignedTo: rep1._id,
      createdBy: adminUser._id,
    });

    // Reject cross-company Lead with 409
    const crossLeadRes = await request(app)
      .post('/api/tasks')
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({
        title: 'Cross lead task',
        companyId: companyA._id.toString(),
        leadId: leadB._id.toString(),
        assignedTo: rep1._id.toString(),
        dueAt: '2026-12-20T14:00:00.000+05:30',
      });
    expect(crossLeadRes.status).toBe(409);

    // Reject Overdue, createdBy, completedAt, unknown keys on create
    for (const badBody of [
      {
        title: 'Bad',
        companyId: companyA._id.toString(),
        assignedTo: rep1._id.toString(),
        dueAt: '2026-12-20',
        status: 'Overdue',
      },
      {
        title: 'Bad',
        companyId: companyA._id.toString(),
        assignedTo: rep1._id.toString(),
        dueAt: '2026-12-20',
        createdBy: adminUser._id.toString(),
      },
      {
        title: 'Bad',
        companyId: companyA._id.toString(),
        assignedTo: rep1._id.toString(),
        dueAt: '2026-12-20',
        completedAt: '2026-12-20T10:00:00Z',
      },
      {
        title: 'Bad',
        companyId: companyA._id.toString(),
        assignedTo: rep1._id.toString(),
        dueAt: '2026-12-20',
        unknownProp: true,
      },
    ]) {
      const badRes = await request(app)
        .post('/api/tasks')
        .set('Cookie', adminCookie)
        .set(csrfHeaders())
        .send(badBody);
      expect(badRes.status).toBe(422);
    }

    // Valid create with same-company Lead
    const createRes = await request(app)
      .post('/api/tasks')
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({
        title: 'Call Acme A',
        description: 'Review proposal',
        companyId: companyA._id.toString(),
        leadId: leadA._id.toString(),
        assignedTo: rep1._id.toString(),
        dueAt: '2026-12-20T14:00:00.000+05:30',
      });
    expect(createRes.status).toBe(201);
    const taskId = createRes.body.data.task.id;
    expect(createRes.body.data.task.persistedStatus).toBe('Pending');
    expect(createRes.body.data.task.displayStatus).toBe('Pending');
    expect(createRes.body.data.task.completedAt).toBeNull();

    // Reject immutable companyId on PATCH
    const companyPatchRes = await request(app)
      .patch(`/api/tasks/${taskId}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({ companyId: companyB._id.toString() });
    expect(companyPatchRes.status).toBe(422);

    // Complete task -> sets completedAt; clear leadId with null
    const completeRes = await request(app)
      .patch(`/api/tasks/${taskId}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({ status: 'Completed', leadId: null });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.task.persistedStatus).toBe('Completed');
    expect(completeRes.body.data.task.displayStatus).toBe('Completed');
    expect(completeRes.body.data.task.leadId).toBeNull();
    expect(completeRes.body.data.task.completedAt).toBe(fixedNow.toISOString());

    // Reopen task -> clears completedAt to null
    const reopenRes = await request(app)
      .patch(`/api/tasks/${taskId}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({ status: 'In Progress' });
    expect(reopenRes.status).toBe(200);
    expect(reopenRes.body.data.task.persistedStatus).toBe('In Progress');
    expect(reopenRes.body.data.task.completedAt).toBeNull();

    // Detail + Delete
    const getRes = await request(app)
      .get(`/api/tasks/${taskId}`)
      .set('Cookie', adminCookie);
    expect(getRes.status).toBe(200);

    const delRes = await request(app)
      .delete(`/api/tasks/${taskId}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders());
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.deletedTaskId).toBe(taskId);

    const missingRes = await request(app)
      .get(`/api/tasks/${taskId}`)
      .set('Cookie', adminCookie);
    expect(missingRes.status).toBe(404);
  });

  it('enforces Admin, Sales Manager, and Sales Representative scopes and assignment rules', async () => {
    const app = buildApp();
    const adminCookie = await loginCookie(app, adminUser.email);
    const mgr1Cookie = await loginCookie(app, manager1.email);
    const rep1Cookie = await loginCookie(app, rep1.email);

    const coRep1 = await Company.create({
      name: 'Rep1 Co',
      domain: 'rep1co.com',
      ownerId: rep1._id,
    });
    const coRep2 = await Company.create({
      name: 'Rep2 Co',
      domain: 'rep2co.com',
      ownerId: rep2._id,
    });

    // Admin cannot assign to Marketing Manager or Pending user (409)
    const mktAssign = await request(app)
      .post('/api/tasks')
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({
        title: 'Invalid Mkt',
        companyId: coRep1._id.toString(),
        assignedTo: marketingUser._id.toString(),
        dueAt: '2026-12-20',
      });
    expect(mktAssign.status).toBe(409);

    const pendingAssign = await request(app)
      .post('/api/tasks')
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({
        title: 'Invalid Pending',
        companyId: coRep1._id.toString(),
        assignedTo: pendingRep._id.toString(),
        dueAt: '2026-12-20',
      });
    expect(pendingAssign.status).toBe(409);

    // Sales Manager 1 can assign to self or rep1, NOT rep2 or manager2
    const mgrCreateRep1 = await request(app)
      .post('/api/tasks')
      .set('Cookie', mgr1Cookie)
      .set(csrfHeaders())
      .send({
        title: 'Mgr1 for Rep1',
        companyId: coRep1._id.toString(),
        assignedTo: rep1._id.toString(),
        dueAt: '2026-12-20',
      });
    expect(mgrCreateRep1.status).toBe(201);

    const mgrCreateMgr1 = await request(app)
      .post('/api/tasks')
      .set('Cookie', mgr1Cookie)
      .set(csrfHeaders())
      .send({
        title: 'Mgr1 Self',
        companyId: coRep1._id.toString(),
        assignedTo: manager1._id.toString(),
        dueAt: '2026-12-20',
      });
    expect(mgrCreateMgr1.status).toBe(201);

    const mgrCreateRep2 = await request(app)
      .post('/api/tasks')
      .set('Cookie', mgr1Cookie)
      .set(csrfHeaders())
      .send({
        title: 'Mgr1 Cross Rep2',
        companyId: coRep1._id.toString(),
        assignedTo: rep2._id.toString(),
        dueAt: '2026-12-20',
      });
    expect(mgrCreateRep2.status).toBe(409);

    // Admin creates task for rep2 on coRep2 (outside manager1's team)
    const adminRep2Task = await request(app)
      .post('/api/tasks')
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({
        title: 'Admin for Rep2',
        companyId: coRep2._id.toString(),
        assignedTo: rep2._id.toString(),
        dueAt: '2026-12-20',
      });
    expect(adminRep2Task.status).toBe(201);

    // Sales Rep 1 creates task: assignedTo is forced to rep1 even if another ID is passed
    const repCreate = await request(app)
      .post('/api/tasks')
      .set('Cookie', rep1Cookie)
      .set(csrfHeaders())
      .send({
        title: 'Rep1 Own Task',
        companyId: coRep1._id.toString(),
        assignedTo: manager1._id.toString(),
        dueAt: '2026-12-20',
      });
    expect(repCreate.status).toBe(201);
    expect(repCreate.body.data.task.assignedTo).toBe(rep1._id.toString());

    // Sales Rep 1 cannot reassign
    const repReassign = await request(app)
      .patch(`/api/tasks/${repCreate.body.data.task.id}`)
      .set('Cookie', rep1Cookie)
      .set(csrfHeaders())
      .send({ assignedTo: manager1._id.toString() });
    expect(repReassign.status).toBe(403);

    // Visibility checks:
    const adminList = await request(app).get('/api/tasks').set('Cookie', adminCookie);
    expect(adminList.body.data.items).toHaveLength(4);

    const mgr1List = await request(app).get('/api/tasks').set('Cookie', mgr1Cookie);
    expect(mgr1List.body.data.items).toHaveLength(3);
    expect(
      mgr1List.body.data.items.some((t) => t.title === 'Admin for Rep2')
    ).toBe(false);

    const rep1List = await request(app).get('/api/tasks').set('Cookie', rep1Cookie);
    expect(rep1List.body.data.items).toHaveLength(2);
    expect(
      rep1List.body.data.items.every((t) => t.assignedTo === rep1._id.toString())
    ).toBe(true);
  });

  it('hides archived-company tasks and handles APP_TIMEZONE Overdue filtering', async () => {
    // Set current time to 2026-12-16 00:05:00 IST (18:35 UTC on Dec 15)
    const nowIstDec16 = new Date('2026-12-15T18:35:00.000Z');
    const app = buildApp({ taskNowProvider: () => nowIstDec16 });
    const adminCookie = await loginCookie(app, adminUser.email);

    const activeCo = await Company.create({
      name: 'Active Co',
      domain: 'active.com',
      ownerId: rep1._id,
    });
    const archivedCo = await Company.create({
      name: 'Archived Co',
      domain: 'archived.com',
      ownerId: rep1._id,
      archivedAt: new Date('2026-12-01T00:00:00Z'),
    });

    // Cannot create on archived company
    const archivedCreate = await request(app)
      .post('/api/tasks')
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({
        title: 'Archived Co Task',
        companyId: archivedCo._id.toString(),
        assignedTo: rep1._id.toString(),
        dueAt: '2026-12-20',
      });
    expect(archivedCreate.status).toBe(404);

    // Seed an existing task on archivedCo to verify hiding
    const hiddenTask = await Task.create({
      title: 'Hidden Archived Task',
      companyId: archivedCo._id,
      assignedTo: rep1._id,
      createdBy: adminUser._id,
      status: 'Pending',
      dueAt: new Date('2026-12-10T10:00:00.000+05:30'),
    });

    const hiddenDetail = await request(app)
      .get(`/api/tasks/${hiddenTask._id}`)
      .set('Cookie', adminCookie);
    expect(hiddenDetail.status).toBe(404);

    // Overdue vs Today vs Completed on activeCo
    await Task.create([
      {
        title: 'Overdue Pending',
        companyId: activeCo._id,
        assignedTo: rep1._id,
        createdBy: adminUser._id,
        status: 'Pending',
        dueAt: new Date('2026-12-15T23:59:59.000+05:30'), // Dec 15 IST -> Overdue on Dec 16 IST
      },
      {
        title: 'Due Today IST',
        companyId: activeCo._id,
        assignedTo: rep1._id,
        createdBy: adminUser._id,
        status: 'In Progress',
        dueAt: new Date('2026-12-16T00:01:00.000+05:30'), // Dec 16 IST -> NOT overdue
      },
      {
        title: 'Past Completed',
        companyId: activeCo._id,
        assignedTo: rep1._id,
        createdBy: adminUser._id,
        status: 'Completed',
        dueAt: new Date('2026-12-10T10:00:00.000+05:30'),
        completedAt: new Date('2026-12-10T09:00:00.000Z'),
      },
    ]);

    const overdueRes = await request(app)
      .get('/api/tasks?status=Overdue')
      .set('Cookie', adminCookie);
    expect(overdueRes.status).toBe(200);
    expect(overdueRes.body.data.items).toHaveLength(1);
    expect(overdueRes.body.data.items[0].title).toBe('Overdue Pending');
    expect(overdueRes.body.data.items[0].persistedStatus).toBe('Pending');
    expect(overdueRes.body.data.items[0].displayStatus).toBe('Overdue');
    expect(overdueRes.body.data.items[0].isOverdue).toBe(true);

    const allRes = await request(app)
      .get('/api/tasks')
      .set('Cookie', adminCookie);
    expect(allRes.status).toBe(200);
    expect(allRes.body.data.items).toHaveLength(3);
    const completedItem = allRes.body.data.items.find(
      (t) => t.title === 'Past Completed'
    );
    expect(completedItem.displayStatus).toBe('Completed');
    expect(completedItem.isOverdue).toBe(false);
  });

  it('enforces Sales Representative Lead visibility on Task create and update while preserving Manager/Admin and 409 checks', async () => {
    const app = buildApp();
    const adminCookie = await loginCookie(app, adminUser.email);
    const mgr1Cookie = await loginCookie(app, manager1.email);
    const rep1Cookie = await loginCookie(app, rep1.email);

    const rep1Company = await Company.create({
      name: 'Rep1 Owned Co',
      domain: 'rep1owned.com',
      ownerId: rep1._id,
    });
    const otherCompany = await Company.create({
      name: 'Other Co',
      domain: 'otherco.com',
      ownerId: rep2._id,
    });

    const leadAssignedToRep1 = await Lead.create({
      title: 'Rep1 Lead',
      companyId: rep1Company._id,
      assignedTo: rep1._id,
      createdBy: adminUser._id,
    });
    const leadAssignedToRep2 = await Lead.create({
      title: 'Rep2 Lead on Rep1 Co',
      companyId: rep1Company._id,
      assignedTo: rep2._id,
      createdBy: adminUser._id,
    });
    const unassignedLead = await Lead.create({
      title: 'Unassigned Lead on Rep1 Co',
      companyId: rep1Company._id,
      assignedTo: null,
      createdBy: adminUser._id,
    });
    const crossCompanyLead = await Lead.create({
      title: 'Cross Company Rep1 Lead',
      companyId: otherCompany._id,
      assignedTo: rep1._id,
      createdBy: adminUser._id,
    });

    // Sales Rep can link own Lead on create
    const repCreateOwn = await request(app)
      .post('/api/tasks')
      .set('Cookie', rep1Cookie)
      .set(csrfHeaders())
      .send({
        title: 'Task with own Lead',
        companyId: rep1Company._id.toString(),
        leadId: leadAssignedToRep1._id.toString(),
        dueAt: '2026-12-20',
      });
    expect(repCreateOwn.status).toBe(201);
    const taskId = repCreateOwn.body.data.task.id;

    // Sales Rep cannot link another rep's Lead even on owned company -> 404
    const repCreateOther = await request(app)
      .post('/api/tasks')
      .set('Cookie', rep1Cookie)
      .set(csrfHeaders())
      .send({
        title: 'Task with Rep2 Lead',
        companyId: rep1Company._id.toString(),
        leadId: leadAssignedToRep2._id.toString(),
        dueAt: '2026-12-20',
      });
    expect(repCreateOther.status).toBe(404);

    // Sales Rep cannot link unassigned Lead on owned company -> 404
    const repCreateUnassigned = await request(app)
      .post('/api/tasks')
      .set('Cookie', rep1Cookie)
      .set(csrfHeaders())
      .send({
        title: 'Task with unassigned Lead',
        companyId: rep1Company._id.toString(),
        leadId: unassignedLead._id.toString(),
        dueAt: '2026-12-20',
      });
    expect(repCreateUnassigned.status).toBe(404);

    // Same-company mismatch still returns 409
    const repCreateCrossCo = await request(app)
      .post('/api/tasks')
      .set('Cookie', rep1Cookie)
      .set(csrfHeaders())
      .send({
        title: 'Cross company Lead',
        companyId: rep1Company._id.toString(),
        leadId: crossCompanyLead._id.toString(),
        dueAt: '2026-12-20',
      });
    expect(repCreateCrossCo.status).toBe(409);

    // Sales Rep cannot update task to another rep's Lead or unassigned Lead -> 404
    const repPatchOther = await request(app)
      .patch(`/api/tasks/${taskId}`)
      .set('Cookie', rep1Cookie)
      .set(csrfHeaders())
      .send({ leadId: leadAssignedToRep2._id.toString() });
    expect(repPatchOther.status).toBe(404);

    const repPatchUnassigned = await request(app)
      .patch(`/api/tasks/${taskId}`)
      .set('Cookie', rep1Cookie)
      .set(csrfHeaders())
      .send({ leadId: unassignedLead._id.toString() });
    expect(repPatchUnassigned.status).toBe(404);

    // Sales Manager can link unassigned Lead in accessible company
    const mgrCreateUnassigned = await request(app)
      .post('/api/tasks')
      .set('Cookie', mgr1Cookie)
      .set(csrfHeaders())
      .send({
        title: 'Mgr task with unassigned Lead',
        companyId: rep1Company._id.toString(),
        leadId: unassignedLead._id.toString(),
        assignedTo: rep1._id.toString(),
        dueAt: '2026-12-20',
      });
    expect(mgrCreateUnassigned.status).toBe(201);

    // Sales Manager can link Lead assigned to self
    const leadAssignedToMgr1 = await Lead.create({
      title: 'Mgr1 Self Lead',
      companyId: rep1Company._id,
      assignedTo: manager1._id,
      createdBy: adminUser._id,
    });
    const mgrCreateSelfLead = await request(app)
      .post('/api/tasks')
      .set('Cookie', mgr1Cookie)
      .set(csrfHeaders())
      .send({
        title: 'Mgr task with self Lead',
        companyId: rep1Company._id.toString(),
        leadId: leadAssignedToMgr1._id.toString(),
        assignedTo: manager1._id.toString(),
        dueAt: '2026-12-20',
      });
    expect(mgrCreateSelfLead.status).toBe(201);

    // Sales Manager can link Lead assigned to direct-report Sales Rep
    const mgrCreateDirectReportLead = await request(app)
      .post('/api/tasks')
      .set('Cookie', mgr1Cookie)
      .set(csrfHeaders())
      .send({
        title: 'Mgr task with Rep1 Lead',
        companyId: rep1Company._id.toString(),
        leadId: leadAssignedToRep1._id.toString(),
        assignedTo: rep1._id.toString(),
        dueAt: '2026-12-20',
      });
    expect(mgrCreateDirectReportLead.status).toBe(201);

    // Sales Manager CANNOT link Lead assigned to Rep2 (outside team) even on accessible company -> 404
    const mgrCreateOtherTeamLead = await request(app)
      .post('/api/tasks')
      .set('Cookie', mgr1Cookie)
      .set(csrfHeaders())
      .send({
        title: 'Mgr task with Rep2 Lead',
        companyId: rep1Company._id.toString(),
        leadId: leadAssignedToRep2._id.toString(),
        assignedTo: rep1._id.toString(),
        dueAt: '2026-12-20',
      });
    expect(mgrCreateOtherTeamLead.status).toBe(404);

    // Admin can link any same-company Lead
    const adminCreate = await request(app)
      .post('/api/tasks')
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({
        title: 'Admin task with Rep2 Lead',
        companyId: rep1Company._id.toString(),
        leadId: leadAssignedToRep2._id.toString(),
        assignedTo: rep1._id.toString(),
        dueAt: '2026-12-20',
      });
    expect(adminCreate.status).toBe(201);
  });
});
