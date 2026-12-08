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

export async function listLeads(params = {}) {
  const payload = await apiClient.get('/leads', { params: cleanParams(params) });
  return {
    items: payload.data.items,
    pagination: payload.meta.pagination,
  };
}

export async function getLeadById(id) {
  const payload = await apiClient.get(`/leads/${id}`);
  return payload.data.lead;
}

export async function createLead(body) {
  const payload = await apiClient.post('/leads', body);
  return payload.data.lead;
}

export async function updateLead(id, body) {
  const payload = await apiClient.put(`/leads/${id}`, body);
  return payload.data.lead;
}

export async function assignLead(id, assignedTo) {
  const payload = await apiClient.patch(`/leads/${id}/assign`, { assignedTo });
  return payload.data.lead;
}

export async function addLeadNote(id, body) {
  const payload = await apiClient.post(`/leads/${id}/notes`, { body });
  return payload.data.note;
}

export async function listActiveAssignableUsers() {
  const payload = await apiClient.get('/users', {
    params: { status: 'Active', page: 1, pageSize: 100, sortBy: 'name', sortOrder: 'asc' },
  });
  return payload.data.items.filter(
    (u) => u.role === 'Sales Representative' || u.role === 'Sales Manager'
  );
}

export async function listCampaignMetadata() {
  const payload = await apiClient.get('/campaigns', {
    params: { page: 1, pageSize: 100, sortBy: 'name', sortOrder: 'asc' },
  });
  return payload.data.items;
}
