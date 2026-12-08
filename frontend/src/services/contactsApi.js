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

export async function listContacts(params = {}) {
  const payload = await apiClient.get('/contacts', { params: cleanParams(params) });
  return {
    items: payload.data.items,
    pagination: payload.meta.pagination,
  };
}

export async function getContactById(id) {
  const payload = await apiClient.get(`/contacts/${id}`);
  return payload.data.contact;
}

export async function createContact(body) {
  const payload = await apiClient.post('/contacts', body);
  return payload.data.contact;
}

export async function updateContact(id, body) {
  const payload = await apiClient.patch(`/contacts/${id}`, body);
  return payload.data.contact;
}

export async function deleteContact(id, { replacementContactId } = {}) {
  const body = replacementContactId ? { replacementContactId } : {};
  const payload = await apiClient.delete(`/contacts/${id}`, { data: body });
  return payload.data;
}
