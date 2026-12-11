/**
 * Create / edit route panel. Shown beside the map so the calculated route can be previewed.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ACTIVITIES } from '../domain/activities';
import { translateText } from '../i18n/translate';
import { useI18n } from '../i18n/useI18n';
import { IMPORT_SOURCE_IDS, importSourceLabel, isRouteCompleted } from '../domain/autoImport';
import { DEFAULT_ROUTE_ACTIVITIES, ROUTE_LIMITS, createRoute, updateRoute, validateRouteInput } from '../domain/route';
import { VISIBILITY_CHOICES, normalizeVisibility, visibilityLabel } from '../domain/visibility';
import { useConnectedSources } from '../hooks/useConnectedSources';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { useRouteCalculation } from '../hooks/useRouteCalculation';
import { formatDistance } from '../lib/format';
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
 *   onMapPlace?: (place: { picking: boolean, pins: { start: object | null, finish: object | null } } | null) => void,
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
  // Exact points chosen on the map. Typing a name clears the pin so the name is geocoded.
  const [fromPoint, setFromPoint] = useState(null);
  const [toPoint, setToPoint] = useState(null);
  // A point set on the map keeps the current view. Typing a place frames the route again.
  const [holdView, setHoldView] = useState(false);
  const [armed, setArmed] = useState(null);
  const armedRef = useRef(null);
  const blurTimer = useRef(null);
  const pointGeneration = useRef({ from: 0, to: 0 });
  const [activities, setActivities] = useState(route?.activities ?? DEFAULT_ROUTE_ACTIVITIES);
  const [visibility, setVisibility] = useState(() => normalizeVisibility(route?.visibility ?? defaultVisibility));
  const [sources, setSources] = useState(() => new Set(route?.autoImport.sources ?? []));
  const sourcesTouched = useRef(isEdit);
  const [errors, setErrors] = useState({});
  const { signedIn, connected } = useConnectedSources(connectionVersion);

  const completed = isEdit && isRouteCompleted(route);
  const endpointsChanged = !isEdit || from.trim() !== route.from || to.trim() !== route.to || Boolean(fromPoint || toPoint);
  // An end the user left alone keeps the point already drawn. Its label may be a
  // building chosen on the map, which a city search cannot find again.
  const fromForRoute = keptEndpoint(fromPoint, from, isEdit ? route.from : null, isEdit ? route.coordinates?.[0] : null);
  const toForRoute = keptEndpoint(toPoint, to, isEdit ? route.to : null, isEdit ? route.coordinates?.at(-1) : null);
  const calculation = useRouteCalculation(from, to, { skip: !endpointsChanged, fromPoint: fromForRoute, toPoint: toForRoute });
  const geometry = endpointsChanged ? calculation.geometry : route;

  const preview = useMemo(
    () => (geometry ? { id: 'preview', from, to, coordinates: geometry.coordinates, distance: geometry.distance, workouts: route?.workouts ?? [] } : null),
    [geometry, route, from, to],
  );

  useEffect(() => {
    onPreview(preview);
  }, [preview, onPreview]);

  useEffect(() => () => onPreview(null), [onPreview]);

  const applyPoint = useCallback((field, point) => {
    const generation = ++pointGeneration.current[field];
    const provisional = formatLatLng(point);
    setHoldView(true);
    if (field === 'from') {
      setFromPoint(point);
      setFrom(provisional);
    } else {
      setToPoint(point);
      setTo(provisional);
    }
    reversePlace(point).then((label) => {
      if (pointGeneration.current[field] !== generation) return;
      const next = (label || provisional).slice(0, ROUTE_LIMITS.MAX_LOCATION_LENGTH);
      if (field === 'from') setFrom(next);
      else setTo(next);
    });
  }, []);

  const editEndpoint = (field, value) => {
    pointGeneration.current[field] += 1;
    setHoldView(false);
    if (field === 'from') {
      setFromPoint(null);
      setFrom(value);
    } else {
      setToPoint(null);
      setTo(value);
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
    const value = field === 'from' ? from : to;
    const next = value.trim() ? null : field;
    armedRef.current = next;
    setArmed(next);
  };

  useEffect(() => {
    onMapPlace?.({
      picking: armed === 'from' || armed === 'to',
      pins: { start: fromPoint, finish: toPoint },
      holdView,
    });
  }, [armed, fromPoint, toPoint, holdView, onMapPlace]);

  useEffect(() => {
    onMapHandlers?.({
      onMapClick(point) {
        const field = armedRef.current;
        if (field !== 'from' && field !== 'to') return;
        applyPoint(field, point);
        armedRef.current = null;
        setArmed(null);
      },
      onEndpointDrag(role, point) {
        applyPoint(role === 'finish' ? 'to' : 'from', point);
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
      activities,
      autoImport: { enabled: chosen.length > 0, activities, sources: chosen },
      visibility,
    };
    const validation = validateRouteInput(details);
    setErrors(validation);
    if (Object.keys(validation).length > 0 || !geometry) return;
    onSubmit(isEdit ? updateRoute(route, details, geometry) : createRoute(details, geometry));
  };

  return (
    <section className="route-form-panel" aria-labelledby="route-form-title">
      <div className="dialog-header">
        <h3 id="route-form-title">{isEdit ? t('route.edit') : t('route.create')}</h3>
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

        <div className="form-group">
          <LocationAutocomplete
            label={t('common.from')}
            value={from}
            onChange={(value) => editEndpoint('from', value)}
            onFocusChange={(focused) => focusEndpoint('from', focused)}
            placeholder={t('route.fromPlaceholder')}
            maxLength={ROUTE_LIMITS.MAX_LOCATION_LENGTH}
            error={errors.from}
            required
          />
          {armed === 'from' && <p className="field-hint">{t('route.pickOnMap')}</p>}
        </div>

        <div className="form-group">
          <LocationAutocomplete
            label={t('common.to')}
            value={to}
            onChange={(value) => editEndpoint('to', value)}
            onFocusChange={(focused) => focusEndpoint('to', focused)}
            placeholder={t('route.toPlaceholder')}
            maxLength={ROUTE_LIMITS.MAX_LOCATION_LENGTH}
            error={errors.to}
            required
          />
          {armed === 'to' && <p className="field-hint">{t('route.pickOnMap')}</p>}
        </div>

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
            {isEdit && endpointsChanged && (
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
