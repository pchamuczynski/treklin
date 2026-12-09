/**
 * Accounts: email + password and Google sign-in, backed by the Map Runner API.
 *
 * Without an API (VITE_API_BASE_URL empty) everyone is the local guest and data stays
 * in this browser. Sessions are HttpOnly cookies set by the server; nothing
 * authentication-related is stored by this code.
 *
 * @typedef {{
 *   id: string, name: string, email?: string, avatarUrl?: string | null,
 *   hasPassword?: boolean, googleLinked?: boolean, isAdmin?: boolean,
 *   discoverable?: boolean, allowFollow?: boolean, allowFriendInvites?: boolean,
 *   defaultRouteVisibility?: 'public' | 'friends' | 'private',
 *   isGuest: boolean,
 * }} User
 */
import { config } from '../../config/env';
import { apiRequest } from '../api/apiClient';

/** @type {User} */
export const GUEST_USER = Object.freeze({ id: 'guest', name: 'Guest', isGuest: true });

export const areAccountsAvailable = () => config.features.accounts;
export const isGoogleSignInAvailable = () => config.features.googleSignIn;

const toUser = (user) => ({ ...user, id: String(user.id), isGuest: false });

/** @returns {Promise<User>} */
export const getCurrentUser = async ({ signal } = {}) => {
  if (!areAccountsAvailable()) return GUEST_USER;
  try {
    const { user } = await apiRequest('/auth/me', { signal, authenticated: false });
    return toUser(user);
  } catch (error) {
    if (error?.status === 401) return GUEST_USER;
    throw error;
  }
};

/**
 * Password accounts are not signed in until the confirmation link is opened.
 * @returns {Promise<{ user?: User, notice: string | null, confirmationRequired?: boolean, email?: string }>}
 */
export const register = async ({ email, password, name }) => {
  const body = await apiRequest('/auth/register', { method: 'POST', body: { email, password, name }, authenticated: false });
  if (body.confirmationRequired) return { confirmationRequired: true, email: body.email, notice: null };
  return { user: toUser(body.user), notice: null };
};

/** @returns {Promise<{ user: User, notice: string }>} */
export const confirmEmail = async (token) => {
  const { user } = await apiRequest('/auth/confirm-email', { method: 'POST', body: { token }, authenticated: false });
  return { user: toUser(user), notice: 'Your email address is confirmed.' };
};

export const resendConfirmation = (email) =>
  apiRequest('/auth/confirm-email/resend', { method: 'POST', body: { email }, authenticated: false });

/** @returns {Promise<{ user: User, notice: string | null }>} */
export const logIn = async ({ email, password }) => {
  const { user } = await apiRequest('/auth/login', { method: 'POST', body: { email, password }, authenticated: false });
  return { user: toUser(user), notice: null };
};

/**
 * @param {string} credential  Google ID token from Google Identity Services; verified by the server.
 * @returns {Promise<{ user: User, notice: string | null }>}
 */
export const logInWithGoogle = async (credential) => {
  const { user, notice } = await apiRequest('/auth/google', { method: 'POST', body: { credential }, authenticated: false });
  return { user: toUser(user), notice: notice ?? null };
};

export const logOut = async () => {
  await apiRequest('/auth/logout', { method: 'POST', authenticated: false });
  return GUEST_USER;
};

/** @returns {Promise<User>} */
export const updateAccount = async (body) => {
  const { user } = await apiRequest('/account', { method: 'PATCH', body });
  return toUser(user);
};

export const deleteAccount = async (body) => {
  await apiRequest('/account', { method: 'DELETE', body });
};
