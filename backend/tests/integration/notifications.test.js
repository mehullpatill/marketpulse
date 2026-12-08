import bcrypt from 'bcrypt';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/db.js';
import { parseEnv } from '../../src/config/env.js';
import { Notification } from '../../src/models/Notification.js';
import { User } from '../../src/models/User.js';
import {
  createIdempotentNotification,
  createNotification,
} from '../../src/services/notificationService.js';
import { AUTH_COOKIE_NAME } from '../../src/utils/authCookie.js';

const CRM_ORIGIN = 'http://localhost:5173';
const DEMO_ORIGIN = 'http://localhost:5500';
const JWT_SECRET = 'notifications-integration-jwt-secret-1234';

function buildApp(socketService = undefined) {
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
    socketService,
    rateLimitOverrides: {
      login: { windowMs: 60_000, max: 100 },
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

describe('TASK-013 Notifications model, partial dedupe index, and recipient isolation integration', () => {
  let replSet;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    await connectDatabase(replSet.getUri());
    await User.init();
    await Notification.init();
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (replSet) {
      await replSet.stop();
    }
  });

  beforeEach(async () => {
    await User.deleteMany({});
    await Notification.deleteMany({});
  });

  it('creates Notification indexes without TTL and allows multiple notifications without dedupeKey', async () => {
    const indexes = await Notification.collection.indexes();
    const hasTtl = indexes.some((idx) => idx.expireAfterSeconds !== undefined);
    expect(hasTtl).toBe(false);

    const dedupeIdx = indexes.find((idx) => idx.key?.dedupeKey === 1);
    expect(dedupeIdx).toBeDefined();
    expect(dedupeIdx.unique).toBe(true);
    expect(dedupeIdx.partialFilterExpression).toEqual({ dedupeKey: { $type: 'string' } });

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const user = await User.create({
      name: 'Rep',
      email: 'rep@example.com',
      passwordHash,
      status: 'Active',
    });

    // Multiple non-reminder notifications omit dedupeKey and must all succeed
    await createNotification({
      recipientId: user._id,
      type: 'lead_assigned',
      title: 'Lead 1',
      message: 'First lead assigned.',
    });
    await createNotification({
      recipientId: user._id,
      type: 'lead_assigned',
      title: 'Lead 2',
      message: 'Second lead assigned.',
    });

    expect(await Notification.countDocuments({ recipientId: user._id })).toBe(2);
    const stored = await Notification.find({ recipientId: user._id }).lean();
    for (const doc of stored) {
      expect('dedupeKey' in doc).toBe(false);
    }
  });

  it('prevents duplicate task reminder creation under concurrent races via dedupeKey', async () => {
    const passwordHash = await bcrypt.hash('Password123!', 10);
    const user = await User.create({
      name: 'Rep',
      email: 'rep@example.com',
      passwordHash,
      status: 'Active',
    });

    const mockSocket = {
      emitNotificationToUser: vi.fn(),
    };

    const payload = {
      recipientId: user._id,
      type: 'task_reminder',
      title: 'Task due today',
      message: 'Follow up with Acme.',
      entityType: 'Task',
      entityId: '507f1f77bcf86cd799439011',
      dedupeKey: '507f1f77bcf86cd799439011:2026-12-07',
    };

    const results = await Promise.all([
      createIdempotentNotification(payload, { socketService: mockSocket }),
      createIdempotentNotification(payload, { socketService: mockSocket }),
      createIdempotentNotification(payload, { socketService: mockSocket }),
    ]);

    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(results.filter((r) => !r.created)).toHaveLength(2);
    expect(await Notification.countDocuments({ dedupeKey: payload.dedupeKey })).toBe(1);
    expect(mockSocket.emitNotificationToUser).toHaveBeenCalledTimes(1);
  });

  it('enforces strict recipient isolation (even Admin gets 404 on another user inbox) and read transitions', async () => {
    const mockSocket = {
      emitNotificationToUser: vi.fn(),
      emitNotificationRead: vi.fn(),
      emitNotificationsReadAll: vi.fn(),
    };
    const app = buildApp(mockSocket);
    const passwordHash = await bcrypt.hash('Password123!', 10);

    const [admin, rep] = await User.create([
      { name: 'Admin', email: 'admin@example.com', passwordHash, role: 'Admin', status: 'Active' },
      {
        name: 'Rep',
        email: 'rep@example.com',
        passwordHash,
        role: 'Sales Representative',
        status: 'Active',
      },
    ]);

    const repNotif1 = await createNotification(
      {
        recipientId: rep._id,
        type: 'lead_assigned',
        title: 'Rep Lead 1',
        message: 'Assigned lead 1.',
      },
      { socketService: mockSocket }
    );
    const repNotif2 = await createNotification(
      {
        recipientId: rep._id,
        type: 'high_intent',
        title: 'High Intent',
        message: 'Company reached 70+ intent.',
      },
      { socketService: mockSocket }
    );
    await createNotification(
      {
        recipientId: admin._id,
        type: 'ownerless_website_lead',
        title: 'Ownerless Lead',
        message: 'Needs assignment.',
      },
      { socketService: mockSocket }
    );

    const adminCookie = await loginCookie(app, 'admin@example.com');
    const repCookie = await loginCookie(app, 'rep@example.com');

    // Admin sees only Admin's notification and cannot supply recipientId query override
    const adminList = await request(app).get('/api/notifications').set('Cookie', adminCookie);
    expect(adminList.status).toBe(200);
    expect(adminList.body.data.items).toHaveLength(1);
    expect(adminList.body.data.items[0].title).toBe('Ownerless Lead');
    expect(adminList.body.meta.unreadCount).toBe(1);

    const recipientOverrideAttempt = await request(app)
      .get(`/api/notifications?recipientId=${rep._id}`)
      .set('Cookie', adminCookie);
    expect(recipientOverrideAttempt.status).toBe(422);

    // Admin attempting to mark Rep's notification read receives 404 NOT_FOUND
    const crossRead = await request(app)
      .patch(`/api/notifications/${repNotif1.id}/read`)
      .set(csrfHeaders())
      .set('Cookie', adminCookie);
    expect(crossRead.status).toBe(404);
    expect(crossRead.body.error.code).toBe('NOT_FOUND');

    // Rep lists own notifications and filters unreadOnly / type
    const repList = await request(app)
      .get('/api/notifications?unreadOnly=true')
      .set('Cookie', repCookie);
    expect(repList.status).toBe(200);
    expect(repList.body.data.items).toHaveLength(2);
    expect(repList.body.meta.unreadCount).toBe(2);

    // Rep marks notif1 read (emits once); repeating is idempotent without duplicate socket emit
    const markOne = await request(app)
      .patch(`/api/notifications/${repNotif1.id}/read`)
      .set(csrfHeaders())
      .set('Cookie', repCookie);
    expect(markOne.status).toBe(200);
    expect(markOne.body.data.notification.readAt).toBeTruthy();
    expect(mockSocket.emitNotificationRead).toHaveBeenCalledTimes(1);

    const markOneAgain = await request(app)
      .patch(`/api/notifications/${repNotif1.id}/read`)
      .set(csrfHeaders())
      .set('Cookie', repCookie);
    expect(markOneAgain.status).toBe(200);
    expect(mockSocket.emitNotificationRead).toHaveBeenCalledTimes(1);

    // Rep marks all remaining unread read (only notif2 was unread -> markedCount: 1)
    const markAll = await request(app)
      .patch('/api/notifications/read-all')
      .set(csrfHeaders())
      .set('Cookie', repCookie);
    expect(markAll.status).toBe(200);
    expect(markAll.body.data).toEqual({ markedCount: 1 });
    expect(mockSocket.emitNotificationsReadAll).toHaveBeenCalledTimes(1);

    const repAfter = await request(app)
      .get('/api/notifications?unreadOnly=true')
      .set('Cookie', repCookie);
    expect(repAfter.status).toBe(200);
    expect(repAfter.body.data.items).toHaveLength(0);
    expect(repAfter.body.meta.unreadCount).toBe(0);

    // Confirm Admin's notification is still unread
    const adminAfter = await request(app)
      .get('/api/notifications?unreadOnly=true')
      .set('Cookie', adminCookie);
    expect(adminAfter.body.meta.unreadCount).toBe(1);
    expect(repNotif2.id).toBeTruthy();
  });

  it('handles concurrent mark-as-read requests atomically without duplicate socket emits', async () => {
    const mockSocket = {
      emitNotificationNew: vi.fn(),
      emitNotificationRead: vi.fn(),
      emitNotificationsReadAll: vi.fn(),
    };
    const app = buildApp(mockSocket);
    const passwordHash = await bcrypt.hash('Password123!', 10);

    const [rep, admin] = await User.create([
      {
        name: 'Concurrent Rep',
        email: 'rep-concurrent@example.com',
        passwordHash,
        role: 'Sales Representative',
        status: 'Active',
      },
      {
        name: 'Concurrent Admin',
        email: 'admin-concurrent@example.com',
        passwordHash,
        role: 'Admin',
        status: 'Active',
      },
    ]);

    const notif = await createNotification({
      recipientId: rep._id,
      type: 'lead_assigned',
      title: 'Concurrent Read Test',
      message: 'Should emit read once.',
    });

    const repCookie = await loginCookie(app, 'rep-concurrent@example.com');
    const adminCookie = await loginCookie(app, 'admin-concurrent@example.com');

    // Two concurrent PATCH requests by the owner
    const [res1, res2] = await Promise.all([
      request(app)
        .patch(`/api/notifications/${notif.id}/read`)
        .set(csrfHeaders())
        .set('Cookie', repCookie),
      request(app)
        .patch(`/api/notifications/${notif.id}/read`)
        .set(csrfHeaders())
        .set('Cookie', repCookie),
    ]);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
    expect(res1.body.data.notification.readAt).toBeTruthy();
    expect(res2.body.data.notification.readAt).toBe(
      res1.body.data.notification.readAt
    );
    expect(mockSocket.emitNotificationRead).toHaveBeenCalledTimes(1);

    // Repeated sequential request remains idempotent with no extra emit
    const res3 = await request(app)
      .patch(`/api/notifications/${notif.id}/read`)
      .set(csrfHeaders())
      .set('Cookie', repCookie);
    expect(res3.status).toBe(200);
    expect(res3.body.data.notification.readAt).toBe(
      res1.body.data.notification.readAt
    );
    expect(mockSocket.emitNotificationRead).toHaveBeenCalledTimes(1);

    // Admin attempting to mark another user's notification still receives 404
    const adminAttempt = await request(app)
      .patch(`/api/notifications/${notif.id}/read`)
      .set(csrfHeaders())
      .set('Cookie', adminCookie);
    expect(adminAttempt.status).toBe(404);
    expect(adminAttempt.body.error.code).toBe('NOT_FOUND');
  });
});
