import { AttributionControl, Map, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';

// The bundled app's address is not next to MapLibre's worker file. Point at the
// real file so production does not load index.html as the worker and drop every label.
setWorkerUrl(maplibreWorkerUrl);
import { useEffect, useRef, useState } from 'react';
import { MAP_ATTRIBUTION, MAP_STYLE_URL } from '../../config/mapServices';
import { useI18n } from '../../i18n/useI18n';
import { applyMapLanguage } from './mapLanguage';
import { DEFAULT_CENTER, DEFAULT_ZOOM } from './mapDefaults';

const EMPTY_LINE = Object.freeze({ type: 'Feature', geometry: { type: 'LineString', coordinates: [] }, properties: {} });

const toLngLat = ([lat, lng]) => [lng, lat];

const markerElement = ({ url, size }) => {
  const image = document.createElement('img');
  image.src = url;
  image.width = size;
  image.height = size;
  image.alt = '';
  image.draggable = false;
  return image;
};

/** Renders a route with OpenFreeMap. Place names follow the site language. */
const LeafletRouteMap = ({ path, endpoints, progressMarker }) => {
  const containerRef = useRef(null);
  const markersRef = useRef([]);
  const [map, setMap] = useState(null);
  const { language } = useI18n();
  const languageRef = useRef(language);
  languageRef.current = language;

  useEffect(() => {
    const instance = new Map({
      container: containerRef.current,
      style: MAP_STYLE_URL,
      center: toLngLat(DEFAULT_CENTER),
      zoom: DEFAULT_ZOOM,
      attributionControl: false,
      // CJK names are drawn with the system font. The tile fonts cover Latin and Cyrillic.
      localIdeographFontFamily: 'sans-serif',
    });
    instance.addControl(new NavigationControl({ showCompass: false }), 'top-left');
    instance.addControl(new AttributionControl({ customAttribution: MAP_ATTRIBUTION }), 'bottom-right');
    instance.dragRotate.disable();
    instance.touchZoomRotate.disableRotation();

    instance.on('load', () => {
      instance.addSource('route', { type: 'geojson', data: EMPTY_LINE });
      instance.addLayer({
        id: 'route',
        type: 'line',
        source: 'route',
        paint: { 'line-color': '#2196F3', 'line-width': 4, 'line-opacity': 0.9 },
      });
      applyMapLanguage(instance, languageRef.current);
      setMap(instance);
    });

    return () => {
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      instance.remove();
      setMap(null);
    };
  }, []);

  useEffect(() => {
    if (!map || !containerRef.current) return undefined;
    const observer = new ResizeObserver(() => map.resize());
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [map]);

  useEffect(() => {
    if (!map?.getSource('route')) return;
    const coordinates = (path ?? []).map(toLngLat);
    map.getSource('route').setData({ ...EMPTY_LINE, geometry: { type: 'LineString', coordinates } });
    if (coordinates.length >= 2) {
      const lngs = coordinates.map((point) => point[0]);
      const lats = coordinates.map((point) => point[1]);
      map.fitBounds(
        [
          [Math.min(...lngs), Math.min(...lats)],
          [Math.max(...lngs), Math.max(...lats)],
        ],
        { padding: 24, animate: false },
      );
    }
  }, [map, path]);

  useEffect(() => {
    if (!map) return;
    markersRef.current.forEach((marker) => marker.remove());
    const place = (spec) => {
      if (!spec) return;
      const marker = new Marker({ element: markerElement(spec.icon), anchor: 'center' })
        .setLngLat(toLngLat(spec.position))
        .addTo(map);
      if (spec.title) marker.getElement().title = spec.title;
      markersRef.current.push(marker);
    };
    place(endpoints?.start);
    place(endpoints?.finish);
    place(progressMarker);
  }, [map, endpoints, progressMarker]);

  useEffect(() => {
    if (!map?.getStyle()) return;
    applyMapLanguage(map, language);
  }, [map, language]);

  return (
    <div className="route-map">
      <div ref={containerRef} className="map-canvas" />
    </div>
  );
};

export default LeafletRouteMap;
