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

export async function updateOwnProfileRequest({ name, email, currentPassword }) {
  const body = {};
  if (name !== undefined) body.name = name;
  if (email !== undefined) body.email = email;
  if (currentPassword !== undefined && currentPassword !== '') {
    body.currentPassword = currentPassword;
  }
  const payload = await apiClient.patch('/users/me', body);
  return payload.data.user;
}

export async function changeOwnPasswordRequest({ currentPassword, newPassword }) {
  await apiClient.patch('/auth/password', { currentPassword, newPassword });
}
