import { Company } from '../models/Company.js';
import { Lead } from '../models/Lead.js';
import { Task } from '../models/Task.js';
import { User } from '../models/User.js';
import {
  AppError,
  createValidationError,
  ERROR_CODES,
} from '../utils/errors.js';
import { buildPaginationMeta, parsePaginationQuery } from '../utils/pagination.js';
import {
  compareCalendarDates,
  DEFAULT_TIMEZONE,
  endOfCalendarDay,
  startOfCalendarDay,
} from '../utils/timezone.js';
import { getAccessibleActiveCompanyIds } from './companyService.js';

const TASK_SORT_FIELDS = ['dueAt', 'status', 'createdAt', 'updatedAt'];
const ISO_DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getCallerId(caller) {
  return (caller._id ?? caller.id).toString();
}

function resolveNow(options = {}) {
  if (options.now instanceof Date) return options.now;
  if (typeof options.nowProvider === 'function') return options.nowProvider();
  return new Date();
}

function parseTaskDateInput(value, { endOfDayForDateOnly = true, timeZone = DEFAULT_TIMEZONE } = {}) {
  const trimmed = String(value).trim();
  if (ISO_DATE_ONLY_REGEX.test(trimmed)) {
    return endOfDayForDateOnly
      ? endOfCalendarDay(trimmed, timeZone)
      : startOfCalendarDay(trimmed, timeZone);
  }
  return new Date(trimmed);
}

export function isTaskOverdue(task, { now = new Date(), timeZone = DEFAULT_TIMEZONE } = {}) {
  if (!task || task.status === 'Completed') {
    return false;
  }
  return compareCalendarDates(task.dueAt, now, timeZone) < 0;
}

export function toTaskDTO(task, { now = new Date(), timeZone = DEFAULT_TIMEZONE } = {}) {
  const overdue = isTaskOverdue(task, { now, timeZone });
  return {
    id: task._id.toString(),
    title: task.title,
    description: task.description ?? null,
    companyId: task.companyId.toString(),
    leadId: task.leadId ? task.leadId.toString() : null,
    assignedTo: task.assignedTo.toString(),
    createdBy: task.createdBy.toString(),
    persistedStatus: task.status,
    displayStatus: overdue ? 'Overdue' : task.status,
    isOverdue: overdue,
    dueAt: task.dueAt.toISOString(),
    completedAt: task.completedAt ? task.completedAt.toISOString() : null,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}

function assertTaskRole(caller) {
  if (
    !caller ||
    (caller.role !== 'Admin' &&
      caller.role !== 'Sales Manager' &&
      caller.role !== 'Sales Representative')
  ) {
    throw new AppError(
      403,
      ERROR_CODES.FORBIDDEN,
      'You do not have permission to access tasks.'
    );
  }
}

async function getAllowedAssigneeIdsForCaller(caller) {
  if (caller.role === 'Admin') {
    return null;
  }

  const callerId = getCallerId(caller);
  if (caller.role === 'Sales Representative') {
    return [callerId];
  }

  // Sales Manager: self + direct-report Sales Representatives
  const directReports = await User.find({
    managerId: callerId,
    role: 'Sales Representative',
  })
    .select('_id')
    .lean();

  return [callerId, ...directReports.map((u) => u._id.toString())];
}

async function validateTaskAssignee(assigneeId, caller) {
  const targetUser = await User.findById(assigneeId)
    .select('role status managerId')
    .lean();

  if (!targetUser || targetUser.status !== 'Active') {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      'assignedTo must reference an Active eligible user.'
    );
  }

  if (caller.role === 'Admin') {
    if (
      targetUser.role !== 'Admin' &&
      targetUser.role !== 'Sales Manager' &&
      targetUser.role !== 'Sales Representative'
    ) {
      throw new AppError(
        409,
        ERROR_CODES.CONFLICT,
        'assignedTo must reference an Active Admin, Sales Manager, or Sales Representative.'
      );
    }
    return targetUser._id;
  }

  if (caller.role === 'Sales Manager') {
    const callerId = getCallerId(caller);
    const isSelf = targetUser._id.toString() === callerId;
    const isDirectReportRep =
      targetUser.role === 'Sales Representative' &&
      targetUser.managerId &&
      targetUser.managerId.toString() === callerId;

    if (!isSelf && !isDirectReportRep) {
      throw new AppError(
        409,
        ERROR_CODES.CONFLICT,
        'Sales Managers may only assign tasks to themselves or their direct-report Sales Representatives.'
      );
    }
    return targetUser._id;
  }

  throw new AppError(
    403,
    ERROR_CODES.FORBIDDEN,
    'Sales Representatives cannot reassign tasks.'
  );
}

async function validateTaskLead(leadId, companyId, caller) {
  if (leadId === null || leadId === undefined) {
    return null;
  }

  const lead = await Lead.findById(leadId).select('companyId assignedTo').lean();
  if (!lead) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Lead not found.');
  }

  if (lead.companyId.toString() !== companyId.toString()) {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      'leadId must belong to the same company as the task.'
    );
  }

  // Ensure lead is accessible within caller scope (Company is already verified active)
  if (caller.role === 'Sales Representative') {
    const callerId = getCallerId(caller);
    if (!lead.assignedTo || lead.assignedTo.toString() !== callerId) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Lead not found.');
    }
  } else if (caller.role === 'Sales Manager') {
    const accessibleCompanyIds = await getAccessibleActiveCompanyIds(caller, companyId);
    const allowedAssignees = await getAllowedAssigneeIdsForCaller(caller);
    const isUnassigned = !lead.assignedTo;
    const isLeadInTeam =
      Boolean(lead.assignedTo) &&
      allowedAssignees.includes(lead.assignedTo.toString());
    if (!isLeadInTeam && !(isUnassigned && accessibleCompanyIds.length > 0)) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Lead not found.');
    }
  }

  return lead._id;
}

async function findScopedActiveTaskOrThrow(taskId, caller) {
  assertTaskRole(caller);

  const task = await Task.findById(taskId);
  if (!task) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Task not found.');
  }

  const companyIsActive = await Company.exists({
    _id: task.companyId,
    archivedAt: null,
  });
  if (!companyIsActive) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Task not found.');
  }

  const allowedAssignees = await getAllowedAssigneeIdsForCaller(caller);
  if (
    allowedAssignees !== null &&
    !allowedAssignees.includes(task.assignedTo.toString())
  ) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Task not found.');
  }

  return task;
}

export async function listTasks(query, caller, options = {}) {
  assertTaskRole(caller);

  const timeZone = options.timeZone || DEFAULT_TIMEZONE;
  const now = resolveNow(options);

  const { page, pageSize, sortBy, sortOrder } = parsePaginationQuery(query, {
    allowedSortFields: TASK_SORT_FIELDS,
    defaultSortBy: 'dueAt',
    defaultSortOrder: 'asc',
  });

  const activeCompanyIds = await getAccessibleActiveCompanyIds(
    { role: 'Admin' },
    query.companyId
  );

  const allowedAssignees = await getAllowedAssigneeIdsForCaller(caller);

  if (query.assignedTo) {
    if (caller.role === 'Sales Representative') {
      if (query.assignedTo !== getCallerId(caller)) {
        throw new AppError(
          403,
          ERROR_CODES.FORBIDDEN,
          'Sales Representatives can only view their own tasks.'
        );
      }
    } else if (
      allowedAssignees !== null &&
      !allowedAssignees.includes(query.assignedTo)
    ) {
      throw new AppError(
        403,
        ERROR_CODES.FORBIDDEN,
        'You do not have permission to filter by this assignee.'
      );
    }
  }

  const clauses = [{ companyId: { $in: activeCompanyIds } }];

  if (query.assignedTo) {
    clauses.push({ assignedTo: query.assignedTo });
  } else if (allowedAssignees !== null) {
    clauses.push({ assignedTo: { $in: allowedAssignees } });
  }

  if (query.leadId) {
    clauses.push({ leadId: query.leadId });
  }

  if (query.q && query.q.trim()) {
    clauses.push({
      title: { $regex: escapeRegex(query.q.trim()), $options: 'i' },
    });
  }

  if (query.status === 'Overdue') {
    const todayStart = startOfCalendarDay(now, timeZone);
    clauses.push({
      status: { $in: ['Pending', 'In Progress'] },
      dueAt: { $lt: todayStart },
    });
  } else if (query.status) {
    clauses.push({ status: query.status });
  }

  if (query.dueFrom || query.dueTo) {
    const dueRange = {};
    if (query.dueFrom) {
      dueRange.$gte = parseTaskDateInput(query.dueFrom, {
        endOfDayForDateOnly: false,
        timeZone,
      });
    }
    if (query.dueTo) {
      dueRange.$lte = parseTaskDateInput(query.dueTo, {
        endOfDayForDateOnly: true,
        timeZone,
      });
    }
    clauses.push({ dueAt: dueRange });
  }

  const filter = clauses.length === 1 ? clauses[0] : { $and: clauses };
  const sortDirection = sortOrder === 'desc' ? -1 : 1;

  const [totalItems, tasks] = await Promise.all([
    Task.countDocuments(filter),
    Task.find(filter)
      .sort({ [sortBy]: sortDirection, _id: sortDirection })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean(),
  ]);

  return {
    items: tasks.map((task) => toTaskDTO(task, { now, timeZone })),
    pagination: buildPaginationMeta({ page, pageSize, totalItems }),
  };
}

export async function createTask(body, caller, options = {}) {
  assertTaskRole(caller);

  const timeZone = options.timeZone || DEFAULT_TIMEZONE;
  const now = resolveNow(options);
  const callerId = getCallerId(caller);

  const accessibleCompanyIds = await getAccessibleActiveCompanyIds(
    caller,
    body.companyId
  );
  if (accessibleCompanyIds.length === 0) {
    throw new AppError(
      404,
      ERROR_CODES.NOT_FOUND,
      'Company not found or not accessible.'
    );
  }

  let resolvedAssigneeId;
  if (caller.role === 'Sales Representative') {
    resolvedAssigneeId = callerId;
  } else {
    if (!body.assignedTo) {
      throw createValidationError(
        { assignedTo: ['assignedTo is required.'] },
        'assignedTo is required for Admin and Sales Manager.'
      );
    }
    resolvedAssigneeId = await validateTaskAssignee(body.assignedTo, caller);
  }

  const resolvedLeadId = await validateTaskLead(
    body.leadId,
    body.companyId,
    caller
  );

  const dueAt = parseTaskDateInput(body.dueAt, {
    endOfDayForDateOnly: true,
    timeZone,
  });

  const task = await Task.create({
    title: body.title.trim(),
    description: body.description ?? null,
    companyId: body.companyId,
    leadId: resolvedLeadId,
    assignedTo: resolvedAssigneeId,
    createdBy: callerId,
    status: body.status || 'Pending',
    dueAt,
    completedAt: null,
  });

  return toTaskDTO(task, { now, timeZone });
}

export async function getTaskById(taskId, caller, options = {}) {
  const timeZone = options.timeZone || DEFAULT_TIMEZONE;
  const now = resolveNow(options);

  const task = await findScopedActiveTaskOrThrow(taskId, caller);
  return toTaskDTO(task, { now, timeZone });
}

export async function updateTask(taskId, body, caller, options = {}) {
  const timeZone = options.timeZone || DEFAULT_TIMEZONE;
  const now = resolveNow(options);

  const task = await findScopedActiveTaskOrThrow(taskId, caller);

  if (body.assignedTo !== undefined) {
    if (caller.role === 'Sales Representative') {
      throw new AppError(
        403,
        ERROR_CODES.FORBIDDEN,
        'Sales Representatives cannot reassign tasks.'
      );
    }
    task.assignedTo = await validateTaskAssignee(body.assignedTo, caller);
  }

  if (body.leadId !== undefined) {
    task.leadId = await validateTaskLead(body.leadId, task.companyId, caller);
  }

  if (body.title !== undefined) {
    task.title = body.title.trim();
  }

  if (body.description !== undefined) {
    task.description = body.description;
  }

  if (body.dueAt !== undefined) {
    task.dueAt = parseTaskDateInput(body.dueAt, {
      endOfDayForDateOnly: true,
      timeZone,
    });
  }

  if (body.status !== undefined) {
    const previousStatus = task.status;
    task.status = body.status;
    if (body.status === 'Completed' && previousStatus !== 'Completed') {
      task.completedAt = now;
    } else if (body.status !== 'Completed' && previousStatus === 'Completed') {
      task.completedAt = null;
    }
  }

  await task.save();
  return toTaskDTO(task, { now, timeZone });
}

export async function deleteTask(taskId, caller) {
  const task = await findScopedActiveTaskOrThrow(taskId, caller);
  await Task.deleteOne({ _id: task._id });
  return { deletedTaskId: task._id.toString() };
}
