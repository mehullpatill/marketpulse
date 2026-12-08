import { canFilterOrAssignTasks } from '../features/tasks/taskUtils.js';
import { apiClient } from './apiClient.js';

function cleanParams(params = {}) {
  const cleaned = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

export function buildTaskListQuery(params = {}, callerRole = null) {
  const query = {};
  if (params.page) query.page = params.page;
  if (params.pageSize) query.pageSize = params.pageSize;
  if (params.sortBy) query.sortBy = params.sortBy;
  if (params.sortOrder) query.sortOrder = params.sortOrder;
  if (params.q && String(params.q).trim()) query.q = String(params.q).trim();
  if (params.status) query.status = params.status;
  if (params.companyId) query.companyId = params.companyId;
  if (params.leadId) query.leadId = params.leadId;
  if (params.dueFrom) query.dueFrom = params.dueFrom;
  if (params.dueTo) query.dueTo = params.dueTo;

  if (params.assignedTo && canFilterOrAssignTasks(callerRole)) {
    query.assignedTo = params.assignedTo;
  }

  return cleanParams(query);
}


export async function listActiveTaskAssignees() {
  const roles = ['Admin', 'Sales Manager', 'Sales Representative'];
  const responses = await Promise.all(
    roles.map((role) =>
      apiClient.get('/users', {
        params: {
          status: 'Active',
          role,
          page: 1,
          pageSize: 100,
          sortBy: 'name',
          sortOrder: 'asc',
        },
      })
    )
  );

  return responses.flatMap((response) => response.data.items || []);
}

export async function listTasks(params = {}, callerRole = null) {
  const payload = await apiClient.get('/tasks', {
    params: buildTaskListQuery(params, callerRole),
  });
  return {
    items: payload.data.items,
    pagination: payload.meta?.pagination || null,
  };
}

export async function getTaskById(id) {
  const payload = await apiClient.get(`/tasks/${id}`);
  return payload.data.task;
}

export async function createTask(body) {
  const payload = await apiClient.post('/tasks', body);
  return payload.data.task;
}

export async function updateTask(id, body) {
  const payload = await apiClient.patch(`/tasks/${id}`, body);
  return payload.data.task;
}

export async function deleteTask(id) {
  const payload = await apiClient.delete(`/tasks/${id}`);
  return payload.data;
}
