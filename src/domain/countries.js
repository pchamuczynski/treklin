/**
 * Countries a route passes through, in the order the line visits them.
 *
 * The border is a fraction of the drawn path, the same fraction the progress
 * marker uses. A country stays unreached until the marker has moved past that
 * point. The starting country is unreached while there is no marker.
 */
import { feature, iso1A2Code } from '@rapideditor/country-coder';
import { getLocale, translate } from '../i18n/translate.js';
import { cumulativeDistances, isValidCoordinate, pointAtFraction } from '../lib/geo.js';

const SAMPLE_METERS = 500;
const CODE = /^[A-Z]{2}$/;

const cache = new WeakMap();

const countryCodeAt = (lng, lat) => {
  const code = iso1A2Code([lng, lat]);
  return typeof code === 'string' && CODE.test(code) ? code : null;
};

const countryName = (code) => feature(code)?.properties?.nameEn || code;

/** Country name in the language chosen in the user menu. Unknown codes keep the stored name. */
export const localizedCountryName = (code, fallback = '') => {
  if (typeof code !== 'string' || !CODE.test(code)) return fallback || code || '';
  try {
    const label = new Intl.DisplayNames([getLocale()], { type: 'region' }).of(code);
    if (label && label.toUpperCase() !== code) return label;
  } catch {
    // The runtime has no display names for this locale.
  }
  return fallback || countryName(code);
};

const codeAtDistance = (path, cumulative, total, distance, lookup) => {
  const [lat, lng] = pointAtFraction(path, cumulative, total === 0 ? 0 : distance / total);
  const code = lookup(lng, lat);
  return typeof code === 'string' && CODE.test(code) ? code : null;
};

/** First distance in (lo, hi] where the country code matches, to about 50 meters. */
const refineEntry = (lo, hi, code, codeAt) => {
  let low = lo;
  let high = hi;
  for (let step = 0; step < 12 && high - low > 50; step += 1) {
    const mid = (low + high) / 2;
    if (codeAt(mid) === code) high = mid;
    else low = mid;
  }
  return high;
};

const computeCountries = (coordinates, lookup) => {
  const path = (coordinates ?? []).filter(isValidCoordinate);
  if (path.length < 2) return [];
  const cumulative = cumulativeDistances(path);
  const total = cumulative[cumulative.length - 1];
  if (!(total > 0)) return [];

  const codeAt = (distance) => codeAtDistance(path, cumulative, total, distance, lookup);
  const samples = [{ distance: 0, code: codeAt(0) }];
  for (let distance = SAMPLE_METERS; distance < total; distance += SAMPLE_METERS) {
    samples.push({ distance, code: codeAt(distance) });
  }
  samples.push({ distance: total, code: codeAt(total) });

  const visits = [];
  const seen = new Set();
  let previous;
  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index];
    if (sample.code === previous) continue;
    const fromDistance = index === 0 ? 0 : samples[index - 1].distance;
    previous = sample.code;
    if (!sample.code || seen.has(sample.code)) continue;
    seen.add(sample.code);
    const distance = index === 0 ? 0 : refineEntry(fromDistance, sample.distance, sample.code, codeAt);
    visits.push({ code: sample.code, name: lookup === countryCodeAt ? countryName(sample.code) : sample.code, at: distance / total });
  }
  return visits;
};

/**
 * @param {Array<[number, number]>} coordinates  `[lat, lng]`
 * @param {(lng: number, lat: number) => string | null} [lookup]
 * @returns {Array<{ code: string, name: string, at: number }>}
 */
export const countriesAlong = (coordinates, lookup = countryCodeAt) => {
  if (!coordinates) return [];
  if (lookup === countryCodeAt) {
    const cached = cache.get(coordinates);
    if (cached) return cached;
  }
  const visits = computeCountries(coordinates, lookup);
  if (lookup === countryCodeAt) cache.set(coordinates, visits);
  return visits;
};

/** True once the progress marker has moved into this country. */
export const countryReached = (country, progress) => progress > 0 && progress >= country.at;

/** Countries whose border the marker crossed while progress increased. */
export const countriesEnteredBetween = (countries, before, after) => {
  if (!(after > before)) return [];
  return countries.filter((country) => !countryReached(country, before) && countryReached(country, after));
};

/** One sentence for a single country the marker just entered. */
export const describeCountryArrival = (arrival) =>
  translate('country.entered', {
    country: localizedCountryName(arrival.code, arrival.name),
    route: arrival.routeName,
  });
