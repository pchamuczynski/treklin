/**
 * Routing and place search:
 *  - Open-Meteo: city and postal-code search and geocoding
 *  - OSRM: routing
 *
 * Interface:
 *   calculateRoute(from, to, { signal, via }): Promise<RouteGeometry>
 *   searchPlaces(query, { signal }): Promise<Array<{ id, description, mainText, secondaryText }>>
 */
import { GEOCODING_URL, PHOTON_SEARCH_URL, REVERSE_GEOCODING_URL, ROUTING_URL } from '../../config/mapServices';
import { ROUTE_LIMITS } from '../../domain/route';
import { getGeocoderLanguage } from '../../i18n/translate.js';
import { decodePolyline, formatLatLng, haversineDistance, limitPathPoints, parseLatLng } from '../../lib/geo';
import { fetchJson, HttpError, isAbortError } from '../../lib/http';

const SUGGESTION_LIMIT = 6;
const SAME_PLACE_M = 30_000;
const LEAD_KINDS = new Set(['city', 'town', 'municipality', 'administrative']);
const PHOTON_KINDS = new Set([...LEAD_KINDS, 'village', 'hamlet', 'locality', 'suburb']);
const PHOTON_RANK = { city: 500_000, town: 20_000, municipality: 20_000, administrative: 50_000, village: 1_000, hamlet: 100, locality: 500, suburb: 500 };

/** German typewriter spelling: "goetti" is Göttingen, "Muenchen" is München. */
export const germanUmlautQuery = (query) => {
  const folded = String(query).replace(/ae|oe|ue/gi, (match) => {
    const letter = { ae: 'ä', oe: 'ö', ue: 'ü' }[match.toLowerCase()];
    if (match === match.toUpperCase()) return letter.toUpperCase();
    if (match[0] === match[0].toUpperCase()) return letter.toUpperCase();
    return letter;
  });
  return folded === query ? null : folded;
};

const placeLabels = (place) =>
  [place?.name, place?.admin1, place?.admin2, place?.admin3, place?.admin4].filter((part) => typeof part === 'string');

/** The folded query names this place, in the label or in a name the user's language translated away. */
export const matchesUmlautQuery = (place, folded) => {
  const needle = folded.toLocaleLowerCase('de');
  return placeLabels(place).some((value) =>
    value.split(/[\s,/]+/).some((token) => token.toLocaleLowerCase('de').startsWith(needle)),
  );
};

/**
 * Hits from the umlaut spelling come first when they really name that place.
 * A fuzzy lookalike of the folded letters stays behind a genuine hit for the text as typed.
 */
export const mergeUmlautHits = (primary, extra, folded) => {
  const seen = new Set();
  const strong = [];
  for (const place of extra) {
    if (place?.id == null || seen.has(place.id) || !matchesUmlautQuery(place, folded)) continue;
    seen.add(place.id);
    strong.push(place);
  }
  const rest = [];
  for (const place of primary) {
    if (place?.id == null || seen.has(place.id)) continue;
    seen.add(place.id);
    rest.push(place);
  }
  return strong.length || rest.length ? [...strong, ...rest] : extra;
};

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

const placeSearch = async (query, count, signal, language) => {
  const params = new URLSearchParams({
    name: query,
    count: String(count),
    language,
    format: 'json',
  });
  const data = await fetchJson(`${GEOCODING_URL}?${params}`, { signal });
  return Array.isArray(data?.results) ? data.results : [];
};

const emptyOnError = (promise) =>
  promise.catch((error) => {
    if (isAbortError(error)) throw error;
    return [];
  });

/** Photon place, or null when the hit is not a town the user would choose. */
export const photonFeatureToPlace = (feature) => {
  const properties = feature?.properties ?? {};
  const [lng, lat] = feature?.geometry?.coordinates ?? [];
  if (!PHOTON_KINDS.has(properties.osm_value) || !Number.isFinite(lat) || !Number.isFinite(lng) || !properties.name) return null;
  return {
    id: `photon-${properties.osm_type || 'x'}-${properties.osm_id}`,
    name: properties.name,
    admin1: properties.state || properties.county || '',
    country: properties.country || '',
    latitude: lat,
    longitude: lng,
    population: PHOTON_RANK[properties.osm_value] || 0,
    kind: properties.osm_value,
  };
};

const samePlace = (left, right) =>
  haversineDistance([left.latitude, left.longitude], [right.latitude, right.longitude]) < SAME_PLACE_M;

const usesLatin = (value) => /^[\p{Script=Latin}\d\s.'’,-]+$/u.test(String(value || ''));

/**
 * One list the user can choose from. A famous city that the language-specific
 * search missed, such as Cologne in Germany, is placed first and the other
 * matches stay underneath it.
 */
export const mergePlaceChoices = (primary, extra, photon, { latinNames = false } = {}) => {
  const places = [];
  const add = (place) => {
    if (!Number.isFinite(place?.latitude) || !Number.isFinite(place?.longitude)) return;
    const index = places.findIndex((kept) => samePlace(kept, place));
    if (index === -1) {
      places.push(place);
      return;
    }
    const kept = places[index];
    const population = Math.max(kept.population || 0, place.population || 0);
    const rename = latinNames && !usesLatin(kept.name) && usesLatin(place.name);
    if (population === (kept.population || 0) && !rename) return;
    places[index] = {
      ...kept,
      population,
      ...(rename ? { name: place.name, admin1: place.admin1, country: place.country } : {}),
    };
  };
  for (const place of primary) add(place);
  for (const place of extra) add(place);
  for (const place of photon) add(place);
  places.sort((a, b) => (b.population || 0) - (a.population || 0));
  const lead = photon.find((place) => LEAD_KINDS.has(place.kind));
  if (lead && places[0] && !samePlace(places[0], lead)) {
    const index = places.findIndex((place) => samePlace(place, lead));
    if (index > 0) {
      const [chosen] = places.splice(index, 1);
      places.unshift(chosen);
    }
  }
  return places.slice(0, SUGGESTION_LIMIT);
};

const photonSearch = async (query, signal, language) => {
  const params = new URLSearchParams({
    q: query,
    limit: String(SUGGESTION_LIMIT),
    lang: language,
  });
  const data = await fetchJson(`${PHOTON_SEARCH_URL}?${params}`, { signal, timeoutMs: 2500 });
  return (Array.isArray(data?.features) ? data.features : []).map(photonFeatureToPlace).filter(Boolean);
};

const findPlaces = async (query, signal) => {
  const folded = germanUmlautQuery(query);
  const names = [...new Set([query, folded].filter(Boolean))];
  const language = getGeocoderLanguage();
  const searchNames = (nameLanguage) => Promise.all(names.map((name) => placeSearch(name, SUGGESTION_LIMIT, signal, nameLanguage)));
  const localPhoton = photonLanguage(language);
  const photonLanguages = localPhoton === 'en' ? ['en'] : [localPhoton, 'en'];
  const [localized, english, photon] = await Promise.all([
    searchNames(language),
    language === 'en' ? Promise.resolve([]) : emptyOnError(searchNames('en')),
    emptyOnError(Promise.all(photonLanguages.flatMap((lang) => names.map((name) => photonSearch(name, signal, lang))))),
  ]);
  const primary = folded ? mergeUmlautHits(localized[0] ?? [], localized[1] ?? [], folded) : (localized[0] ?? []);
  const lists = (groups) => (Array.isArray(groups?.[0]) ? groups.flat() : groups);
  return mergePlaceChoices(primary, lists(english), lists(photon), { latinNames: usesLatin(query) });
};

const geocode = async (place, signal) => {
  const typed = parseLatLng(place);
  if (typed) return typed;
  const [match] = await findPlaces(place, signal);
  const lat = match?.latitude;
  const lng = match?.longitude;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error(`Location not found: ${place}`);
  }
  return { lat, lng };
};

/** A readable name for one point chosen on the map. */
export const labelFromPhoton = (feature) => {
  const properties = feature?.properties ?? {};
  const city = properties.city || properties.locality || properties.district || properties.state || '';
  const country = properties.country || '';
  const named = properties.osm_key === 'place' && properties.osm_value === 'postcode' ? '' : properties.name || '';
  const specific = [properties.street, named].find((part) => part && part !== city);
  return [...new Set([specific, city, country].filter(Boolean))].join(', ');
};

/** Photon names a place in German, English, French, or the local language. Other codes are rejected. */
export const photonLanguage = (language) => (language === 'de' || language === 'en' || language === 'fr' ? language : 'default');

export const reversePlace = async (point, { signal } = {}) => {
  const fallback = formatLatLng(point);
  try {
    const params = new URLSearchParams({
      lat: String(point.lat),
      lon: String(point.lng),
      lang: photonLanguage(getGeocoderLanguage()),
    });
    const data = await fetchJson(`${REVERSE_GEOCODING_URL}?${params}`, { signal, timeoutMs: 8000 });
    return labelFromPhoton(data?.features?.[0]) || fallback;
  } catch {
    return fallback;
  }
};

const locate = (query, point, signal) => {
  if (point && Number.isFinite(point.lat) && Number.isFinite(point.lng)) return Promise.resolve(point);
  return geocode(query, signal);
};

export const searchPlaces = async (query, { signal } = {}) => {
  const places = await findPlaces(query, signal);
  const seen = new Set();
  return places
    .map(toSuggestion)
    .filter((suggestion) => {
      if (!suggestion.mainText || seen.has(suggestion.description)) return false;
      seen.add(suggestion.description);
      return true;
    })
    .slice(0, SUGGESTION_LIMIT);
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
  const end = data.waypoints?.at(-1)?.location;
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

export const calculateRoute = async (from, to, { signal, fromPoint = null, toPoint = null, via = [] } = {}) => {
  const located = await Promise.all([
    locate(from, fromPoint, signal),
    ...via.map((stop) => locate(stop.name, stop.point, signal)),
    locate(to, toPoint, signal),
  ]);
  const direct = legFromResponse(await readRoute(located, signal));
  if (!direct) throw new Error('No route found between these locations');

  // A very long drive can stop at the last road the router can reach, for example
  // the Korean coast instead of Tokyo. Continue from that point to the real destination.
  let combined = direct;
  const destination = located.at(-1);
  if ((direct.snaps.at(-1) ?? 0) > FAR_SNAP_M && direct.end) {
    const rest = legFromResponse(await readRoute([direct.end, destination], signal));
    if (!rest || (rest.snaps.at(-1) ?? Infinity) > FAR_SNAP_M) throw new Error('No route found between these locations');
    combined = joinLegs(direct, rest);
  }

  return {
    coordinates: limitPathPoints(combined.coordinates, ROUTE_LIMITS.MAX_COORDINATES),
    distance: combined.distance,
    duration: combined.duration,
    provider: 'osrm',
    viaPoints: located.slice(1, -1),
  };
};
