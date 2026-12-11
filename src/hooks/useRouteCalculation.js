import { useEffect, useState } from 'react';
import { isAbortError } from '../lib/http';
import { parseLatLng } from '../lib/geo';
import { calculateRoute } from '../services/geo';
import { useDebouncedValue } from './useDebouncedValue';

const DEBOUNCE_MS = 700;

const pointToken = (point) =>
  point && Number.isFinite(point.lat) && Number.isFinite(point.lng) ? `${Number(point.lat).toFixed(5)},${Number(point.lng).toFixed(5)}` : '';

/**
 * Calculates a route for the given endpoints once the user stops typing.
 * A point chosen on the map is routed exactly and is not geocoded again.
 * Superseded requests are aborted so a slow, stale response can never
 * overwrite a newer one, and billable API calls are not fired per keystroke.
 *
 * @param {string} from
 * @param {string} to
 * @param {{
 *   skip?: boolean,
 *   fromPoint?: {lat: number, lng: number} | null,
 *   toPoint?: {lat: number, lng: number} | null,
 *   via?: Array<{ name: string, point?: {lat: number, lng: number} | null }>,
 * }} options
 *   `skip` disables calculation (e.g. endpoints unchanged while editing).
 */
export const useRouteCalculation = (from, to, { skip = false, fromPoint = null, toPoint = null, via = [] } = {}) => {
  // A pinned point is the location. Renaming it must not route to the city center.
  const requestKey = JSON.stringify({
    from: fromPoint ? '' : from.trim(),
    to: toPoint ? '' : to.trim(),
    fromPoint: pointToken(fromPoint),
    toPoint: pointToken(toPoint),
    via: via.map((stop) => ({ name: stop.point ? '' : stop.name.trim(), point: pointToken(stop.point) })),
  });
  const debouncedKey = useDebouncedValue(requestKey, DEBOUNCE_MS);
  const [state, setState] = useState({ geometry: null, viaPoints: null, error: '', isCalculating: false, key: '' });

  useEffect(() => {
    const request = JSON.parse(debouncedKey);
    if (skip || !(request.fromPoint || request.from) || !(request.toPoint || request.to)) {
      setState({ geometry: null, viaPoints: null, error: '', isCalculating: false, key: '' });
      return undefined;
    }

    const controller = new AbortController();
    setState({ geometry: null, viaPoints: null, error: '', isCalculating: true, key: debouncedKey });
    calculateRoute(request.from, request.to, {
      signal: controller.signal,
      fromPoint: request.fromPoint ? parseLatLng(request.fromPoint) : null,
      toPoint: request.toPoint ? parseLatLng(request.toPoint) : null,
      via: request.via.map((stop) => ({ name: stop.name, point: stop.point ? parseLatLng(stop.point) : null })),
    })
      .then((geometry) => setState({
        geometry,
        viaPoints: geometry.viaPoints ?? [],
        error: '',
        isCalculating: false,
        key: debouncedKey,
      }))
      .catch((error) => {
        if (isAbortError(error)) return;
        setState({ geometry: null, viaPoints: null, error: error.message || 'Route calculation failed', isCalculating: false, key: debouncedKey });
      });
    return () => controller.abort();
  }, [debouncedKey, skip]);

  const ready = Boolean((fromPoint || from.trim()) && (toPoint || to.trim()));
  if (skip || !ready) {
    return { geometry: null, viaPoints: null, error: '', isCalculating: false };
  }
  // Until the debounce settles, results belong to the previous input - don't expose them as current.
  const isSettled = state.key === requestKey;
  return {
    geometry: isSettled ? state.geometry : null,
    viaPoints: isSettled ? state.viaPoints : null,
    error: isSettled ? state.error : '',
    isCalculating: state.isCalculating || !isSettled,
  };
};
