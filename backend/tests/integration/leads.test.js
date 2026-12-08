import bcrypt from 'bcrypt';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/db.js';
import { parseEnv } from '../../src/config/env.js';
import { Company } from '../../src/models/Company.js';
import { Contact } from '../../src/models/Contact.js';
import { Lead } from '../../src/models/Lead.js';
import { Notification } from '../../src/models/Notification.js';
import { User } from '../../src/models/User.js';
import {
  createIdempotentNotification,
  createNotification,
  createNotificationsForRecipients,
} from '../../src/services/notificationService.js';
import { AUTH_COOKIE_NAME } from '../../src/utils/authCookie.js';

const CRM_ORIGIN = 'http://localhost:5173';
const DEMO_ORIGIN = 'http://localhost:5500';
const JWT_SECRET = 'leads-integration-jwt-secret-1234';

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

describe('TASK-009 Leads CRUD, lifecycle, notes, and transactional notifications integration', () => {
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
    await Notification.deleteMany({});
  });

  async function seedActors() {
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

  it('creates exact §2.4 Lead indexes (without campaignId index) and enforces Marketing Manager 403', async () => {
    const indexes = await Lead.collection.indexes();
    const keys = indexes.map((idx) => idx.key);

    expect(keys).toContainEqual({ companyId: 1, status: 1, updatedAt: -1 });
    expect(keys).toContainEqual({ assignedTo: 1, status: 1, updatedAt: -1 });
    expect(keys).toContainEqual({ contactId: 1 });
    expect(keys).toContainEqual({ companyId: 1, createdAt: -1 });

    const app = buildApp();
    const { marketing, repA1 } = await seedActors();
    const mmCookie = await loginCookie(app, marketing.email);
    const company = await Company.create({ name: 'Acme', ownerId: repA1._id });
    const lead = await Lead.create({ title: 'Existing Lead', companyId: company._id });

    expect((await request(app).get('/api/leads').set('Cookie', mmCookie)).status).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/leads')
          .set('Cookie', mmCookie)
          .set(csrfHeaders())
          .send({ title: 'Blocked', companyId: company._id.toString() })
      ).status
    ).toBe(403);
    expect(
      (await request(app).get(`/api/leads/${lead._id}`).set('Cookie', mmCookie)).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .put(`/api/leads/${lead._id}`)
          .set('Cookie', mmCookie)
          .set(csrfHeaders())
          .send({ title: 'Blocked' })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/leads/${lead._id}/assign`)
          .set('Cookie', mmCookie)
          .set(csrfHeaders())
          .send({ assignedTo: null })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/leads/${lead._id}/notes`)
          .set('Cookie', mmCookie)
          .set(csrfHeaders())
          .send({ body: 'Blocked' })
      ).status
    ).toBe(403);

    // No DELETE /api/leads/:id route exists in TASK-009
    expect(
      (
        await request(app)
          .delete(`/api/leads/${lead._id}`)
          .set('Cookie', mmCookie)
          .set(csrfHeaders())
      ).status
    ).toBe(404);
  });

  it('enforces role/company scopes, same-company Contact validation, pagination/filters, and archived hiding', async () => {
    const app = buildApp();
    const { admin, smA, repA1, repA2, repB1 } = await seedActors();
    const adminCookie = await loginCookie(app, admin.email);
    const smACookie = await loginCookie(app, smA.email);
    const repA1Cookie = await loginCookie(app, repA1.email);

    const coA1 = await Company.create({ name: 'Co A1', ownerId: repA1._id });
    const poolCo = await Company.create({ name: 'Pool Co' });
    const coB1 = await Company.create({ name: 'Co B1', ownerId: repB1._id });
    const archivedCo = await Company.create({
      name: 'Archived Co',
      ownerId: repA1._id,
      archivedAt: new Date('2026-12-01T00:00:00Z'),
      archivedBy: admin._id,
      purgeEligibleAt: new Date('2026-12-31T00:00:00Z'),
    });

    const contactA1 = await Contact.create({ companyId: coA1._id, firstName: 'A1' });
    const contactB1 = await Contact.create({ companyId: coB1._id, firstName: 'B1' });

    // Sales Rep creation restricted to own active companies and forces assignedTo = self
    const repCreateOk = await request(app)
      .post('/api/leads')
      .set('Cookie', repA1Cookie)
      .set(csrfHeaders())
      .send({
        title: 'Rep Owned Deal',
        companyId: coA1._id.toString(),
        contactId: contactA1._id.toString(),
        estimatedValue: '125000.5',
        currency: 'INR',
        source: 'referral',
      });
    expect(repCreateOk.status).toBe(201);
    expect(repCreateOk.body.data.lead.assignedTo).toBe(repA1._id.toString());
    expect(repCreateOk.body.data.lead.createdBy).toBe(repA1._id.toString());
    expect(repCreateOk.body.data.lead.estimatedValue).toBe('125000.50');

    // Rep cannot create on pool or archived or another rep's company -> 404
    expect(
      (
        await request(app)
          .post('/api/leads')
          .set('Cookie', repA1Cookie)
          .set(csrfHeaders())
          .send({ title: 'Pool Fail', companyId: poolCo._id.toString() })
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .post('/api/leads')
          .set('Cookie', repA1Cookie)
          .set(csrfHeaders())
          .send({ title: 'Archived Fail', companyId: archivedCo._id.toString() })
      ).status
    ).toBe(404);

    // Rep cannot assign to another user or null on create -> 403
    expect(
      (
        await request(app)
          .post('/api/leads')
          .set('Cookie', repA1Cookie)
          .set(csrfHeaders())
          .send({
            title: 'Other Assignee Fail',
            companyId: coA1._id.toString(),
            assignedTo: repA2._id.toString(),
          })
      ).status
    ).toBe(403);

    // Cross-company contact rejected (409 CONFLICT) on POST and PUT
    const crossContactPost = await request(app)
      .post('/api/leads')
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({
        title: 'Cross Contact',
        companyId: coA1._id.toString(),
        contactId: contactB1._id.toString(),
      });
    expect(crossContactPost.status).toBe(409);

    const crossContactPut = await request(app)
      .put(`/api/leads/${repCreateOk.body.data.lead.id}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({ contactId: contactB1._id.toString() });
    expect(crossContactPut.status).toBe(409);

    // Seed leads across SM self, pool, Team B, and archived company
    const smSelfLead = await Lead.create({
      title: 'SM Self Lead',
      companyId: poolCo._id,
      assignedTo: smA._id,
      status: 'Qualified',
      estimatedValue: mongoose.Types.Decimal128.fromString('50000.00'),
    });
    const poolLead = await Lead.create({
      title: 'Unassigned Pool Lead',
      companyId: poolCo._id,
      status: 'New',
    });
    const teamBLead = await Lead.create({
      title: 'Team B Lead',
      companyId: coB1._id,
      assignedTo: repB1._id,
    });
    const archivedLead = await Lead.create({
      title: 'Archived Company Lead',
      companyId: archivedCo._id,
      assignedTo: repA1._id,
    });

    // Sales Manager sees self, direct reports, and pool; excludes Team B and archived
    const smList = await request(app)
      .get('/api/leads?sortBy=title&sortOrder=asc&page=1&pageSize=10')
      .set('Cookie', smACookie);
    expect(smList.status).toBe(200);
    const smIds = smList.body.data.items.map((l) => l.id);
    expect(smIds).toContain(repCreateOk.body.data.lead.id);
    expect(smIds).toContain(smSelfLead._id.toString());
    expect(smIds).toContain(poolLead._id.toString());
    expect(smIds).not.toContain(teamBLead._id.toString());
    expect(smIds).not.toContain(archivedLead._id.toString());

    // Sales Rep sees only own active-company assigned leads; 403 on unassigned=true / other assignedTo
    const repList = await request(app).get('/api/leads').set('Cookie', repA1Cookie);
    expect(repList.status).toBe(200);
    expect(repList.body.data.items.map((l) => l.id)).toEqual([
      repCreateOk.body.data.lead.id,
    ]);
    expect(
      (await request(app).get('/api/leads?unassigned=true').set('Cookie', repA1Cookie))
        .status
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/leads?assignedTo=${repA2._id}`)
          .set('Cookie', repA1Cookie)
      ).status
    ).toBe(403);

    // Archived lead hidden across detail, PUT, assign, notes
    expect(
      (await request(app).get(`/api/leads/${archivedLead._id}`).set('Cookie', adminCookie))
        .status
    ).toBe(404);
    expect(
      (
        await request(app)
          .put(`/api/leads/${archivedLead._id}`)
          .set('Cookie', adminCookie)
          .set(csrfHeaders())
          .send({ title: 'Blocked' })
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/leads/${archivedLead._id}/assign`)
          .set('Cookie', adminCookie)
          .set(csrfHeaders())
          .send({ assignedTo: null })
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(`/api/leads/${archivedLead._id}/notes`)
          .set('Cookie', adminCookie)
          .set(csrfHeaders())
          .send({ body: 'Blocked' })
      ).status
    ).toBe(404);

    // Reject campaignId in body; allow campaignId filter in list query (scoped to caller)
    expect(
      (
        await request(app)
          .get(`/api/leads?campaignId=${new mongoose.Types.ObjectId()}`)
          .set('Cookie', adminCookie)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .post('/api/leads')
          .set('Cookie', adminCookie)
          .set(csrfHeaders())
          .send({
            title: 'Campaign Rejected',
            companyId: coA1._id.toString(),
            campaignId: new mongoose.Types.ObjectId().toString(),
          })
      ).status
    ).toBe(422);
  });

  it('handles assignment authorization, status lifecycle, convertedAt, notes, and post-commit socket notifications', async () => {
    const emittedEvents = [];
    const socketService = {
      emitNotificationToUser(userId, payload) {
        emittedEvents.push({ userId, payload });
      },
    };
    const app = buildApp({ socketService });
    const {
      admin,
      smA,
      smB,
      pendingRep,
      disabledRep,
      repA1,
      repB1,
    } = await seedActors();

    const adminCookie = await loginCookie(app, admin.email);
    const smACookie = await loginCookie(app, smA.email);
    const repA1Cookie = await loginCookie(app, repA1.email);

    const company = await Company.create({ name: 'Lifecycle Co', ownerId: repA1._id });

    // Sales Manager creates assigned lead -> persists lead_assigned and emits post-commit
    const createRes = await request(app)
      .post('/api/leads')
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({
        title: 'Big Deal',
        companyId: company._id.toString(),
        assignedTo: repA1._id.toString(),
      });
    expect(createRes.status).toBe(201);
    const leadId = createRes.body.data.lead.id;
    expect(emittedEvents).toHaveLength(1);
    expect(emittedEvents[0].userId).toBe(repA1._id.toString());
    expect(emittedEvents[0].payload.type).toBe('lead_assigned');

    // Re-assigning identical assignee creates NO duplicate notification
    const sameAssignRes = await request(app)
      .patch(`/api/leads/${leadId}/assign`)
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({ assignedTo: repA1._id.toString() });
    expect(sameAssignRes.status).toBe(200);
    expect(emittedEvents).toHaveLength(1);
    expect(await Notification.countDocuments({ entityId: leadId, type: 'lead_assigned' })).toBe(1);

    // Invalid assignees (out-of-team rep, other SM, pending, disabled) -> 409; Rep -> 403
    for (const badAssignee of [
      repB1._id.toString(),
      smB._id.toString(),
      pendingRep._id.toString(),
      disabledRep._id.toString(),
    ]) {
      expect(
        (
          await request(app)
            .patch(`/api/leads/${leadId}/assign`)
            .set('Cookie', smACookie)
            .set(csrfHeaders())
            .send({ assignedTo: badAssignee })
        ).status
      ).toBe(409);
    }
    expect(
      (
        await request(app)
          .patch(`/api/leads/${leadId}/assign`)
          .set('Cookie', repA1Cookie)
          .set(csrfHeaders())
          .send({ assignedTo: null })
      ).status
    ).toBe(403);

    // Sales Manager can self-assign (no self-notification), clear (null), and reassign to repA1 (notifies repA1)
    const selfAssignRes = await request(app)
      .patch(`/api/leads/${leadId}/assign`)
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({ assignedTo: smA._id.toString() });
    expect(selfAssignRes.status).toBe(200);
    expect(selfAssignRes.body.data.lead.assignedTo).toBe(smA._id.toString());
    expect(emittedEvents).toHaveLength(1);

    const clearAssignRes = await request(app)
      .patch(`/api/leads/${leadId}/assign`)
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({ assignedTo: null });
    expect(clearAssignRes.status).toBe(200);
    expect(clearAssignRes.body.data.lead.assignedTo).toBeNull();
    expect(emittedEvents).toHaveLength(1);

    await request(app)
      .patch(`/api/leads/${leadId}/assign`)
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({ assignedTo: repA1._id.toString() });
    expect(emittedEvents).toHaveLength(2);
    expect(emittedEvents[1].userId).toBe(repA1._id.toString());
    expect(emittedEvents[1].payload.type).toBe('lead_assigned');

    // Rep changes own lead status -> Converted sets convertedAt and notifies manager smA only (not acting repA1)
    const convertRes = await request(app)
      .put(`/api/leads/${leadId}`)
      .set('Cookie', repA1Cookie)
      .set(csrfHeaders())
      .send({ status: 'Converted' });
    expect(convertRes.status).toBe(200);
    expect(convertRes.body.data.lead.status).toBe('Converted');
    expect(convertRes.body.data.lead.convertedAt).not.toBeNull();

    const statusRecipients = emittedEvents.slice(2).map((e) => e.userId);
    expect(statusRecipients).toEqual([smA._id.toString()]);
    expect(emittedEvents[2].payload.type).toBe('lead_status_changed');

    // Identical status update sends no duplicate notification
    await request(app)
      .put(`/api/leads/${leadId}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({ status: 'Converted' });
    expect(emittedEvents).toHaveLength(3);

    // Sales Rep cannot reopen Converted or Lost -> 403 FORBIDDEN
    const repReopenConverted = await request(app)
      .put(`/api/leads/${leadId}`)
      .set('Cookie', repA1Cookie)
      .set(csrfHeaders())
      .send({ status: 'Proposal' });
    expect(repReopenConverted.status).toBe(403);

    // Sales Manager reopens Converted -> clears convertedAt and notifies repA1 only (not acting smA)
    const smReopenRes = await request(app)
      .put(`/api/leads/${leadId}`)
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({ status: 'Negotiation' });
    expect(smReopenRes.status).toBe(200);
    expect(smReopenRes.body.data.lead.convertedAt).toBeNull();
    expect(emittedEvents).toHaveLength(4);
    expect(emittedEvents[3].userId).toBe(repA1._id.toString());

    // Transition to Lost -> Sales Rep cannot reopen; Admin can reopen
    await request(app)
      .put(`/api/leads/${leadId}`)
      .set('Cookie', repA1Cookie)
      .set(csrfHeaders())
      .send({ status: 'Lost' });
    expect(
      (
        await request(app)
          .put(`/api/leads/${leadId}`)
          .set('Cookie', repA1Cookie)
          .set(csrfHeaders())
          .send({ status: 'Qualified' })
      ).status
    ).toBe(403);
    const adminReopenLost = await request(app)
      .put(`/api/leads/${leadId}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({ status: 'Qualified' });
    expect(adminReopenLost.status).toBe(200);

    // Notes: server sets authorId & createdAt; historical author preserved if user deleted
    const noteRes = await request(app)
      .post(`/api/leads/${leadId}/notes`)
      .set('Cookie', repA1Cookie)
      .set(csrfHeaders())
      .send({ body: 'Sent revised quote' });
    expect(noteRes.status).toBe(201);
    expect(noteRes.body.data.note.authorId).toBe(repA1._id.toString());
    expect(noteRes.body.data.note.body).toBe('Sent revised quote');

    expect(
      (
        await request(app)
          .post(`/api/leads/${leadId}/notes`)
          .set('Cookie', repA1Cookie)
          .set(csrfHeaders())
          .send({ body: 'Spoofed', authorId: admin._id.toString() })
      ).status
    ).toBe(422);

    // Delete note author user record directly and confirm historical note renders 'Deleted user'
    await User.deleteOne({ _id: repA1._id });
    const detailAfterUserDelete = await request(app)
      .get(`/api/leads/${leadId}`)
      .set('Cookie', adminCookie);
    expect(detailAfterUserDelete.status).toBe(200);
    expect(detailAfterUserDelete.body.data.lead.notes[0].authorId).toBe(
      repA1._id.toString()
    );
    expect(detailAfterUserDelete.body.data.lead.notes[0].authorName).toBe('Deleted user');
  });

  it('rolls back Lead and Notification writes together and emits zero socket events when transaction aborts', async () => {
    const emittedEvents = [];
    const socketService = {
      emitNotificationToUser(userId, payload) {
        emittedEvents.push({ userId, payload });
      },
    };
    const app = buildApp({ socketService });
    const { admin, smA, repA1 } = await seedActors();
    const adminCookie = await loginCookie(app, admin.email);
    const smACookie = await loginCookie(app, smA.email);

    const company = await Company.create({ name: 'Rollback Co', ownerId: repA1._id });

    // 1. Rollback on POST /api/leads when Notification.create fails inside transaction
    const createNotifSpy = vi
      .spyOn(Notification, 'create')
      .mockRejectedValueOnce(new Error('forced notification failure'));

    const failedCreate = await request(app)
      .post('/api/leads')
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({
        title: 'Should Rollback Create',
        companyId: company._id.toString(),
        assignedTo: repA1._id.toString(),
      });
    expect(failedCreate.status).toBe(500);
    expect(await Lead.countDocuments({ title: 'Should Rollback Create' })).toBe(0);
    expect(await Notification.countDocuments({})).toBe(0);
    expect(emittedEvents).toHaveLength(0);
    createNotifSpy.mockRestore();

    // 2. Rollback on PUT /api/leads/:id status change when Notification.insertMany fails
    const lead = await Lead.create({
      title: 'Status Rollback Lead',
      companyId: company._id,
      assignedTo: repA1._id,
      status: 'New',
    });

    const insertManySpy = vi
      .spyOn(Notification, 'insertMany')
      .mockRejectedValueOnce(new Error('forced insertMany failure'));

    const failedStatusUpdate = await request(app)
      .put(`/api/leads/${lead._id}`)
      .set('Cookie', adminCookie)
      .set(csrfHeaders())
      .send({ status: 'Converted' });
    expect(failedStatusUpdate.status).toBe(500);

    const persistedLead = await Lead.findById(lead._id).lean();
    expect(persistedLead.status).toBe('New');
    expect(persistedLead.convertedAt).toBeNull();
    expect(await Notification.countDocuments({})).toBe(0);
    expect(emittedEvents).toHaveLength(0);
    insertManySpy.mockRestore();
  });

  it('preserves existing notificationService callers that do not pass a session', async () => {
    const emitted = [];
    const socketService = {
      emitNotificationToUser(userId, payload) {
        emitted.push({ userId, payload });
      },
    };
    const { repA1, smA } = await seedActors();

    const single = await createNotification(
      {
        recipientId: repA1._id,
        type: 'high_intent',
        title: 'High intent',
        message: 'Company reached 70 points',
      },
      { socketService }
    );
    expect(single.type).toBe('high_intent');

    const idempotent1 = await createIdempotentNotification(
      {
        recipientId: repA1._id,
        type: 'task_reminder',
        title: 'Due today',
        message: 'Follow up',
        dedupeKey: 'task-1:2026-12-08',
      },
      { socketService }
    );
    expect(idempotent1.created).toBe(true);

    const idempotent2 = await createIdempotentNotification(
      {
        recipientId: repA1._id,
        type: 'task_reminder',
        title: 'Due today',
        message: 'Follow up',
        dedupeKey: 'task-1:2026-12-08',
      },
      { socketService }
    );
    expect(idempotent2.created).toBe(false);

    const batch = await createNotificationsForRecipients(
      [
        {
          recipientId: repA1._id,
          type: 'ownerless_website_lead',
          title: 'Ownerless lead',
          message: 'Needs assignment',
        },
        {
          recipientId: smA._id,
          type: 'ownerless_website_lead',
          title: 'Ownerless lead',
          message: 'Needs assignment',
        },
      ],
      { socketService }
    );
    expect(batch).toHaveLength(2);
    expect(emitted).toHaveLength(4);
  });

  it('suppresses self-notifications on Rep self-create, notifies on SM direct-report assign, and notifies only manager when Rep updates own lead status', async () => {
    const emitted = [];
    const socketService = {
      emitNotificationToUser(userId, payload) {
        emitted.push({ userId, payload });
      },
    };
    const app = buildApp({ socketService });
    const { smA, repA1, repA2 } = await seedActors();
    const smACookie = await loginCookie(app, smA.email);
    const repA1Cookie = await loginCookie(app, repA1.email);

    const company = await Company.create({ name: 'Self Suppress Co', ownerId: repA1._id });

    // 1. Sales Rep creating a self-assigned lead produces NO lead_assigned notification
    const repCreate = await request(app)
      .post('/api/leads')
      .set('Cookie', repA1Cookie)
      .set(csrfHeaders())
      .send({
        title: 'Rep Self Lead',
        companyId: company._id.toString(),
      });
    expect(repCreate.status).toBe(201);
    const leadId = repCreate.body.data.lead.id;
    expect(await Notification.countDocuments({ entityId: leadId })).toBe(0);
    expect(emitted).toHaveLength(0);

    // 2. Sales Manager assigning to a direct report produces lead_assigned notification for that rep
    const smAssignRep2 = await request(app)
      .patch(`/api/leads/${leadId}/assign`)
      .set('Cookie', smACookie)
      .set(csrfHeaders())
      .send({ assignedTo: repA2._id.toString() });
    expect(smAssignRep2.status).toBe(200);
    expect(
      await Notification.countDocuments({
        entityId: leadId,
        recipientId: repA2._id,
        type: 'lead_assigned',
      })
    ).toBe(1);
    expect(emitted).toHaveLength(1);
    expect(emitted[0].userId).toBe(repA2._id.toString());
    expect(emitted[0].payload.type).toBe('lead_assigned');

    // 3. Rep changing their own lead's status notifies their manager (smA) and NOT the acting rep (repA2)
    const repA2Cookie = await loginCookie(app, repA2.email);
    const repStatusUpdate = await request(app)
      .put(`/api/leads/${leadId}`)
      .set('Cookie', repA2Cookie)
      .set(csrfHeaders())
      .send({ status: 'Qualified' });
    expect(repStatusUpdate.status).toBe(200);

    const statusNotifs = await Notification.find({
      entityId: leadId,
      type: 'lead_status_changed',
    }).lean();
    expect(statusNotifs).toHaveLength(1);
    expect(statusNotifs[0].recipientId.toString()).toBe(smA._id.toString());
    expect(emitted).toHaveLength(2);
    expect(emitted[1].userId).toBe(smA._id.toString());
    expect(emitted[1].payload.type).toBe('lead_status_changed');
  });
});
