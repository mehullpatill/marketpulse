import { canManageCampaigns } from '../features/campaigns/campaignUtils.js';
import { apiClient } from './apiClient.js';

export async function listCampaigns(params = {}, callerRole = null) {
  const query = {};
  if (params.page) query.page = params.page;
  if (params.pageSize) query.pageSize = params.pageSize;
  if (params.sortBy) query.sortBy = params.sortBy;
  if (params.sortOrder) query.sortOrder = params.sortOrder;
  if (params.q && params.q.trim()) query.q = params.q.trim();
  if (params.status) query.status = params.status;
  if (params.targetMetric && canManageCampaigns(callerRole)) {
    query.targetMetric = params.targetMetric;
  }

  const payload = await apiClient.get('/campaigns', { params: query });
  return payload;
}

export async function getCampaignById(id) {
  const payload = await apiClient.get(`/campaigns/${id}`);
  return payload.data.campaign;
}

export async function createCampaign(body) {
  const payload = await apiClient.post('/campaigns', body);
  return payload.data.campaign;
}

export async function updateCampaign(id, body) {
  const payload = await apiClient.patch(`/campaigns/${id}`, body);
  return payload.data.campaign;
}

export async function deleteCampaign(id) {
  const payload = await apiClient.delete(`/campaigns/${id}`);
  return payload.data;
}

export async function listCampaignMembers(id, params = {}) {
  const query = {};
  if (params.page) query.page = params.page;
  if (params.pageSize) query.pageSize = params.pageSize;
  if (params.activeOnly !== undefined && params.activeOnly !== '') {
    query.activeOnly = String(params.activeOnly);
  }
  if (params.sortOrder) query.sortOrder = params.sortOrder;

  const payload = await apiClient.get(`/campaigns/${id}/members`, {
    params: query,
  });
  return payload;
}

export async function getCampaignReport(id) {
  const payload = await apiClient.get(`/campaigns/${id}/report`);
  return payload.data;
}
