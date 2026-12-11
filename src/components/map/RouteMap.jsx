import { Suspense, lazy, useMemo } from 'react';
import RouteBadges from '../RouteBadges';
import { FINISH_ICON, START_ICON, viaIcon } from './markerIcons';
import { useRouteDisplay } from './useRouteDisplay';
import './RouteMap.css';

// Leaflet (~150 kB) loads in parallel with the rest of the UI instead of blocking it.
const LeafletRouteMap = lazy(() => import('./LeafletRouteMap'));

const MapFallback = () => (
  <div className="route-map">
    <div className="map-loading">
      <div className="spinner" />
      <p>Loading map...</p>
    </div>
  </div>
);

const asPair = (point) => (point && Number.isFinite(point.lat) && Number.isFinite(point.lng) ? [point.lat, point.lng] : null);

const draggableVia = (stops) => {
  const markers = [];
  let number = 0;
  for (const stop of stops ?? []) {
    const position = asPair(stop?.point);
    if (!position) continue;
    number += 1;
    markers.push({
      position,
      icon: viaIcon(number),
      title: stop.name || String(number),
      draggable: true,
      role: `via:${stop.id}`,
    });
  }
  return markers;
};

const draggableEnd = (spec, role, pin) => {
  // A point just dropped stays where the user put it. The stored line still ends
  // on the previous road until the new route arrives, and must not pull the marker back.
  const position = asPair(pin) ?? spec?.position;
  if (!position) return null;
  return {
    position,
    icon: spec?.icon ?? (role === 'start' ? START_ICON : FINISH_ICON),
    title: spec?.title ?? (role === 'start' ? 'Start' : 'Finish'),
    draggable: true,
    role,
  };
};

/** Shows a route with its start, finish and the user's current progress. */
const RouteMap = ({ route, editable = false, picking = false, pins = null, holdView = false, onMapClick, onEndpointDrag }) => {
  const display = useRouteDisplay(route);
  const endpoints = useMemo(() => {
    if (!editable) return display.endpoints;
    return {
      start: draggableEnd(display.endpoints?.start, 'start', pins?.start),
      finish: draggableEnd(display.endpoints?.finish, 'finish', pins?.finish),
      via: draggableVia(pins?.via),
    };
  }, [editable, display.endpoints, pins?.start, pins?.finish, pins?.via]);

  return (
    <div className="route-map-shell">
      <Suspense fallback={<MapFallback />}>
        <LeafletRouteMap
          path={display.path}
          endpoints={endpoints}
          progressMarker={display.progressMarker}
          picking={picking}
          holdView={holdView}
          onMapClick={onMapClick}
          onEndpointDrag={onEndpointDrag}
        />
      </Suspense>
      {route && <RouteBadges route={route} placement="map" />}
    </div>
  );
};

export default RouteMap;
