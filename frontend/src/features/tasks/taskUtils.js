import { ROLES } from '../../utils/navigation.js';
import {
  APP_TIMEZONE,
  isValidCalendarDate,
} from '../campaigns/campaignUtils.js';

export const TASK_PERSISTED_STATUSES = Object.freeze([
  'Pending',
  'In Progress',
  'Completed',
]);

export const TASK_CREATE_STATUSES = Object.freeze(['Pending', 'In Progress']);

export const TASK_FILTER_STATUSES = Object.freeze([
  'Pending',
  'In Progress',
  'Completed',
  'Overdue',
]);

export const TASK_SORT_OPTIONS = Object.freeze([
  { value: 'dueAt', label: 'Due Date' },
  { value: 'status', label: 'Status' },
  { value: 'createdAt', label: 'Created Date' },
  { value: 'updatedAt', label: 'Updated Date' },
]);

export function canAccessTasks(role) {
  return (
    role === ROLES.ADMIN ||
    role === ROLES.SALES_MANAGER ||
    role === ROLES.SALES_REP
  );
}

export function canFilterOrAssignTasks(role) {
  return role === ROLES.ADMIN || role === ROLES.SALES_MANAGER;
}

export function isTaskAssigneeForcedToSelf(role) {
  return role === ROLES.SALES_REP;
}

const istDateTimePartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const istDisplayFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: APP_TIMEZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function toDateTimeLocalInput(value) {
  if (!value) return '';
  const trimmed = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed}T09:00`;
  }
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return '';

  const parts = istDateTimePartsFormatter.formatToParts(date);
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }
  const hour = map.hour === '24' ? '00' : map.hour;
  return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute}`;
}

export function formatTaskDueDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return istDisplayFormatter.format(date);
}

export function serializeDueAtInput(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    if (!isValidCalendarDate(trimmed)) return null;
    return `${trimmed}T18:00:00.000+05:30`;
  }

  const dtMatch = trimmed.match(
    /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/
  );
  if (dtMatch) {
    const [, datePart, hhStr, mmStr, ssStr = '00'] = dtMatch;
    if (!isValidCalendarDate(datePart)) return null;
    const hh = Number(hhStr);
    const mm = Number(mmStr);
    const ss = Number(ssStr);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) {
      return null;
    }
    return `${datePart}T${hhStr}:${mmStr}:${ssStr}.000+05:30`;
  }

  // Already timezone-qualified ISO-8601 timestamp
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(trimmed)) {
    const datePart = trimmed.slice(0, 10);
    if (!isValidCalendarDate(datePart)) return null;
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return null;
    return trimmed;
  }

  return null;
}

export function getTaskDisplayStatus(task) {
  if (!task) return 'Pending';
  return task.displayStatus || task.persistedStatus || task.status || 'Pending';
}

export function getTaskPersistedStatus(task) {
  if (!task) return 'Pending';
  return task.persistedStatus || task.status || 'Pending';
}

export function getTaskStatusBadgeClass(status) {
  switch (status) {
    case 'Completed':
      return 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200';
    case 'Overdue':
      return 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200';
    case 'In Progress':
      return 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200';
    case 'Pending':
    default:
      return 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200';
  }
}

export function buildTaskFormPayload(
  formState,
  { isCreate = false, callerRole } = {}
) {
  const fieldErrors = {};

  const title = String(formState.title || '').trim();
  if (!title) {
    fieldErrors.title = ['Task title is required.'];
  } else if (title.length > 200) {
    fieldErrors.title = ['Task title must not exceed 200 characters.'];
  }

  const descriptionRaw =
    formState.description === null || formState.description === undefined
      ? ''
      : String(formState.description).trim();
  if (descriptionRaw.length > 2000) {
    fieldErrors.description = ['Description must not exceed 2000 characters.'];
  }

  const companyId = String(formState.companyId || '').trim();
  if (isCreate && !companyId) {
    fieldErrors.companyId = ['Company is required.'];
  }

  const status = String(formState.status || 'Pending').trim();
  if (status === 'Overdue') {
    fieldErrors.status = ['Overdue is derived automatically and cannot be submitted.'];
  } else {
    const allowedStatuses = isCreate
      ? TASK_CREATE_STATUSES
      : TASK_PERSISTED_STATUSES;
    if (!allowedStatuses.includes(status)) {
      fieldErrors.status = [
        isCreate
          ? 'New tasks must start as Pending or In Progress.'
          : 'Select a valid task status.',
      ];
    }
  }

  const serializedDueAt = serializeDueAtInput(formState.dueAt);
  if (!String(formState.dueAt || '').trim()) {
    fieldErrors.dueAt = ['Due date and time are required.'];
  } else if (!serializedDueAt) {
    fieldErrors.dueAt = ['Enter a valid calendar date and time.'];
  }

  const assignedTo = String(formState.assignedTo || '').trim();
  if (canFilterOrAssignTasks(callerRole) && !assignedTo) {
    fieldErrors.assignedTo = ['Assignee is required.'];
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { payload: null, fieldErrors };
  }

  const payload = {
    title,
    status,
    dueAt: serializedDueAt,
  };

  if (isCreate) {
    payload.companyId = companyId;
  }

  if (descriptionRaw) {
    payload.description = descriptionRaw;
  } else if (!isCreate) {
    payload.description = null;
  }

  const leadId = String(formState.leadId || '').trim();
  if (leadId) {
    payload.leadId = leadId;
  } else if (!isCreate) {
    payload.leadId = null;
  }

  if (canFilterOrAssignTasks(callerRole) && assignedTo) {
    payload.assignedTo = assignedTo;
  }

  return { payload, fieldErrors: {} };
}
