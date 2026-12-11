/**
 * Routing and place search:
 *  - Open-Meteo: city and postal-code search and geocoding
 *  - OSRM: routing
 *
 * Interface:
 *   calculateRoute(from, to, { signal }): Promise<RouteGeometry>
 *   searchPlaces(query, { signal }): Promise<Array<{ id, description, mainText, secondaryText }>>
 */
import { GEOCODING_URL, ROUTING_URL } from '../../config/mapServices';
import { ROUTE_LIMITS } from '../../domain/route';
import { getGeocoderLanguage } from '../../i18n/translate.js';
import { decodePolyline, haversineDistance, limitPathPoints } from '../../lib/geo';
import { fetchJson, HttpError } from '../../lib/http';

const SUGGESTION_LIMIT = 5;

/** Builds a readable label from a geocoding result, e.g. "Gdańsk, Pomerania, Poland". */
export const toSuggestion = (place) => {
  const mainText = place?.name || '';
  const context = [place?.admin1, place?.country].filter((part) => part && part !== mainText);
  const secondaryText = [...new Set(context)].join(', ');
  return {
    id: String(place?.id ?? mainText),
    description: [mainText, secondaryText].filter(Boolean).join(', '),
    mainText,
    secondaryText,
  };
};

const placeSearch = async (query, count, signal) => {
  const params = new URLSearchParams({
    name: query,
    count: String(count),
    language: getGeocoderLanguage(),
    format: 'json',
  });
  const data = await fetchJson(`${GEOCODING_URL}?${params}`, { signal });
  return Array.isArray(data?.results) ? data.results : [];
};

const geocode = async (place, signal) => {
  const [match] = await placeSearch(place, 1, signal);
  const lat = match?.latitude;
  const lng = match?.longitude;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error(`Location not found: ${place}`);
  }
  return { lat, lng };
};

export const searchPlaces = async (query, { signal } = {}) => {
  const places = await placeSearch(query, SUGGESTION_LIMIT, signal);
  const seen = new Set();
  return places.map(toSuggestion).filter((suggestion) => {
    if (!suggestion.mainText || seen.has(suggestion.description)) return false;
    seen.add(suggestion.description);
    return true;
  });
};

/** A snap farther than this is a different place, not the city that was asked for. */
export const FAR_SNAP_M = 20_000;

const routeUrl = (points) => {
  const path = points.map((point) => `${point.lng},${point.lat}`).join(';');
  return `${ROUTING_URL}/${path}?overview=full&geometries=polyline`;
};

const readRoute = async (points, signal) => {
  try {
    return await fetchJson(routeUrl(points), { signal, timeoutMs: 20000 });
  } catch (error) {
    if (error instanceof HttpError && error.body && typeof error.body === 'object') return error.body;
    throw error;
  }
};

/** Turns one OSRM response into a path. Null when the router has no road between the points. */
export const legFromResponse = (data) => {
  const route = data?.routes?.[0];
  if (data?.code !== 'Ok' || typeof route?.geometry !== 'string') return null;
  const end = data.waypoints?.[1]?.location;
  return {
    coordinates: decodePolyline(route.geometry),
    distance: route.distance,
    duration: route.duration,
    snaps: (data.waypoints ?? []).map((waypoint) => Number(waypoint.distance) || 0),
    end: Array.isArray(end) ? { lng: end[0], lat: end[1] } : null,
  };
};

/** Joins two legs, dropping the shared point where they meet. */
export const joinLegs = (first, second) => {
  const coordinates = first.coordinates.slice();
  const extra = second.coordinates;
  const overlap = coordinates.length && extra.length && haversineDistance(coordinates.at(-1), extra[0]) < 100;
  for (let i = overlap ? 1 : 0; i < extra.length; i++) coordinates.push(extra[i]);
  return {
    coordinates,
    distance: first.distance + second.distance,
    duration: first.duration + second.duration,
  };
};

export const calculateRoute = async (from, to, { signal } = {}) => {
  const [start, end] = await Promise.all([geocode(from, signal), geocode(to, signal)]);
  const direct = legFromResponse(await readRoute([start, end], signal));
  if (!direct) throw new Error('No route found between these locations');

  // A very long drive can stop at the last road the router can reach, for example
  // the Korean coast instead of Tokyo. Continue from that point to the real destination.
  let combined = direct;
  if ((direct.snaps[1] ?? 0) > FAR_SNAP_M && direct.end) {
    const rest = legFromResponse(await readRoute([direct.end, end], signal));
    if (!rest || (rest.snaps[1] ?? Infinity) > FAR_SNAP_M) throw new Error('No route found between these locations');
    combined = joinLegs(direct, rest);
  }

  return {
    coordinates: limitPathPoints(combined.coordinates, ROUTE_LIMITS.MAX_COORDINATES),
    distance: combined.distance,
    duration: combined.duration,
    provider: 'osrm',
  };
};
