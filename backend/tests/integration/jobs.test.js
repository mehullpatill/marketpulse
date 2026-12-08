import bcrypt from 'bcrypt';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectDatabase, disconnectDatabase } from '../../src/config/db.js';
import { runAudienceReconcileJob } from '../../src/jobs/audienceReconcileJob.js';
import { runTaskReminderJob } from '../../src/jobs/reminderJob.js';
import { Campaign } from '../../src/models/Campaign.js';
import { CampaignAccount } from '../../src/models/CampaignAccount.js';
import { Company } from '../../src/models/Company.js';
import { Notification } from '../../src/models/Notification.js';
import { Task } from '../../src/models/Task.js';
import { User } from '../../src/models/User.js';
import { startServer, stopServer } from '../../src/server.js';

describe('TASK-016 Reminder job, concurrency dedupe, audience reconciliation, and lifecycle', () => {
  let replSet;
  let passwordHash;
  let rep;
  let admin;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    await connectDatabase(replSet.getUri());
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
    await Promise.all([
      Notification.deleteMany({}),
      Task.deleteMany({}),
      CampaignAccount.deleteMany({}),
      Campaign.deleteMany({}),
      Company.deleteMany({}),
      User.deleteMany({}),
    ]);

    admin = await User.create({
      name: 'Admin',
      email: 'admin@jobs.test',
      passwordHash,
      role: 'Admin',
      status: 'Active',
    });
    rep = await User.create({
      name: 'Rep',
      email: 'rep@jobs.test',
      passwordHash,
      role: 'Sales Representative',
      status: 'Active',
    });
  });

  it('enforces APP_TIMEZONE 3-day window (23:55 vs 00:05), due-today-past-time, Completed/Archived exclusions, and E11000 concurrency dedupe', async () => {
    const activeCo = await Company.create({
      name: 'Active Co',
      domain: 'active-jobs.test',
      ownerId: rep._id,
    });
    const archivedCo = await Company.create({
      name: 'Archived Co',
      domain: 'arch-jobs.test',
      ownerId: rep._id,
      archivedAt: new Date('2026-12-01T00:00:00Z'),
    });

    // Task due Dec 16 10:00 IST -> at Dec 12 23:55 IST it is 4 days away (excluded);
    // at Dec 13 00:05 IST it is 3 days away (included!).
    const boundaryTask = await Task.create({
      title: 'Boundary Task',
      companyId: activeCo._id,
      assignedTo: rep._id,
      createdBy: admin._id,
      status: 'Pending',
      dueAt: new Date('2026-12-16T10:00:00.000+05:30'),
    });

    // Task due today Dec 13 08:00 IST (already passed by 09:00 IST -> still included!)
    const dueTodayPassedTask = await Task.create({
      title: 'Due Today Passed',
      companyId: activeCo._id,
      assignedTo: rep._id,
      createdBy: admin._id,
      status: 'In Progress',
      dueAt: new Date('2026-12-13T08:00:00.000+05:30'),
    });

    // Excluded: outside 3-day window (Dec 17), Completed, and Archived Company
    await Task.create([
      {
        title: 'Too Far Out',
        companyId: activeCo._id,
        assignedTo: rep._id,
        createdBy: admin._id,
        status: 'Pending',
        dueAt: new Date('2026-12-17T09:00:00.000+05:30'),
      },
      {
        title: 'Completed Task',
        companyId: activeCo._id,
        assignedTo: rep._id,
        createdBy: admin._id,
        status: 'Completed',
        dueAt: new Date('2026-12-13T12:00:00.000+05:30'),
        completedAt: new Date('2026-12-12T10:00:00.000Z'),
      },
      {
        title: 'Archived Co Task',
        companyId: archivedCo._id,
        assignedTo: rep._id,
        createdBy: admin._id,
        status: 'Pending',
        dueAt: new Date('2026-12-13T12:00:00.000+05:30'),
      },
    ]);

    const mockSocket = { emitNotificationToUser: vi.fn() };

    // 1. Run at 2026-12-12 23:55 IST:
    // boundaryTask (Dec 16) is 4 days out -> NOT reminded; dueTodayPassedTask (Dec 13) IS 1 day out -> reminded once
    const beforeMidnight = await runTaskReminderJob({
      now: new Date('2026-12-12T23:55:00.000+05:30'),
      timeZone: 'Asia/Kolkata',
      socketService: mockSocket,
    });
    expect(beforeMidnight.sentCount).toBe(1);
    expect(
      await Notification.findOne({
        dedupeKey: `${boundaryTask._id.toString()}:2026-12-12`,
      })
    ).toBeNull();
    expect(mockSocket.emitNotificationToUser).toHaveBeenCalledTimes(1);

    // 2. Concurrent race at 2026-12-13 00:05 IST (simulating startup catch-up + cron overlap)
    const afterMidnightNow = new Date('2026-12-13T00:05:00.000+05:30');
    const [r1, r2] = await Promise.all([
      runTaskReminderJob({
        now: afterMidnightNow,
        timeZone: 'Asia/Kolkata',
        socketService: mockSocket,
      }),
      runTaskReminderJob({
        now: afterMidnightNow,
        timeZone: 'Asia/Kolkata',
        socketService: mockSocket,
      }),
    ]);

    // Total sent across both concurrent runs on Dec 13 = exactly 2 (1 for boundaryTask + 1 for dueTodayPassedTask)
    expect(r1.sentCount + r2.sentCount).toBe(2);
    expect(r1.skippedDuplicateCount + r2.skippedDuplicateCount).toBe(2);
    expect(mockSocket.emitNotificationToUser).toHaveBeenCalledTimes(3);

    const stored = await Notification.find({ type: 'task_reminder' }).lean();
    expect(stored).toHaveLength(3);
    expect(stored.map((n) => n.dedupeKey).sort()).toEqual([
      `${boundaryTask._id.toString()}:2026-12-13`,
      `${dueTodayPassedTask._id.toString()}:2026-12-12`,
      `${dueTodayPassedTask._id.toString()}:2026-12-13`,
    ]);

    // 3. Re-run at 09:00 same day (dueTodayPassedTask already passed 08:00) -> 0 new inserts
    const morningRun = await runTaskReminderJob({
      now: new Date('2026-12-13T09:00:00.000+05:30'),
      timeZone: 'Asia/Kolkata',
      socketService: mockSocket,
    });
    expect(morningRun.sentCount).toBe(0);
    expect(morningRun.skippedDuplicateCount).toBe(2);
    expect(mockSocket.emitNotificationToUser).toHaveBeenCalledTimes(3);
  });

  it('reconciles missed CampaignAccounts membership changes while preserving history', async () => {
    const campaign = await Campaign.create({
      name: 'Tech Active',
      status: 'Active',
      createdBy: admin._id,
      startAt: new Date('2026-12-01T00:00:00.000+05:30'),
      endAt: new Date('2026-12-31T23:59:59.999+05:30'),
      audienceCriteria: { industry: 'Technology' },
      targetMetric: 'enquiries',
      targetValue: 10,
    });

    const matchingCo = await Company.create({
      name: 'Tech Co',
      domain: 'tech-rec.test',
      industry: 'Technology',
      ownerId: rep._id,
    });
    const nonMatchingCo = await Company.create({
      name: 'Retail Co',
      domain: 'retail-rec.test',
      industry: 'Retail',
      ownerId: rep._id,
    });

    // Simulate stale active membership for nonMatchingCo and missing membership for matchingCo
    await CampaignAccount.create({
      campaignId: campaign._id,
      companyId: nonMatchingCo._id,
      companyNameSnapshot: nonMatchingCo.name,
      joinedAt: new Date('2026-12-01T00:00:00.000Z'),
      leftAt: null,
    });

    const res = await runAudienceReconcileJob({ now: new Date('2026-12-10T09:15:00+05:30') });
    expect(res.reconciledCampaignCount).toBe(1);

    const activeTech = await CampaignAccount.find({
      campaignId: campaign._id,
      companyId: matchingCo._id,
      leftAt: null,
    });
    expect(activeTech).toHaveLength(1);

    const closedRetail = await CampaignAccount.findOne({
      campaignId: campaign._id,
      companyId: nonMatchingCo._id,
    });
    expect(closedRetail.leftAt).toBeTruthy();

    // Running reconcile again does not duplicate active rows
    await runAudienceReconcileJob({ now: new Date('2026-12-10T09:16:00+05:30') });
    const activeAfterSecond = await CampaignAccount.find({
      campaignId: campaign._id,
      companyId: matchingCo._id,
      leftAt: null,
    });
    expect(activeAfterSecond).toHaveLength(1);
  });

  it('starts and stops scheduler cleanly via startServer and stopServer without leaking cron jobs', async () => {
    const started = await startServer({
      listen: false,
      startScheduler: true,
      runCatchUp: true,
      rawEnv: {
        NODE_ENV: 'test',
        MONGODB_URI: replSet.getUri(),
        JWT_SECRET: 'jobs-lifecycle-jwt-secret-123456',
        JWT_EXPIRES_IN: '1h',
        CRM_ORIGIN: 'http://localhost:5173',
        DEMO_ORIGIN: 'http://localhost:5500',
        APP_TIMEZONE: 'Asia/Kolkata',
        TRUST_PROXY: '0',
      },
    });

    expect(started.scheduler).toBeDefined();
    expect(started.scheduler.timeZone).toBe('Asia/Kolkata');
    expect(started.scheduler.reminderCron).toBe('0 9 * * *');
    expect(started.scheduler.reconcileCron).toBe('15 9 * * *');

    await started.scheduler.catchUpPromise;
    await stopServer();

    expect(started.scheduler.reminderTask.getStatus()).toBe('destroyed');
    expect(started.scheduler.reconcileTask.getStatus()).toBe('destroyed');
  });
});
