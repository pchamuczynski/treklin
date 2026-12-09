/**
 * Who may open a route.
 * Public routes are open to people you follow and people who follow you.
 * Friends only routes are open to an accepted friend.
 */
import { translate } from '../i18n/translate.js';

export const ROUTE_VISIBILITIES = Object.freeze(['private', 'friends', 'public']);

/** Choices offered when creating a route or setting the account default. */
export const VISIBILITY_CHOICES = Object.freeze(['public', 'friends', 'private']);

export const DEFAULT_ROUTE_VISIBILITY = 'public';

export const visibilityLabel = (value) => {
  if (value === 'private') return translate('visibility.justMe');
  if (value === 'friends') return translate('visibility.friends');
  return translate('visibility.everyone');
};

/** Missing or unknown values stay public, which is how routes behaved before this choice existed. */
export const normalizeVisibility = (value) => (ROUTE_VISIBILITIES.includes(value) ? value : DEFAULT_ROUTE_VISIBILITY);
