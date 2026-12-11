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
const LeafletRouteMap = ({ path, endpoints, progressMarker, picking = false, holdView = false, onMapClick, onEndpointDrag }) => {
  const containerRef = useRef(null);
  const markersRef = useRef([]);
  const [map, setMap] = useState(null);
  const onMapClickRef = useRef(onMapClick);
  const onEndpointDragRef = useRef(onEndpointDrag);
  const suppressClick = useRef(false);
  const holdViewRef = useRef(holdView);
  holdViewRef.current = holdView;
  onMapClickRef.current = onMapClick;
  onEndpointDragRef.current = onEndpointDrag;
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

    instance.on('click', (event) => {
      if (suppressClick.current) return;
      const target = event.originalEvent?.target;
      if (target instanceof Element && target.closest('.endpoint-marker, .maplibregl-ctrl')) return;
      const point = event.lngLat;
      onMapClickRef.current?.({ lat: point.lat, lng: point.lng });
    });

    // `isStyleLoaded` stays false while any tile is still fetching, so a busy map
    // never reports ready and the route line and markers are never attached.
    // `style.load` means the style can accept the route source.
    let cancelled = false;
    let ready = false;
    const prepare = () => {
      if (cancelled || ready || !instance.getStyle()?.layers?.length) return;
      ready = true;
      try {
        if (!instance.getSource('route')) {
          instance.addSource('route', { type: 'geojson', data: EMPTY_LINE });
          instance.addLayer({
            id: 'route',
            type: 'line',
            source: 'route',
            paint: { 'line-color': '#2196F3', 'line-width': 4, 'line-opacity': 0.9 },
          });
        }
        applyMapLanguage(instance, languageRef.current);
      } catch (error) {
        console.error(error);
      }
      setMap(instance);
    };
    instance.on('style.load', prepare);
    instance.on('load', prepare);
    const frame = requestAnimationFrame(prepare);

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      instance.remove();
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
    // Moving an endpoint keeps the view the user already framed. A typed place still fits the route.
    if (coordinates.length >= 2 && !holdViewRef.current) {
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
      const element = markerElement(spec.icon);
      if (spec.draggable) element.classList.add('endpoint-marker');
      const marker = new Marker({ element, anchor: 'center', draggable: Boolean(spec.draggable) })
        .setLngLat(toLngLat(spec.position))
        .addTo(map);
      if (spec.title) marker.getElement().title = spec.title;
      if (spec.draggable && spec.role) {
        marker.on('dragstart', () => {
          suppressClick.current = true;
        });
        marker.on('dragend', () => {
          suppressClick.current = true;
          const point = marker.getLngLat();
          onEndpointDragRef.current?.(spec.role, { lat: point.lat, lng: point.lng });
          window.setTimeout(() => {
            suppressClick.current = false;
          }, 300);
        });
      }
      markersRef.current.push(marker);
    };
    place(endpoints?.start);
    (endpoints?.via ?? []).forEach(place);
    place(endpoints?.finish);
    place(progressMarker);
    return () => {
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
    };
  }, [map, endpoints, progressMarker]);

  useEffect(() => {
    if (!map?.getStyle()) return;
    applyMapLanguage(map, language);
  }, [map, language]);

  return (
    <div className="route-map">
      <div ref={containerRef} className={`map-canvas${picking ? ' picking-place' : ''}`} />
    </div>
  );
};

export default LeafletRouteMap;
