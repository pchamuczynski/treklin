/**
 * Finding people by name and following them.
 */
import { apiRequest } from '../api/apiClient';

/** @returns {Promise<{ users: Array<{ id: string, name: string, avatarUrl: string | null, following: boolean }> }>} */
export const searchUsers = (query, { signal } = {}) =>
  apiRequest(`/community/users?q=${encodeURIComponent(query)}`, { signal });

export const followUser = (id) => apiRequest(`/community/users/${encodeURIComponent(id)}/follow`, { method: 'POST' });

export const unfollowUser = (id) => apiRequest(`/community/users/${encodeURIComponent(id)}/follow`, { method: 'DELETE' });

export const listFollowers = ({ signal } = {}) => apiRequest('/community/followers', { signal });

export const listFollowing = ({ signal } = {}) => apiRequest('/community/following', { signal });

export const listPersonRoutes = (id, { signal } = {}) =>
  apiRequest(`/community/users/${encodeURIComponent(id)}/routes`, { signal });

export const listEvents = ({ signal } = {}) => apiRequest('/community/events', { signal });

export const dismissEvent = (id) => apiRequest(`/community/events/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const dismissEvents = () => apiRequest('/community/events', { method: 'DELETE' });
