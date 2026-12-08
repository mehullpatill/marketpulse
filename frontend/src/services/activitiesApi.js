import { apiClient } from './apiClient.js';

export const ACTIVITY_EVENT_LABELS = Object.freeze({
  homepage_visit: 'Homepage visit',
  product_page_visit: 'Product page visit',
  pricing_page_visit: 'Pricing page visit',
  brochure_download: 'Brochure download',
  contact_form_submission: 'Contact form submission',
  repeat_visit: 'Repeat visit',
});

export function canViewActivities(role) {
  return (
    role === 'Admin' ||
    role === 'Sales Manager' ||
    role === 'Sales Representative'
  );
}

export async function listActivities(params = {}) {
  const cleaned = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      cleaned[key] = value;
    }
  }
  const payload = await apiClient.get('/activities', { params: cleaned });
  return {
    items: payload.data.items || [],
    pagination: payload.meta?.pagination || null,
  };
}
