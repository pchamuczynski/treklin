/**
 * Geometry helpers. Coordinates are `[lat, lng]` tuples throughout the app.
 */
const EARTH_RADIUS_M = 6371000;
const toRad = (deg) => (deg * Math.PI) / 180;

export const isValidCoordinate = (point) =>
  Array.isArray(point) &&
  point.length >= 2 &&
  Number.isFinite(point[0]) &&
  Number.isFinite(point[1]) &&
  Math.abs(point[0]) <= 90 &&
  Math.abs(point[1]) <= 180;

export const haversineDistance = ([lat1, lng1], [lat2, lng2]) => {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
};

/** Running distance (meters) from the first point to every point of the path. */
export const cumulativeDistances = (path) => {
  const result = new Array(path.length);
  let total = 0;
  for (let i = 0; i < path.length; i++) {
    if (i > 0) total += haversineDistance(path[i - 1], path[i]);
    result[i] = total;
  }
  return result;
};

/**
 * Point located at `fraction` (0..1) of the path's length, interpolated between vertices.
 * Uses the precomputed cumulative distances so repeated lookups are O(log n).
 */
export const pointAtFraction = (path, cumulative, fraction) => {
  if (!path.length) return null;
  const total = cumulative[cumulative.length - 1];
  const clamped = Math.min(Math.max(fraction, 0), 1);
  if (total === 0 || clamped === 0) return path[0];
  if (clamped === 1) return path[path.length - 1];

  const target = total * clamped;
  let lo = 0;
  let hi = cumulative.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cumulative[mid] < target) lo = mid + 1;
    else hi = mid;
  }

  const prev = path[lo - 1];
  const next = path[lo];
  const segment = cumulative[lo] - cumulative[lo - 1];
  const t = segment === 0 ? 0 : (target - cumulative[lo - 1]) / segment;
  return [prev[0] + (next[0] - prev[0]) * t, prev[1] + (next[1] - prev[1]) * t];
};

/** Decodes a Google/OSRM polyline into `[lat, lng]` points. Precision 5 is OSRM's default. */
export const decodePolyline = (encoded, precision = 5) => {
  const coordinates = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const factor = 10 ** precision;
  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    result = 0;
    shift = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    coordinates.push([lat / factor, lng / factor]);
  }
  return coordinates;
};

/**
 * Thins a path down to `maxPoints` without dropping either end.
 * A straight slice of the first N points cuts a long route off before it arrives.
 */
const LAT_LNG = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/;

/** A typed "lat, lng" pair, or null when the text is a place name. */
export const parseLatLng = (value) => {
  const match = String(value ?? '').trim().match(LAT_LNG);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
};

/** Stable text for a point chosen on the map, before a place name comes back. */
export const formatLatLng = ({ lat, lng }) => `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;

/**
 * The coordinate to route to for one end.
 * A point just chosen on the map wins. An end whose text is still the saved
 * name keeps the coordinate already on the route: that name may be a building
 * the city search cannot find again.
 */
export const keptEndpoint = (pinned, text, originalText, storedPair) => {
  if (pinned && Number.isFinite(pinned.lat) && Number.isFinite(pinned.lng)) return { lat: pinned.lat, lng: pinned.lng };
  if (originalText == null || String(text ?? '').trim() !== originalText) return null;
  if (!isValidCoordinate(storedPair)) return null;
  return { lat: storedPair[0], lng: storedPair[1] };
};

export const limitPathPoints = (path, maxPoints) => {
  if (!Array.isArray(path) || path.length <= maxPoints || maxPoints < 2) return path;
  const stride = Math.ceil((path.length - 1) / (maxPoints - 1));
  const limited = [];
  for (let i = 0; i < path.length - 1; i += stride) limited.push(path[i]);
  limited.push(path[path.length - 1]);
  return limited;
};
