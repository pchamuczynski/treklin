/**
 * Who may open a route.
 * `friends` is kept so a later friends-only choice does not have to change stored routes.
 * The account default and the route form offer public and private.
 */
export const ROUTE_VISIBILITIES = Object.freeze(['private', 'friends', 'public']);

/** Choices offered when creating a route or setting the account default. */
export const VISIBILITY_CHOICES = Object.freeze(['public', 'private']);

export const DEFAULT_ROUTE_VISIBILITY = 'public';

export const visibilityLabel = (value) => {
  if (value === 'private') return 'Private';
  if (value === 'friends') return 'Friends only';
  return 'Public';
};

/** Missing or unknown values stay public, which is how routes behaved before this choice existed. */
export const normalizeVisibility = (value) => (ROUTE_VISIBILITIES.includes(value) ? value : DEFAULT_ROUTE_VISIBILITY);
