/**
 * Create / edit route panel. Shown beside the map so the calculated route can be previewed.
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ACTIVITIES } from '../domain/activities';
import { translateText } from '../i18n/translate';
import { useI18n } from '../i18n/useI18n';
import { IMPORT_SOURCE_IDS, importSourceLabel, isRouteCompleted } from '../domain/autoImport';
import { DEFAULT_ROUTE_ACTIVITIES, ROUTE_LIMITS, cleanDeadline, createRoute, updateRoute, validateRouteInput } from '../domain/route';
import { createId } from '../lib/id';
import { VISIBILITY_CHOICES, normalizeVisibility, visibilityLabel } from '../domain/visibility';
import { useConnectedSources } from '../hooks/useConnectedSources';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { useRouteCalculation } from '../hooks/useRouteCalculation';
import { formatDateTime, formatDistance } from '../lib/format';
import { formatLatLng, keptEndpoint } from '../lib/geo';
import { reversePlace } from '../services/geo';
import ActivityPicker from './ActivityPicker';
import LocationAutocomplete from './LocationAutocomplete';
import './RouteForm.css';

const VisibilityChoice = ({ value, onChange }) => {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  return (
    <div className="visibility-choice" ref={rootRef}>
      <span className="visibility-choice-label">{t('visibility.prefix')}</span>
      <button
        type="button"
        className="visibility-choice-current"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={t('visibility.mark', { label: visibilityLabel(value) })}
        onClick={() => setOpen((current) => !current)}
      >
        {visibilityLabel(value)}
      </button>
      {open && (
        <ul className="visibility-choice-list" role="listbox" aria-label={t('visibility.who')}>
          {VISIBILITY_CHOICES.filter((choice) => choice !== value).map((choice) => (
            <li key={choice} role="presentation">
              <button
                type="button"
                className="visibility-choice-option"
                role="option"
                onClick={() => {
                  onChange(choice);
                  setOpen(false);
                }}
              >
                {visibilityLabel(choice)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const newStop = (name = '', point = null) => ({ id: createId(), name, point });

const toFormPoint = (pair) => (Array.isArray(pair) ? { lat: pair[0], lng: pair[1] } : null);

const stopKey = (stop) => `${stop.name.trim()}\n${stop.point ? `${Number(stop.point.lat).toFixed(5)},${Number(stop.point.lng).toFixed(5)}` : ''}`;

const GripIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <g fill="#94a3b8">
      <circle cx="9" cy="7" r="1.35" />
      <circle cx="15" cy="7" r="1.35" />
      <circle cx="9" cy="12" r="1.35" />
      <circle cx="15" cy="12" r="1.35" />
      <circle cx="9" cy="17" r="1.35" />
      <circle cx="15" cy="17" r="1.35" />
    </g>
  </svg>
);

const PlusIcon = () => (
  <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
    <circle cx="12" cy="12" r="8.2" fill="none" stroke="#2098f0" strokeWidth="1.6" />
    <path d="M12 8v8M8 12h8" fill="none" stroke="#2098f0" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

const ReverseIcon = () => (
  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
    <path
      d="M8 4.8v11.4M5.1 13.3 8 16.3 10.9 13.3M16 19.2V7.8M18.9 10.7 16 7.7 13.1 10.7"
      fill="none"
      stroke="#2098f0"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const RemoveIcon = () => (
  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
    <path
      d="M9.2 6.1V5.2c0-.7.5-1.2 1.2-1.2h3.2c.7 0 1.2.5 1.2 1.2v.9M5.4 6.1h13.2M7.2 6.1l.65 12.4c.05.7.6 1.2 1.3 1.2h5.7c.7 0 1.25-.5 1.3-1.2L16.8 6.1M10 9.5v6.4M14 9.5v6.4"
      fill="none"
      stroke="#7ec8e3"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const importHint = (route, t) => {
  if (route && isRouteCompleted(route)) return t('route.importHintCompleted');
  if (route) return t('route.importHintExisting');
  return t('route.importHintNew');
};

/**
 * @param {{
 *   route?: import('../domain/route').Route,  // omitted when creating
 *   onSubmit: (route: import('../domain/route').Route) => void,
 *   onCancel: () => void,
 *   onPreview: (route: object | null) => void,
 *   onMapPlace?: (place: { picking: boolean, pins: { start: object | null, finish: object | null, via: object[] } } | null) => void,
 *   onMapHandlers?: (handlers: { onMapClick: Function, onEndpointDrag: Function } | null) => void,
 *   onImportPast?: (routeId: string) => void,
 *   connectionVersion?: number,
 *   defaultVisibility?: string,
 * }} props
 */
const RouteForm = ({
  route,
  onSubmit,
  onCancel,
  onPreview,
  onMapPlace,
  onMapHandlers,
  onImportPast,
  connectionVersion = 0,
  defaultVisibility = 'public',
}) => {
  const { t } = useI18n();
  const isEdit = Boolean(route);
  const [name, setName] = useState(route?.name ?? '');
  const [from, setFrom] = useState(route?.from ?? '');
  const [to, setTo] = useState(route?.to ?? '');
  const [via, setVia] = useState(() => (route?.via ?? []).map((stop) => newStop(stop.name, toFormPoint(stop.point))));
  // Exact points chosen on the map. Typing a name clears the pin so the name is geocoded.
  const [fromPoint, setFromPoint] = useState(null);
  const [toPoint, setToPoint] = useState(null);
  // A point set on the map keeps the current view. Typing a place frames the route again.
  const [holdView, setHoldView] = useState(false);
  const [armed, setArmed] = useState(null);
  const armedRef = useRef(null);
  const blurTimer = useRef(null);
  const pointGeneration = useRef({ from: 0, to: 0 });
  const viaRowRefs = useRef(new Map());
  const viaDrag = useRef(null);
  const [draggingId, setDraggingId] = useState(null);
  const [dropIndex, setDropIndex] = useState(null);
  const [activities, setActivities] = useState(route?.activities ?? DEFAULT_ROUTE_ACTIVITIES);
  const [visibility, setVisibility] = useState(() => normalizeVisibility(route?.visibility ?? defaultVisibility));
  const [createdAt] = useState(() => route?.createdAt ?? new Date().toISOString());
  const [deadlineOn, setDeadlineOn] = useState(() => Boolean(cleanDeadline(route?.deadline)));
  const [deadline, setDeadline] = useState(() => cleanDeadline(route?.deadline) ?? '');
  const [sources, setSources] = useState(() => new Set(route?.autoImport.sources ?? []));
  const sourcesTouched = useRef(isEdit);
  const [errors, setErrors] = useState({});
  const { signedIn, connected } = useConnectedSources(connectionVersion);

  const completed = isEdit && isRouteCompleted(route);
  const filledVia = via.filter((stop) => stop.name.trim());
  const savedViaKey = (route?.via ?? [])
    .map((stop) => stopKey({ name: stop.name, point: toFormPoint(stop.point) }))
    .join('\n');
  const pointsChanged = !isEdit
    || from.trim() !== route.from
    || to.trim() !== route.to
    || filledVia.map(stopKey).join('\n') !== savedViaKey
    || Boolean(fromPoint || toPoint);
  // An end the user left alone keeps the point already drawn. Its label may be a
  // building chosen on the map, which a city search cannot find again.
  const fromForRoute = keptEndpoint(fromPoint, from, isEdit ? route.from : null, isEdit ? route.coordinates?.[0] : null);
  const toForRoute = keptEndpoint(toPoint, to, isEdit ? route.to : null, isEdit ? route.coordinates?.at(-1) : null);
  const calculation = useRouteCalculation(from, to, {
    skip: !pointsChanged,
    fromPoint: fromForRoute,
    toPoint: toForRoute,
    via: filledVia.map((stop) => ({ name: stop.name, point: stop.point })),
  });
  const geometry = pointsChanged ? calculation.geometry : route;

  const preview = useMemo(
    () => (geometry ? { id: 'preview', from, to, coordinates: geometry.coordinates, distance: geometry.distance, workouts: route?.workouts ?? [] } : null),
    [geometry, route, from, to],
  );

  useEffect(() => {
    onPreview(preview);
  }, [preview, onPreview]);

  useEffect(() => () => onPreview(null), [onPreview]);

  const bumpGeneration = (field) => {
    pointGeneration.current[field] = (pointGeneration.current[field] ?? 0) + 1;
    return pointGeneration.current[field];
  };

  const applyPoint = useCallback((field, point) => {
    const generation = bumpGeneration(field);
    const provisional = formatLatLng(point);
    setHoldView(true);
    const rename = (name) => {
      if (field === 'from') setFrom(name);
      else if (field === 'to') setTo(name);
      else setVia((stops) => stops.map((stop) => (stop.id === field ? { ...stop, name, point } : stop)));
    };
    if (field === 'from') setFromPoint(point);
    else if (field === 'to') setToPoint(point);
    rename(provisional);
    reversePlace(point).then((label) => {
      if (pointGeneration.current[field] !== generation) return;
      rename((label || provisional).slice(0, ROUTE_LIMITS.MAX_LOCATION_LENGTH));
    });
  }, []);

  const editEndpoint = (field, value) => {
    bumpGeneration(field);
    setHoldView(false);
    if (field === 'from') {
      setFromPoint(null);
      setFrom(value);
    } else if (field === 'to') {
      setToPoint(null);
      setTo(value);
    } else {
      setVia((stops) => stops.map((stop) => (stop.id === field ? { ...stop, name: value, point: null } : stop)));
    }
    const next = value.trim() ? null : field;
    armedRef.current = next;
    setArmed(next);
  };

  const focusEndpoint = (field, focused) => {
    window.clearTimeout(blurTimer.current);
    if (!focused) {
      // The map click blurs the field first. Keep it armed long enough for that click.
      blurTimer.current = window.setTimeout(() => {
        armedRef.current = null;
        setArmed(null);
      }, 400);
      return;
    }
    const value = field === 'from' ? from : field === 'to' ? to : via.find((stop) => stop.id === field)?.name ?? '';
    const next = value.trim() ? null : field;
    armedRef.current = next;
    setArmed(next);
  };

  const insertStop = (index) => {
    if (via.length >= ROUTE_LIMITS.MAX_VIA || places.some((place) => !place.name.trim())) return;
    const next = places.slice();
    next.splice(index, 0, newStop());
    applyPlaceOrder(next, false);
  };

  const removeStop = (id) => {
    bumpGeneration(id);
    setHoldView(false);
    setVia((stops) => stops.filter((stop) => stop.id !== id));
    if (armedRef.current === id) {
      armedRef.current = null;
      setArmed(null);
    }
  };

  const places = [
    { id: 'from', name: from, point: fromPoint },
    ...via,
    { id: 'to', name: to, point: toPoint },
  ];

  const carriedPoint = (place) => {
    if (place.id === 'from') return keptEndpoint(place.point, place.name, isEdit ? route.from : null, isEdit ? route.coordinates?.[0] : null);
    if (place.id === 'to') return keptEndpoint(place.point, place.name, isEdit ? route.to : null, isEdit ? route.coordinates?.at(-1) : null);
    return place.point;
  };

  const applyPlaceOrder = (ordered, refit = true) => {
    const first = ordered[0];
    const last = ordered[ordered.length - 1];
    const middle = ordered.slice(1, -1);
    bumpGeneration('from');
    bumpGeneration('to');
    via.forEach((stop) => bumpGeneration(stop.id));
    setFrom(first.name);
    setFromPoint(first.id === 'from' ? fromPoint : carriedPoint(first));
    setTo(last.name);
    setToPoint(last.id === 'to' ? toPoint : carriedPoint(last));
    setVia(middle.map((place) => (
      place.id === 'from' || place.id === 'to' ? newStop(place.name, carriedPoint(place)) : place
    )));
    if (refit) setHoldView(false);
    armedRef.current = null;
    setArmed(null);
  };

  const reorderStop = (id, toIndex) => {
    const fromIndex = places.findIndex((place) => place.id === id);
    if (fromIndex < 0 || toIndex < 0 || toIndex >= places.length || fromIndex === toIndex) return;
    const next = places.slice();
    const [item] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, item);
    applyPlaceOrder(next);
  };

  const viaIndexAt = (clientY) => {
    let nearest = 0;
    let best = Infinity;
    for (let index = 0; index < places.length; index += 1) {
      const row = viaRowRefs.current.get(places[index].id);
      if (!row) continue;
      const rect = row.getBoundingClientRect();
      if (clientY >= rect.top && clientY <= rect.bottom) return index;
      const distance = Math.abs(clientY - (rect.top + rect.height / 2));
      if (distance < best) {
        best = distance;
        nearest = index;
      }
    }
    return nearest;
  };

  const beginViaDrag = (event, id) => {
    if (places.length < 2) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Capture needs a real pointer. Later move and up events still reach the handle.
    }
    viaDrag.current = { id, pointerId: event.pointerId, moved: false, startY: event.clientY };
    setDraggingId(id);
    setDropIndex(places.findIndex((place) => place.id === id));
  };

  const moveViaDrag = (event) => {
    const drag = viaDrag.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (Math.abs(event.clientY - drag.startY) > 4) drag.moved = true;
    const next = viaIndexAt(event.clientY);
    setDropIndex((current) => (current === next ? current : next));
  };

  const endViaDrag = (event) => {
    const drag = viaDrag.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const target = viaIndexAt(event.clientY);
    const moved = drag.moved || Math.abs(event.clientY - drag.startY) > 4;
    viaDrag.current = null;
    setDraggingId(null);
    setDropIndex(null);
    if (moved) reorderStop(drag.id, target);
  };

  const reverseRoute = () => {
    bumpGeneration('from');
    bumpGeneration('to');
    via.forEach((stop) => bumpGeneration(stop.id));
    const nextFromPoint = toPoint ?? (isEdit ? keptEndpoint(null, to, route.to, route.coordinates?.at(-1)) : null);
    const nextToPoint = fromPoint ?? (isEdit ? keptEndpoint(null, from, route.from, route.coordinates?.[0]) : null);
    setFrom(to);
    setTo(from);
    setFromPoint(nextFromPoint);
    setToPoint(nextToPoint);
    setVia((stops) => [...stops].reverse());
    setHoldView(false);
    armedRef.current = null;
    setArmed(null);
  };

  const viaPins = useMemo(() => {
    const filled = via.filter((stop) => stop.name.trim());
    return via.map((stop) => {
      const index = filled.findIndex((item) => item.id === stop.id);
      const resolved = stop.point ?? (index >= 0 ? calculation.viaPoints?.[index] : null) ?? null;
      return { id: stop.id, name: stop.name, point: resolved };
    });
  }, [via, calculation.viaPoints]);

  useEffect(() => {
    onMapPlace?.({
      picking: armed != null,
      pins: { start: fromPoint, finish: toPoint, via: viaPins },
      holdView,
    });
  }, [armed, fromPoint, toPoint, viaPins, holdView, onMapPlace]);

  useEffect(() => {
    onMapHandlers?.({
      onMapClick(point) {
        const field = armedRef.current;
        if (!field) return;
        applyPoint(field, point);
        armedRef.current = null;
        setArmed(null);
      },
      onEndpointDrag(role, point) {
        if (role === 'finish') applyPoint('to', point);
        else if (role === 'start') applyPoint('from', point);
        else if (String(role).startsWith('via:')) applyPoint(String(role).slice(4), point);
      },
    });
  }, [applyPoint, onMapHandlers]);

  useEffect(() => () => {
    window.clearTimeout(blurTimer.current);
    onMapPlace?.(null);
    onMapHandlers?.(null);
  }, [onMapPlace, onMapHandlers]);

  useEscapeKey(onCancel);

  useEffect(() => {
    if (sourcesTouched.current || connected == null) return;
    setSources(new Set(connected));
  }, [connected]);

  const toggleActivity = (activity, checked) => {
    const next = ACTIVITIES.filter((a) => (a === activity ? checked : activities.includes(a)));
    setActivities(next);
    setErrors((prev) => ({ ...prev, activities: undefined, autoImport: undefined }));
  };

  const toggleSource = (id, checked) => {
    sourcesTouched.current = true;
    setSources((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
    setErrors((prev) => ({ ...prev, autoImport: undefined }));
  };

  const chosenSourcesVisible = (connected ?? []).some((id) => sources.has(id));

  const handleSubmit = (e) => {
    e.preventDefault();
    const chosen =
      connected == null
        ? IMPORT_SOURCE_IDS.filter((id) => sources.has(id))
        : connected.filter((id) => sources.has(id));
    const details = {
      name,
      from,
      to,
      via: filledVia.map((stop, index) => {
        const resolved = stop.point ?? calculation.viaPoints?.[index] ?? null;
        return { name: stop.name, point: resolved ? [resolved.lat, resolved.lng] : null };
      }),
      activities,
      autoImport: { enabled: chosen.length > 0, activities, sources: chosen },
      visibility,
      deadline: deadlineOn ? deadline || 'missing' : null,
    };
    const validation = validateRouteInput(details);
    setErrors(validation);
    if (Object.keys(validation).length > 0 || !geometry) return;
    onSubmit(isEdit ? updateRoute(route, details, geometry) : createRoute(details, geometry));
  };

  return (
    <section className="route-form-panel" aria-labelledby="route-form-title">
      <div className="dialog-header">
        <div>
          <h3 id="route-form-title">{isEdit ? t('route.edit') : t('route.create')}</h3>
          <p className="route-added-on">{t('route.addedOn', { date: formatDateTime(createdAt) })}</p>
        </div>
        <button type="button" className="close-btn" onClick={onCancel} aria-label={t('common.close')}>
          ×
        </button>
      </div>

      <form onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label htmlFor="route-name">{isEdit ? t('route.name') : t('route.nameOptional')}</label>
          <input
            id="route-name"
            type="text"
            value={name}
            maxLength={ROUTE_LIMITS.MAX_NAME_LENGTH}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('route.namePlaceholder')}
          />
        </div>

        {places.map((place, index) => {
          const isEnd = index === 0 || index === places.length - 1;
          const isLast = index === places.length - 1;
          const label = index === 0 ? t('common.from') : isLast ? t('common.to') : t('route.stop');
          const placeholder = index === 0 ? t('route.fromPlaceholder') : isLast ? t('route.toPlaceholder') : t('route.stopPlaceholder');
          const roomForStop = via.length < ROUTE_LIMITS.MAX_VIA;
          return (
            <Fragment key={place.id}>
            <div
              className={`via-row${draggingId === place.id ? ' is-dragging' : ''}${dropIndex === index && draggingId && draggingId !== place.id ? ' is-drop-target' : ''}`}
              ref={(node) => {
                if (node) viaRowRefs.current.set(place.id, node);
                else viaRowRefs.current.delete(place.id);
              }}
            >
              <div className="via-main">
                <button
                  type="button"
                  className="route-icon-btn via-handle"
                  aria-label={t('route.dragStop')}
                  title={t('route.dragStop')}
                  draggable={false}
                  onDragStart={(event) => event.preventDefault()}
                  onPointerDown={(event) => beginViaDrag(event, place.id)}
                  onPointerMove={moveViaDrag}
                  onPointerUp={endViaDrag}
                  onPointerCancel={endViaDrag}
                  onKeyDown={(event) => {
                    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                    event.preventDefault();
                    reorderStop(place.id, index + (event.key === 'ArrowUp' ? -1 : 1));
                  }}
                >
                  <GripIcon />
                </button>
                <LocationAutocomplete
                  label={label}
                  value={place.name}
                  onChange={(value) => editEndpoint(place.id, value)}
                  onFocusChange={(focused) => focusEndpoint(place.id, focused)}
                  placeholder={placeholder}
                  maxLength={ROUTE_LIMITS.MAX_LOCATION_LENGTH}
                  error={index === 0 ? errors.from : index === places.length - 1 ? errors.to : undefined}
                  required={isEnd}
                />
                {isEnd ? (
                  via.length > 0 && <span className="route-icon-spacer" />
                ) : (
                  <button
                    type="button"
                    className="route-plain-btn"
                    aria-label={t('route.removeStop')}
                    title={t('route.removeStop')}
                    onClick={() => removeStop(place.id)}
                  >
                    <RemoveIcon />
                  </button>
                )}
              </div>
              {armed === place.id && <p className="field-hint via-hint">{t('route.pickOnMap')}</p>}
            </div>
            {(roomForStop || isLast) && (
              <div className="route-insert">
                {roomForStop && (
                  <button
                    type="button"
                    className="route-plain-btn"
                    onClick={() => insertStop(index + 1)}
                    disabled={places.some((item) => !item.name.trim())}
                    aria-label={t('route.addStop')}
                    title={t('route.addStop')}
                  >
                    <PlusIcon />
                  </button>
                )}
                {isLast && (
                  <button
                    type="button"
                    className="route-plain-btn"
                    onClick={reverseRoute}
                    aria-label={t('route.reverse')}
                    title={t('route.reverse')}
                  >
                    <ReverseIcon />
                  </button>
                )}
              </div>
            )}
            </Fragment>
          );
        })}

        <fieldset className="form-group">
          <legend className="form-legend">{t('route.activities')}</legend>
          <ActivityPicker
            label={t('route.activitiesLabel')}
            options={ACTIVITIES}
            selected={activities}
            onToggle={toggleActivity}
            invalid={Boolean(errors.activities)}
          />
          {errors.activities && <p className="field-error">{translateText(errors.activities)}</p>}
        </fieldset>

        <div className="form-group">
          <label className="checkbox-row" htmlFor="route-deadline-enabled">
            <input
              id="route-deadline-enabled"
              type="checkbox"
              checked={deadlineOn}
              onChange={(event) => {
                setDeadlineOn(event.target.checked);
                setErrors((prev) => ({ ...prev, deadline: undefined }));
              }}
            />
            {t('route.finishBefore')}
          </label>
          {deadlineOn && (
            <>
              <input
                id="route-deadline"
                type="date"
                aria-label={t('route.finishBefore')}
                value={deadline}
                onChange={(event) => {
                  setDeadline(event.target.value);
                  setErrors((prev) => ({ ...prev, deadline: undefined }));
                }}
              />
              <p className="field-hint">{t('route.deadlineHint')}</p>
            </>
          )}
          {errors.deadline && <p className="field-error">{translateText(errors.deadline)}</p>}
        </div>

        <h4 className="form-legend visibility-heading">{t('visibility.heading')}</h4>
        <VisibilityChoice value={visibility} onChange={setVisibility} />

        <fieldset className="form-group auto-import">
          <legend className="form-legend">{t('route.importFrom')}</legend>
          {!signedIn && <p className="field-hint">{t('route.signInToImport')}</p>}
          {signedIn && connected === null && <p className="field-hint">{t('route.loadingServices')}</p>}
          {signedIn && connected?.length === 0 && (
            <p className="field-hint">{t('route.connectThen')}</p>
          )}
          {signedIn && connected?.length > 0 && (
            <div className="auto-import-options">
              {connected.map((id) => (
                <label key={id} className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={sources.has(id)}
                    disabled={completed}
                    onChange={(event) => toggleSource(id, event.target.checked)}
                  />
                  {importSourceLabel(id)}
                </label>
              ))}
            </div>
          )}
          {chosenSourcesVisible && <p className="field-hint">{importHint(route, t)}</p>}
          {isEdit && !completed && (
            <button type="button" className="btn btn-secondary btn-small import-past-form-btn" onClick={() => onImportPast(route.id)}>
              {t('route.importPast')}
            </button>
          )}
          {errors.autoImport && <p className="field-error">{translateText(errors.autoImport)}</p>}
        </fieldset>

        {calculation.isCalculating && (
          <div className="alert alert-info" role="status">
            <div className="spinner" />
            {isEdit ? t('route.recalculating') : t('route.calculating')}
          </div>
        )}

        {geometry && (
          <div className="alert alert-success">
            <div className="route-stats">
              <span>📏 {t('route.distance', { distance: formatDistance(geometry.distance) })}</span>
            </div>
            {isEdit && pointsChanged && (
              <p className="alert alert-warning">
                ⚠️ {t('route.endpointsChanged')}
              </p>
            )}
          </div>
        )}

        {calculation.error && (
          <div className="alert alert-error" role="alert">
            {translateText(calculation.error)}
          </div>
        )}

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn btn-primary" disabled={!geometry || calculation.isCalculating}>
            {isEdit ? t('route.save') : t('route.createButton')}
          </button>
        </div>
      </form>
    </section>
  );
};

export default RouteForm;
