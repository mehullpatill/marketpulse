import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  TASK_PERSISTED_STATUSES,
  Task,
} from '../../src/models/Task.js';
import {
  isTaskOverdue,
  toTaskDTO,
} from '../../src/services/taskService.js';
import {
  createTaskBodySchema,
  listTasksQuerySchema,
  updateTaskBodySchema,
} from '../../src/validators/taskValidators.js';

describe('Task model schema and indexes', () => {
  it('enforces persisted status enum and rejects Overdue at schema level', () => {
    expect(TASK_PERSISTED_STATUSES).toEqual(['Pending', 'In Progress', 'Completed']);

    const validTask = new Task({
      title: 'Follow up call',
      companyId: new mongoose.Types.ObjectId(),
      assignedTo: new mongoose.Types.ObjectId(),
      createdBy: new mongoose.Types.ObjectId(),
      dueAt: new Date('2026-12-15T10:00:00.000+05:30'),
      status: 'Pending',
    });
    expect(validTask.validateSync()).toBeUndefined();

    const overdueTask = new Task({
      title: 'Invalid status',
      companyId: new mongoose.Types.ObjectId(),
      assignedTo: new mongoose.Types.ObjectId(),
      createdBy: new mongoose.Types.ObjectId(),
      dueAt: new Date('2026-12-15T10:00:00.000+05:30'),
      status: 'Overdue',
    });
    const err = overdueTask.validateSync();
    expect(err?.errors?.status).toBeDefined();
  });

  it('defines the exact §2.8 indexes', () => {
    const indexes = Task.schema.indexes().map(([fields]) => fields);
    expect(indexes).toContainEqual({ assignedTo: 1, status: 1, dueAt: 1 });
    expect(indexes).toContainEqual({ companyId: 1, status: 1, dueAt: 1 });
    expect(indexes).toContainEqual({ leadId: 1 });
    expect(indexes).toContainEqual({ status: 1, dueAt: 1 });
  });
});

describe('Task Zod validators', () => {
  const oid = new mongoose.Types.ObjectId().toString();

  it('rejects Overdue, createdBy, completedAt, impossible dates, and unknown keys on create', () => {
    expect(
      createTaskBodySchema.safeParse({
        title: 'Task',
        companyId: oid,
        dueAt: '2026-12-15',
        status: 'Overdue',
      }).success
    ).toBe(false);

    expect(
      createTaskBodySchema.safeParse({
        title: 'Task',
        companyId: oid,
        dueAt: '2026-12-15',
        createdBy: oid,
      }).success
    ).toBe(false);

    expect(
      createTaskBodySchema.safeParse({
        title: 'Task',
        companyId: oid,
        dueAt: '2026-12-15',
        completedAt: '2026-12-15T10:00:00Z',
      }).success
    ).toBe(false);

    expect(
      createTaskBodySchema.safeParse({
        title: 'Task',
        companyId: oid,
        dueAt: '2026-02-31',
      }).success
    ).toBe(false);

    expect(
      createTaskBodySchema.safeParse({
        title: 'Task',
        companyId: oid,
        dueAt: '2026-12-15T10:00:00+05:30',
        extraField: 'nope',
      }).success
    ).toBe(false);
  });

  it('rejects companyId mutation, Overdue, and empty payload on update', () => {
    expect(updateTaskBodySchema.safeParse({}).success).toBe(false);
    expect(
      updateTaskBodySchema.safeParse({ companyId: oid }).success
    ).toBe(false);
    expect(
      updateTaskBodySchema.safeParse({ status: 'Overdue' }).success
    ).toBe(false);
    expect(
      updateTaskBodySchema.safeParse({ leadId: null, status: 'Completed' }).success
    ).toBe(true);
  });

  it('allows Overdue in listTasksQuerySchema filter', () => {
    const parsed = listTasksQuerySchema.safeParse({
      status: 'Overdue',
      sortBy: 'dueAt',
      sortOrder: 'asc',
    });
    expect(parsed.success).toBe(true);
  });
});

describe('Derived Overdue status in APP_TIMEZONE', () => {
  const baseTask = {
    _id: new mongoose.Types.ObjectId(),
    title: 'Midnight rollover check',
    description: null,
    companyId: new mongoose.Types.ObjectId(),
    leadId: null,
    assignedTo: new mongoose.Types.ObjectId(),
    createdBy: new mongoose.Types.ObjectId(),
    status: 'Pending',
    dueAt: new Date('2026-12-15T09:00:00.000+05:30'), // 2026-12-15 IST
    completedAt: null,
    createdAt: new Date('2026-12-10T09:00:00.000Z'),
    updatedAt: new Date('2026-12-10T09:00:00.000Z'),
  };

  it('is NOT overdue at 23:59:59.999 IST on due date, and becomes Overdue at 00:00:00.000 IST next day', () => {
    // 2026-12-15T23:59:59.999+05:30 === 2026-12-15T18:29:59.999Z
    const justBeforeMidnightIst = new Date('2026-12-15T18:29:59.999Z');
    expect(
      isTaskOverdue(baseTask, { now: justBeforeMidnightIst, timeZone: 'Asia/Kolkata' })
    ).toBe(false);

    const beforeDto = toTaskDTO(baseTask, {
      now: justBeforeMidnightIst,
      timeZone: 'Asia/Kolkata',
    });
    expect(beforeDto.persistedStatus).toBe('Pending');
    expect(beforeDto.displayStatus).toBe('Pending');
    expect(beforeDto.isOverdue).toBe(false);

    // 2026-12-16T00:00:00.000+05:30 === 2026-12-15T18:30:00.000Z
    const midnightIst = new Date('2026-12-15T18:30:00.000Z');
    expect(
      isTaskOverdue(baseTask, { now: midnightIst, timeZone: 'Asia/Kolkata' })
    ).toBe(true);

    const afterDto = toTaskDTO(baseTask, {
      now: midnightIst,
      timeZone: 'Asia/Kolkata',
    });
    expect(afterDto.persistedStatus).toBe('Pending');
    expect(afterDto.displayStatus).toBe('Overdue');
    expect(afterDto.isOverdue).toBe(true);
  });

  it('never marks Completed tasks as Overdue even past due date', () => {
    const completedTask = {
      ...baseTask,
      status: 'Completed',
      completedAt: new Date('2026-12-14T10:00:00.000Z'),
    };
    const daysLater = new Date('2026-12-20T12:00:00.000Z');
    const dto = toTaskDTO(completedTask, {
      now: daysLater,
      timeZone: 'Asia/Kolkata',
    });
    expect(dto.persistedStatus).toBe('Completed');
    expect(dto.displayStatus).toBe('Completed');
    expect(dto.isOverdue).toBe(false);
  });
});
