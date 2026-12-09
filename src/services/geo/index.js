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
import { getGeocoderLanguage } from '../../i18n/translate.js';
import { fetchJson } from '../../lib/http';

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

export const calculateRoute = async (from, to, { signal } = {}) => {
  const [start, end] = await Promise.all([geocode(from, signal), geocode(to, signal)]);

  const url = `${ROUTING_URL}/${start.lng},${start.lat};${end.lng},${end.lat}?overview=full&geometries=geojson`;
  const data = await fetchJson(url, { signal, timeoutMs: 20000 });
  const route = data?.routes?.[0];
  if (data?.code !== 'Ok' || !route) {
    throw new Error('No route found between these locations');
  }

  return {
    coordinates: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    distance: route.distance,
    duration: route.duration,
    provider: 'osrm',
  };
};
