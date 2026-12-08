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

  const response = await apiClient.get('/campaigns', { params: query });
  return response.data;
}

export async function getCampaignById(id) {
  const response = await apiClient.get(`/campaigns/${id}`);
  return response.data.data.campaign;
}

export async function createCampaign(body) {
  const response = await apiClient.post('/campaigns', body);
  return response.data.data.campaign;
}

export async function updateCampaign(id, body) {
  const response = await apiClient.patch(`/campaigns/${id}`, body);
  return response.data.data.campaign;
}

export async function deleteCampaign(id) {
  const response = await apiClient.delete(`/campaigns/${id}`);
  return response.data.data;
}

export async function listCampaignMembers(id, params = {}) {
  const query = {};
  if (params.page) query.page = params.page;
  if (params.pageSize) query.pageSize = params.pageSize;
  if (params.activeOnly !== undefined && params.activeOnly !== '') {
    query.activeOnly = String(params.activeOnly);
  }
  if (params.sortOrder) query.sortOrder = params.sortOrder;

  const response = await apiClient.get(`/campaigns/${id}/members`, {
    params: query,
  });
  return response.data;
}

export async function getCampaignReport(id) {
  const response = await apiClient.get(`/campaigns/${id}/report`);
  return response.data.data;
}
