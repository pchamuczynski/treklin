/**
 * Route model and rules.
 *
 * @typedef {object} RouteGeometry
 * @property {Array<[number, number]>} coordinates  `[lat, lng]` points.
 * @property {number} distance  Meters along the road network.
 * @property {number} duration  Seconds (as estimated by the routing provider).
 * @property {string} provider  Routing provider id.
 *
 * @typedef {RouteGeometry & {
 *   id: string,
 *   name: string,
 *   from: string,
 *   to: string,
 *   via: Array<{ name: string, point: [number, number] | null }>,
 *   activities: string[],   // supported activities (see activities.js) this route counts
 *   autoImport: import('./autoImport').AutoImportSettings,
 *   workouts: import('./workout').Workout[],
 *   visibility: 'public' | 'private' | 'friends',
 *   deadline: string | null,  // local calendar day `YYYY-MM-DD`, or none
 *   createdAt: string,
 * }} Route
 */
import { isValidCoordinate } from '../lib/geo.js';
import { createId } from '../lib/id.js';
import { normalizeActivities } from './activities.js';
import { resolveAutoImport, validateAutoImport } from './autoImport.js';
import { normalizeVisibility } from './visibility.js';
import { isValidIsoDate, sortWorkoutsByDate, totalDistance } from './workout.js';

export const ROUTE_LIMITS = Object.freeze({
  MAX_NAME_LENGTH: 100,
  MAX_LOCATION_LENGTH: 200,
  MAX_COORDINATES: 50_000,
  MAX_VIA: 8,
});

export const DEFAULT_ROUTE_ACTIVITIES = Object.freeze(['Running']);

/** Collapses whitespace and strips control characters from user-entered text. */
export const cleanText = (value, maxLength) =>
  String(value ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);

/** Place names between the start and the finish, with the map point when one was chosen. */
export const cleanVia = (via) => {
  if (!Array.isArray(via)) return [];
  const stops = [];
  for (const item of via) {
    if (stops.length >= ROUTE_LIMITS.MAX_VIA) break;
    const name = cleanText(typeof item === 'string' ? item : item?.name, ROUTE_LIMITS.MAX_LOCATION_LENGTH);
    if (!name) continue;
    const pair = Array.isArray(item?.point) ? item.point : null;
    stops.push({ name, point: isValidCoordinate(pair) ? [pair[0], pair[1]] : null });
  }
  return stops;
};

/** A calendar day, or null when the route has no deadline. */
export const cleanDeadline = (value) => (isValidIsoDate(value) ? value : null);

/**
 * Local instant when a deadline day is over: the start of the next calendar day.
 * @param {string} isoDate
 */
const deadlineEnd = (isoDate) => {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day + 1).getTime();
};

/**
 * How a deadline should be drawn. `soon` means less than 10% of the time from
 * creation to the deadline is left. `overdue` means that day has ended.
 * @returns {{ deadline: string, state: 'ok' | 'soon' | 'overdue', remainingMs: number } | null}
 */
export const deadlineView = (route, now = new Date()) => {
  const deadline = cleanDeadline(route?.deadline);
  if (!deadline) return null;
  const end = deadlineEnd(deadline);
  const start = new Date(route.createdAt).getTime();
  const remainingMs = end - now.getTime();
  if (remainingMs <= 0) return { deadline, state: 'overdue', remainingMs };
  const total = end - (Number.isFinite(start) ? start : now.getTime());
  const state = total <= 0 || remainingMs / total < 0.1 ? 'soon' : 'ok';
  return { deadline, state, remainingMs };
};

export const validateRouteInput = ({ from, to, activities, autoImport, deadline }) => {
  const errors = {};
  if (!cleanText(from, ROUTE_LIMITS.MAX_LOCATION_LENGTH)) errors.from = 'Enter a start location';
  if (!cleanText(to, ROUTE_LIMITS.MAX_LOCATION_LENGTH)) errors.to = 'Enter a destination';
  if (normalizeActivities(activities).length === 0) errors.activities = 'Select at least one activity';
  const autoImportError = validateAutoImport(autoImport);
  if (autoImportError) errors.autoImport = autoImportError;
  if (deadline && !isValidIsoDate(deadline)) errors.deadline = 'Enter a valid date';
  return errors;
};

const buildDetails = ({ name, from, to, via, activities }) => {
  const cleanFrom = cleanText(from, ROUTE_LIMITS.MAX_LOCATION_LENGTH);
  const cleanTo = cleanText(to, ROUTE_LIMITS.MAX_LOCATION_LENGTH);
  return {
    name: cleanText(name, ROUTE_LIMITS.MAX_NAME_LENGTH) || `${cleanFrom} → ${cleanTo}`.slice(0, ROUTE_LIMITS.MAX_NAME_LENGTH),
    from: cleanFrom,
    to: cleanTo,
    via: cleanVia(via),
    activities: normalizeActivities(activities),
  };
};

const pickGeometry = ({ coordinates, distance, duration, provider }) => ({ coordinates, distance, duration, provider });

/** @returns {Route} */
export const createRoute = (details, geometry, now = new Date()) => {
  const clean = buildDetails(details);
  return {
    id: createId(),
    ...clean,
    ...pickGeometry(geometry),
    autoImport: resolveAutoImport(null, details.autoImport, now, clean.activities),
    workouts: [],
    visibility: normalizeVisibility(details.visibility),
    deadline: cleanDeadline(details.deadline),
    createdAt: new Date().toISOString(),
  };
};

/** Applies edited details and (optionally recalculated) geometry, keeping id and workouts. */
export const updateRoute = (route, details, geometry = route, now = new Date()) => {
  const clean = buildDetails(details);
  return {
    ...route,
    ...clean,
    ...pickGeometry(geometry),
    autoImport: resolveAutoImport(route.autoImport, details.autoImport, now, clean.activities),
    visibility: normalizeVisibility(details.visibility ?? route.visibility),
    deadline: Object.hasOwn(details, 'deadline') ? cleanDeadline(details.deadline) : cleanDeadline(route.deadline),
  };
};

export const withWorkouts = (route, workouts) => ({ ...route, workouts: sortWorkoutsByDate(workouts) });

export const getCoveredDistance = (route) => totalDistance(route.workouts);

/** Progress ratio in 0..1. */
export const getProgress = (route) =>
  route.distance > 0 ? Math.min(getCoveredDistance(route) / route.distance, 1) : 0;
