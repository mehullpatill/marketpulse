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

export async function listCompanies(params = {}) {
  const payload = await apiClient.get('/companies', { params: cleanParams(params) });
  return {
    items: payload.data.items,
    pagination: payload.meta.pagination,
  };
}

export async function getCompanyById(id, { includeArchived = false } = {}) {
  const params = includeArchived ? { includeArchived: 'true' } : undefined;
  const payload = await apiClient.get(`/companies/${id}`, { params });
  return payload.data.company;
}

export async function createCompany(body) {
  const payload = await apiClient.post('/companies', body);
  return payload.data.company;
}

export async function updateCompany(id, body) {
  const payload = await apiClient.patch(`/companies/${id}`, body);
  return payload.data.company;
}

export async function archiveCompany(id) {
  const payload = await apiClient.delete(`/companies/${id}`);
  return payload.data;
}

export async function restoreCompany(id) {
  const payload = await apiClient.post(`/companies/${id}/restore`, {});
  return payload.data.company;
}

export async function assignCompanyOwner(id, ownerId) {
  const payload = await apiClient.patch(`/companies/${id}/owner`, {
    ownerId: ownerId || null,
  });
  return payload.data.company;
}
