import { apiClient } from './apiClient.js';

function cleanDateParams(params = {}) {
  const cleaned = {};
  if (params.from) cleaned.from = params.from;
  if (params.to) cleaned.to = params.to;
  return cleaned;
}

export async function getSalesAnalytics(params = {}) {
  const payload = await apiClient.get('/analytics/sales', {
    params: cleanDateParams(params),
  });
  return payload.data;
}

export async function getMarketingAnalytics(params = {}) {
  const payload = await apiClient.get('/analytics/marketing', {
    params: cleanDateParams(params),
  });
  return payload.data;
}
