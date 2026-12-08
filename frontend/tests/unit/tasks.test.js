import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildTaskFormPayload,
  canAccessTasks,
  canFilterOrAssignTasks,
  isTaskAssigneeForcedToSelf,
  serializeDueAtInput,
  TASK_CREATE_STATUSES,
  TASK_FILTER_STATUSES,
  TASK_PERSISTED_STATUSES,
  toDateTimeLocalInput,
} from '../../src/features/tasks/taskUtils.js';
import { apiClient } from '../../src/services/apiClient.js';
import {
  buildTaskListQuery,
  createTask,
  deleteTask,
  getTaskById,
  listTasks,
  listActiveTaskAssignees,
  updateTask,
} from '../../src/services/tasksApi.js';
import { getNavItemsForRole, ROLES } from '../../src/utils/navigation.js';

describe('task role capabilities and navigation', () => {
  it('allows Admin, Sales Manager, and Sales Representative and denies Marketing Manager', () => {
    expect(canAccessTasks(ROLES.ADMIN)).toBe(true);
    expect(canAccessTasks(ROLES.SALES_MANAGER)).toBe(true);
    expect(canAccessTasks(ROLES.SALES_REP)).toBe(true);
    expect(canAccessTasks(ROLES.MARKETING_MANAGER)).toBe(false);

    expect(canFilterOrAssignTasks(ROLES.ADMIN)).toBe(true);
    expect(canFilterOrAssignTasks(ROLES.SALES_MANAGER)).toBe(true);
    expect(canFilterOrAssignTasks(ROLES.SALES_REP)).toBe(false);

    expect(isTaskAssigneeForcedToSelf(ROLES.SALES_REP)).toBe(true);
    expect(isTaskAssigneeForcedToSelf(ROLES.SALES_MANAGER)).toBe(false);

    const marketingNav = getNavItemsForRole(ROLES.MARKETING_MANAGER);
    expect(marketingNav.some((item) => item.to === '/app/tasks')).toBe(false);

    const salesRepNav = getNavItemsForRole(ROLES.SALES_REP);
    expect(salesRepNav.find((item) => item.to === '/app/tasks')?.implemented).toBe(true);
  });
});

describe('task status constants and date timezone serialization', () => {
  it('keeps Overdue only in filter statuses and never in create/persisted statuses', () => {
    expect(TASK_FILTER_STATUSES).toContain('Overdue');
    expect(TASK_CREATE_STATUSES).toEqual(['Pending', 'In Progress']);
    expect(TASK_PERSISTED_STATUSES).toEqual(['Pending', 'In Progress', 'Completed']);
  });

  it('serializes dueAt in Asia/Kolkata (+05:30) and preserves IST calendar boundaries', () => {
    // 2026-12-14T19:00:00.000Z is 2026-12-15 00:30 IST (next calendar day in IST)
    expect(toDateTimeLocalInput('2026-12-14T19:00:00.000Z')).toBe('2026-12-15T00:30');
    expect(serializeDueAtInput('2026-12-15T00:30')).toBe(
      '2026-12-15T00:30:00.000+05:30'
    );
    expect(serializeDueAtInput('2026-12-15')).toBe(
      '2026-12-15T18:00:00.000+05:30'
    );
    expect(serializeDueAtInput('2026-02-31T10:00')).toBeNull();
  });
});

describe('buildTaskFormPayload', () => {
  const validBase = {
    title: '  Follow up on Enterprise pricing  ',
    description: '  Send updated commercial terms  ',
    companyId: '660000000000000000000001',
    leadId: '660000000000000000000002',
    assignedTo: '660000000000000000000003',
    status: 'Pending',
    dueAt: '2026-12-15T14:30',
  };

  it('builds sanitized create payload for Admin and excludes createdBy/completedAt', () => {
    const { payload, fieldErrors } = buildTaskFormPayload(
      {
        ...validBase,
        createdBy: 'spoofed',
        completedAt: '2026-12-15T10:00:00Z',
      },
      { isCreate: true, callerRole: ROLES.ADMIN }
    );

    expect(fieldErrors).toEqual({});
    expect(payload).toEqual({
      title: 'Follow up on Enterprise pricing',
      description: 'Send updated commercial terms',
      companyId: '660000000000000000000001',
      leadId: '660000000000000000000002',
      assignedTo: '660000000000000000000003',
      status: 'Pending',
      dueAt: '2026-12-15T14:30:00.000+05:30',
    });
    expect(payload).not.toHaveProperty('createdBy');
    expect(payload).not.toHaveProperty('completedAt');
  });

  it('omits assignedTo for Sales Representative and omits companyId while allowing leadId: null on edit', () => {
    const { payload, fieldErrors } = buildTaskFormPayload(
      {
        ...validBase,
        description: '  ',
        leadId: '',
        assignedTo: '',
        status: 'Completed',
      },
      { isCreate: false, callerRole: ROLES.SALES_REP }
    );

    expect(fieldErrors).toEqual({});
    expect(payload).toEqual({
      title: 'Follow up on Enterprise pricing',
      description: null,
      leadId: null,
      status: 'Completed',
      dueAt: '2026-12-15T14:30:00.000+05:30',
    });
    expect(payload).not.toHaveProperty('companyId');
    expect(payload).not.toHaveProperty('assignedTo');
  });

  it('rejects Overdue status, Completed on create, missing required fields, and max length violations', () => {
    const overdueRes = buildTaskFormPayload(
      { ...validBase, status: 'Overdue' },
      { isCreate: false, callerRole: ROLES.ADMIN }
    );
    expect(overdueRes.payload).toBeNull();
    expect(overdueRes.fieldErrors.status).toBeTruthy();

    const completedCreateRes = buildTaskFormPayload(
      { ...validBase, status: 'Completed' },
      { isCreate: true, callerRole: ROLES.ADMIN }
    );
    expect(completedCreateRes.payload).toBeNull();
    expect(completedCreateRes.fieldErrors.status).toBeTruthy();

    const invalidFieldsRes = buildTaskFormPayload(
      {
        title: 'a'.repeat(201),
        description: 'b'.repeat(2001),
        companyId: '',
        assignedTo: '',
        status: 'Pending',
        dueAt: '',
      },
      { isCreate: true, callerRole: ROLES.SALES_MANAGER }
    );
    expect(invalidFieldsRes.payload).toBeNull();
    expect(invalidFieldsRes.fieldErrors.title).toBeTruthy();
    expect(invalidFieldsRes.fieldErrors.description).toBeTruthy();
    expect(invalidFieldsRes.fieldErrors.companyId).toBeTruthy();
    expect(invalidFieldsRes.fieldErrors.assignedTo).toBeTruthy();
    expect(invalidFieldsRes.fieldErrors.dueAt).toBeTruthy();
  });
});

describe('task assignee lookup', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('loads only Active Admin, Sales Manager, and Sales Representative assignees', async () => {
    const getSpy = vi.spyOn(apiClient, 'get')
      .mockResolvedValueOnce({ data: { items: [{ id: 'a1', role: 'Admin' }] } })
      .mockResolvedValueOnce({ data: { items: [{ id: 'm1', role: 'Sales Manager' }] } })
      .mockResolvedValueOnce({ data: { items: [{ id: 'r1', role: 'Sales Representative' }] } });

    const users = await listActiveTaskAssignees();

    expect(getSpy).toHaveBeenCalledTimes(3);
    expect(getSpy).toHaveBeenNthCalledWith(1, '/users', {
      params: { status: 'Active', role: 'Admin', page: 1, pageSize: 100, sortBy: 'name', sortOrder: 'asc' },
    });
    expect(getSpy).toHaveBeenNthCalledWith(2, '/users', {
      params: { status: 'Active', role: 'Sales Manager', page: 1, pageSize: 100, sortBy: 'name', sortOrder: 'asc' },
    });
    expect(getSpy).toHaveBeenNthCalledWith(3, '/users', {
      params: { status: 'Active', role: 'Sales Representative', page: 1, pageSize: 100, sortBy: 'name', sortOrder: 'asc' },
    });
    expect(users.map((user) => user.role)).toEqual(['Admin', 'Sales Manager', 'Sales Representative']);
  });
});

describe('tasksApi query filtering and endpoint unwrapping', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('omits assignedTo query filter for Sales Representative and keeps it for Admin/Sales Manager', () => {
    const repQuery = buildTaskListQuery(
      { status: 'Overdue', assignedTo: 'u1', q: '  call  ' },
      ROLES.SALES_REP
    );
    expect(repQuery).toEqual({ status: 'Overdue', q: 'call' });
    expect(repQuery).not.toHaveProperty('assignedTo');

    const mgrQuery = buildTaskListQuery(
      { status: 'Overdue', assignedTo: 'u1' },
      ROLES.SALES_MANAGER
    );
    expect(mgrQuery).toEqual({ status: 'Overdue', assignedTo: 'u1' });
  });

  it('calls all five B7 endpoints and unwraps responses correctly', async () => {
    const taskObj = { id: 't1', title: 'Call client', displayStatus: 'Pending' };

    const getSpy = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce({
        data: { items: [taskObj] },
        meta: { pagination: { page: 1, totalPages: 1, totalItems: 1, pageSize: 20 } },
      })
      .mockResolvedValueOnce({ data: { task: taskObj } });

    const postSpy = vi
      .spyOn(apiClient, 'post')
      .mockResolvedValueOnce({ data: { task: taskObj } });
    const patchSpy = vi
      .spyOn(apiClient, 'patch')
      .mockResolvedValueOnce({ data: { task: taskObj } });
    const deleteSpy = vi
      .spyOn(apiClient, 'delete')
      .mockResolvedValueOnce({ data: { deletedTaskId: 't1' } });

    const listed = await listTasks({ page: 1, status: 'Overdue' }, ROLES.ADMIN);
    expect(getSpy).toHaveBeenNthCalledWith(1, '/tasks', {
      params: { page: 1, status: 'Overdue' },
    });
    expect(listed.items).toEqual([taskObj]);
    expect(listed.pagination.totalItems).toBe(1);

    const detail = await getTaskById('t1');
    expect(getSpy).toHaveBeenNthCalledWith(2, '/tasks/t1');
    expect(detail).toEqual(taskObj);

    const created = await createTask({ title: 'Call client' });
    expect(postSpy).toHaveBeenCalledWith('/tasks', { title: 'Call client' });
    expect(created).toEqual(taskObj);

    const updated = await updateTask('t1', { status: 'Completed' });
    expect(patchSpy).toHaveBeenCalledWith('/tasks/t1', { status: 'Completed' });
    expect(updated).toEqual(taskObj);

    const deleted = await deleteTask('t1');
    expect(deleteSpy).toHaveBeenCalledWith('/tasks/t1');
    expect(deleted).toEqual({ deletedTaskId: 't1' });
  });
});
