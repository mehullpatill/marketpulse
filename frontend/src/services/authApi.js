import { apiClient } from './apiClient.js';

export async function loginRequest({ email, password }) {
  const payload = await apiClient.post('/auth/login', { email, password });
  return payload.data.user;
}

export async function registerRequest({ name, email, password }) {
  const payload = await apiClient.post('/auth/register', { name, email, password });
  return payload.data.user;
}

export async function fetchCurrentUser() {
  const payload = await apiClient.get('/auth/me');
  return payload.data.user;
}

export async function logoutRequest() {
  await apiClient.post('/auth/logout', {});
}
