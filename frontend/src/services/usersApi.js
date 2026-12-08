import { apiClient } from './apiClient.js';

export function buildUserListQuery(params = {}) {
  const query = {};
  if (params.page) query.page = params.page;
  if (params.pageSize) query.pageSize = params.pageSize;
  if (params.sortBy) query.sortBy = params.sortBy;
  if (params.sortOrder) query.sortOrder = params.sortOrder;
  if (params.q && String(params.q).trim()) query.q = String(params.q).trim();
  if (params.role) query.role = params.role;
  if (params.status) query.status = params.status;
  return query;
}

export async function listUsers(params = {}) {
  const payload = await apiClient.get('/users', {
    params: buildUserListQuery(params),
  });
  return {
    items: payload.data.items,
    pagination: payload.meta?.pagination || null,
  };
}

export async function listActiveSalesManagers() {
  const { items } = await listUsers({
    role: 'Sales Manager',
    status: 'Active',
    page: 1,
    pageSize: 100,
    sortBy: 'name',
    sortOrder: 'asc',
  });
  return items;
}

export async function listActiveUsers() {
  const { items } = await listUsers({
    status: 'Active',
    page: 1,
    pageSize: 100,
    sortBy: 'name',
    sortOrder: 'asc',
  });
  return items;
}

export async function approveUser(id, body) {
  const payload = await apiClient.post(`/users/${id}/approve`, body);
  return payload.data.user;
}

export async function rejectUser(id) {
  const payload = await apiClient.post(`/users/${id}/reject`, {});
  return payload.data.user;
}

export async function setUserManager(id, managerId) {
  const payload = await apiClient.patch(`/users/${id}/manager`, { managerId });
  return payload.data.user;
}

export async function changeUserRole(id, body) {
  const payload = await apiClient.patch(`/users/${id}/role`, body);
  return payload.data;
}

export async function disableUser(id, { replacementUserId } = {}) {
  const body = { status: 'Disabled' };
  if (replacementUserId) {
    body.replacementUserId = replacementUserId;
  }
  const payload = await apiClient.patch(`/users/${id}/status`, body);
  return payload.data;
}

export async function deleteUser(id, { replacementUserId } = {}) {
  const body = replacementUserId ? { replacementUserId } : {};
  const payload = await apiClient.delete(`/users/${id}`, { data: body });
  return payload.data;
}
