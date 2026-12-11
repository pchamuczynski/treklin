/**
 * OpenStreetMap-based services used by the app. This file is also imported by
 * vite.config.js to build the Content-Security-Policy, so switching a provider
 * is a change here only.
 *
 * The defaults are free public servers with fair-use policies - fine for
 * development and light use:
 *  - Map:     OpenFreeMap vector tiles. Place names follow the site language.
 *  - Routing: OSRM demo server, no uptime guarantee
 *  - Search:  Open-Meteo geocoding, plus Photon when a name matches several places
 *  - Reverse: Photon, only to name a point chosen on the map
 */
export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const MAP_ATTRIBUTION =
  'Geocoding &copy; <a href="https://open-meteo.com/">Open-Meteo</a> &copy; <a href="https://photon.komoot.io/">Photon</a>';

const MAP_TILE_ORIGIN = 'https://tiles.openfreemap.org';

export const ROUTING_URL = 'https://router.project-osrm.org/route/v1/driving';

export const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';

export const REVERSE_GEOCODING_URL = 'https://photon.komoot.io/reverse';

export const PHOTON_SEARCH_URL = 'https://photon.komoot.io/api/';

const originOf = (url) => new URL(url).origin;

/** Origins the browser must be allowed to contact (used for the CSP). */
export const MAP_SERVICE_ORIGINS = Object.freeze({
  images: [MAP_TILE_ORIGIN],
  connect: [MAP_TILE_ORIGIN, originOf(ROUTING_URL), originOf(GEOCODING_URL), originOf(REVERSE_GEOCODING_URL)],
});
