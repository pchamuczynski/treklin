/**
 * Finding people by name, following them, and inviting them to be friends.
 */
import { apiRequest } from '../api/apiClient';

export const COMMUNITY_CHANGED = 'treklin-community-changed';

/** Tells the bell and the Community tab to load friends and events again. */
export const notifyCommunityChanged = () => {
  window.dispatchEvent(new Event(COMMUNITY_CHANGED));
};

/** @returns {Promise<{ users: Array<{ id: string, name: string, avatarUrl: string | null, following: boolean }> }>} */
export const searchUsers = (query, { signal } = {}) =>
  apiRequest(`/community/users?q=${encodeURIComponent(query)}`, { signal });

export const followUser = (id) => apiRequest(`/community/users/${encodeURIComponent(id)}/follow`, { method: 'POST' });

export const unfollowUser = (id) => apiRequest(`/community/users/${encodeURIComponent(id)}/follow`, { method: 'DELETE' });

export const listFollowers = ({ signal } = {}) => apiRequest('/community/followers', { signal });

export const listFollowing = ({ signal } = {}) => apiRequest('/community/following', { signal });

export const listPersonRoutes = (id, { signal } = {}) =>
  apiRequest(`/community/users/${encodeURIComponent(id)}/routes`, { signal });

export const listFriendships = ({ signal } = {}) => apiRequest('/community/friends', { signal });

export const inviteFriend = (id) => apiRequest(`/community/users/${encodeURIComponent(id)}/friend`, { method: 'POST' });

export const acceptFriend = (id) => apiRequest(`/community/users/${encodeURIComponent(id)}/friend/accept`, { method: 'POST' });

export const rejectFriend = (id) => apiRequest(`/community/users/${encodeURIComponent(id)}/friend/reject`, { method: 'POST' });

export const removeFriend = (id) => apiRequest(`/community/users/${encodeURIComponent(id)}/friend`, { method: 'DELETE' });

export const listEvents = ({ signal } = {}) => apiRequest('/community/events', { signal });

export const dismissEvent = (id) => apiRequest(`/community/events/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const dismissEvents = () => apiRequest('/community/events', { method: 'DELETE' });
