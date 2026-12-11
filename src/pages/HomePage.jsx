import { useCallback, useEffect, useRef, useState } from 'react';
import { translateText } from '../i18n/translate';
import { useI18n } from '../i18n/useI18n';
import AccountMenu from '../components/AccountMenu';
import NotificationBell from '../components/NotificationBell';
import Brand from '../components/Brand';
import GarminDialog from '../components/GarminDialog';
import ImportPastDialog from '../components/ImportPastDialog';
import { CountryFlag } from '../components/RouteBadges';
import RouteMap from '../components/map/RouteMap';
import RouteForm from '../components/RouteForm';
import Sidebar from '../components/Sidebar';
import WorkoutForm from '../components/WorkoutForm';
import { assignWorkoutsToRoutes, isRouteCompleted, newlyCompletedRoutes } from '../domain/autoImport';
import { describeCountryArrival } from '../domain/countries';
import { describeImportResult } from '../domain/overlap';
import { readOverlapPolicy, subscribeOverlapPolicy, writeOverlapPolicy } from '../domain/overlapPolicy';
import { updateRoute } from '../domain/route';
import { useConnectedSources } from '../hooks/useConnectedSources';
import { listPersonRoutes } from '../services/community/communityService';
import { useAuth, useConfirm, useRoutes } from '../state/contexts';
import { useCountryArrivals } from '../state/useCountryArrivals';
import './HomePage.css';

/**
 * @typedef {null
 *   | { type: 'createRoute' }
 *   | { type: 'editRoute', routeId: string }
 *   | { type: 'addWorkout', routeId: string }
 *   | { type: 'editWorkout', routeId: string, workoutId: string }} Dialog
 */

const SIDEBAR_WIDTH = { min: 240, max: 640, fallback: 290 };
const SIDEBAR_WIDTH_KEY = 'mapRunner:v2:sidebar-width';
const COMPACT_QUERY = '(max-width: 760px)';

const readSidebarWidth = () => {
  try {
    const value = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY));
    if (value >= SIDEBAR_WIDTH.min && value <= SIDEBAR_WIDTH.max) return value;
  } catch {
    // Storage can be blocked; the default width still works.
  }
  return SIDEBAR_WIDTH.fallback;
};

/** The first route in the list: active routes are shown above completed ones. */
const topRouteId = (routes) => (routes.find((route) => !isRouteCompleted(route)) ?? routes[0])?.id ?? null;

const completionMessage = (finished, t) => {
  const names = finished.map((route) => route.name);
  if (names.length === 1) return t('completion.one', { name: names[0] });
  const list = t('completion.join', { left: names.slice(0, -1).join(', '), right: names.at(-1) });
  return t('completion.many', { list });
};

const HomePage = () => {
  const { t } = useI18n();
  const { routes, status, error, saveError, actions } = useRoutes();
  const { user, notice, dismissNotice } = useAuth();
  const confirm = useConfirm();
  const [selectedRouteId, setSelectedRouteId] = useState(null);
  const [mapPlace, setMapPlace] = useState(null);
  const mapHandlers = useRef({});
  /** @type {[Dialog, Function]} */
  const [dialog, setDialog] = useState(null);
  const [preview, setPreview] = useState(null);
  const [providerDialog, setProviderDialog] = useState(null);
  const [importRouteId, setImportRouteId] = useState(null);
  const [completedNotice, setCompletedNotice] = useState([]);
  const { arrivals: countryArrivals, dismissArrival, dismissArrivals } = useCountryArrivals(routes, status);
  const [importNotice, setImportNotice] = useState('');
  const [overlapPolicy, setOverlapPolicy] = useState(readOverlapPolicy);
  const seenRoutes = useRef(null);
  const selectedForAccount = useRef(null);
  const viewingRef = useRef(null);
  const accountId = user?.id ?? null;

  // On arrival and after sign-in, show the first route. A later edit keeps the route the user picked.
  useEffect(() => {
    if (status !== 'ready') return;
    const accountChanged = selectedForAccount.current !== accountId;
    selectedForAccount.current = accountId;
    setSelectedRouteId((current) => {
      if (!accountChanged && current && routes.some((route) => route.id === current)) return current;
      return topRouteId(routes);
    });
  }, [accountId, routes, status]);
  const [connectionVersion, setConnectionVersion] = useState(0);
  const { signedIn, connected } = useConnectedSources(connectionVersion);
  const [sidebarWidth, setSidebarWidth] = useState(readSidebarWidth);
  const [compact, setCompact] = useState(() => window.matchMedia(COMPACT_QUERY).matches);
  const [routesOpen, setRoutesOpen] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [viewRequest, setViewRequest] = useState(0);
  viewingRef.current = viewing;

  useEffect(() => {
    setViewing(null);
  }, [accountId]);

  useEffect(() => {
    if (!viewing?.id) return undefined;
    const personId = viewing.id;
    const controller = new AbortController();
    listPersonRoutes(personId, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setViewing((current) =>
          current?.id === personId
            ? {
                ...current,
                name: data.user.name,
                avatarUrl: data.user.avatarUrl,
                routes: data.routes,
                status: 'ready',
                error: null,
                selectedRouteId: topRouteId(data.routes),
              }
            : current,
        );
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === 'AbortError') return;
        setViewing((current) =>
          current?.id === personId ? { ...current, status: 'error', error: err?.message || 'These routes could not be loaded.' } : current,
        );
      });
    return () => controller.abort();
  }, [viewing?.id]);

  const showingPerson = Boolean(viewing);
  const shownRoutes = showingPerson ? viewing.routes : routes;
  const shownStatus = showingPerson ? viewing.status : status;
  const shownSelectedId = showingPerson ? viewing.selectedRouteId : selectedRouteId;
  const selectedRoute = shownRoutes.find((route) => route.id === shownSelectedId) ?? null;
  const importRoute = routes.find((route) => route.id === importRouteId) ?? null;
  const dialogRoute = dialog?.routeId ? routes.find((route) => route.id === dialog.routeId) : null;
  const dialogWorkout =
    dialog?.type === 'editWorkout' ? dialogRoute?.workouts.find((workout) => workout.id === dialog.workoutId) : null;

  const showRouteForm = dialog?.type === 'createRoute' || (dialog?.type === 'editRoute' && dialogRoute);
  const showWorkoutForm = Boolean(dialogRoute) && (dialog.type === 'addWorkout' || (dialog.type === 'editWorkout' && dialogWorkout));

  const closeDialog = useCallback(() => setDialog(null), []);
  const onMapPlace = useCallback((place) => setMapPlace(place), []);
  const onMapHandlers = useCallback((handlers) => {
    mapHandlers.current = handlers ?? {};
  }, []);
  const handleMapClick = useCallback((point) => mapHandlers.current.onMapClick?.(point), []);
  const handleEndpointDrag = useCallback((role, point) => mapHandlers.current.onEndpointDrag?.(role, point), []);
  const closeRoutes = useCallback(() => setRoutesOpen(false), []);

  useEffect(() => {
    const media = window.matchMedia(COMPACT_QUERY);
    const apply = () => {
      setCompact(media.matches);
      if (!media.matches) setRoutesOpen(false);
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, []);

  useEffect(() => {
    if (status !== 'ready') {
      seenRoutes.current = null;
      setCompletedNotice((current) => (current.length === 0 ? current : []));
      return;
    }
    const previous = seenRoutes.current;
    seenRoutes.current = routes;
    if (!previous) return;
    const finished = newlyCompletedRoutes(previous, routes);
    if (finished.length > 0) setCompletedNotice(finished);
  }, [routes, status]);

  useEffect(() => subscribeOverlapPolicy(setOverlapPolicy), []);

  const chooseOverlapPolicy = useCallback((policy) => writeOverlapPolicy(policy), []);

  const toggleRouteSource = useCallback(
    (routeId, sourceId, checked) => {
      const route = routes.find((item) => item.id === routeId);
      if (!route || isRouteCompleted(route)) return;
      const current = route.autoImport.sources ?? [];
      const sources = (connected ?? []).filter((id) => (id === sourceId ? checked : current.includes(id)));
      actions.updateRoute(
        updateRoute(route, {
          name: route.name,
          from: route.from,
          to: route.to,
          activities: route.activities,
          autoImport: { enabled: sources.length > 0, activities: route.activities, sources },
        }),
      );
    },
    [routes, actions, connected],
  );

  const reportImport = useCallback((result, policy, name) => {
    const text = describeImportResult({
      added: result.addedCount,
      filled: result.filledCount,
      overlaps: result.overlapCount,
      removed: result.removedCount,
      policy,
      name,
    });
    setImportNotice(text);
    return text;
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const provider = ['strava', 'garmin'].find((id) => params.get(id));
    if (!provider) return;
    const label = provider === 'strava' ? 'Strava' : 'Garmin';
    setProviderDialog({
      id: provider,
      title: label,
      notice: params.get(provider) === 'error' ? params.get('reason') || `${label} could not be connected.` : '',
    });
    params.delete(provider);
    params.delete('reason');
    const next = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${next ? `?${next}` : ''}`);
  }, []);

  const handleAddRoute = useCallback(() => {
    setDialog({ type: 'createRoute' });
    setRoutesOpen(false);
  }, []);
  const handleEditRoute = useCallback((routeId) => {
    setDialog({ type: 'editRoute', routeId });
    setRoutesOpen(false);
  }, []);
  const handleSelectRoute = useCallback((routeId) => {
    setViewing((current) => (current ? { ...current, selectedRouteId: routeId } : current));
    setSelectedRouteId((current) => (viewingRef.current ? current : routeId));
    setRoutesOpen(false);
  }, []);
  const openPerson = useCallback((person) => {
    setDialog(null);
    setPreview(null);
    setImportRouteId(null);
    setViewRequest((count) => count + 1);
    setViewing((current) => {
      if (current?.id === person.id && current.status === 'ready') return current;
      return {
        id: person.id,
        name: person.name,
        avatarUrl: person.avatarUrl ?? null,
        routes: [],
        status: 'loading',
        error: null,
        selectedRouteId: null,
      };
    });
    setRoutesOpen(true);
  }, []);
  const closeViewing = useCallback(() => setViewing(null), []);
  const handleAddWorkout = useCallback((routeId) => {
    setDialog({ type: 'addWorkout', routeId });
    setRoutesOpen(false);
  }, []);
  const handleEditWorkout = useCallback((routeId, workoutId) => {
    setDialog({ type: 'editWorkout', routeId, workoutId });
    setRoutesOpen(false);
  }, []);

  const handleDeleteRoute = useCallback(
    async (routeId, anchor) => {
      const confirmed = await confirm({ anchor, message: t('route.deleteConfirm') });
      if (!confirmed) return;
      actions.deleteRoute(routeId);
      setSelectedRouteId((current) => (current === routeId ? null : current));
      setDialog((current) => (current?.routeId === routeId ? null : current));
    },
    [actions, confirm, t],
  );

  const handleDeleteWorkout = useCallback(
    async (routeId, workoutId, anchor) => {
      if (await confirm({ anchor, message: t('route.deleteWorkoutConfirm') })) actions.deleteWorkout(routeId, workoutId);
    },
    [actions, confirm, t],
  );

  const handleDeleteWorkouts = useCallback(
    async (routeId, workoutIds, anchor) => {
      const count = workoutIds.length;
      const message = count === 1 ? t('route.deleteWorkoutsOne') : t('route.deleteWorkouts', { count });
      if (await confirm({ anchor, message, confirmLabel: t('route.deleteSelected') })) actions.deleteWorkouts(routeId, workoutIds);
    },
    [actions, confirm, t],
  );

  const handleSidebarWidth = useCallback((width) => {
    const next = Math.min(SIDEBAR_WIDTH.max, Math.max(SIDEBAR_WIDTH.min, Math.round(width)));
    setSidebarWidth(next);
    try {
      localStorage.setItem(SIDEBAR_WIDTH_KEY, String(next));
    } catch {
      // The new width still applies for this visit.
    }
  }, []);

  const handleRouteSubmit = (route) => {
    if (dialog.type === 'createRoute') actions.addRoute(route);
    else actions.updateRoute(route);
    setSelectedRouteId(route.id);
    closeDialog();
  };

  const handleWorkoutSubmit = (workout) => {
    if (dialog.type === 'addWorkout') actions.addWorkout(dialog.routeId, workout);
    else actions.updateWorkout(dialog.routeId, workout);
    closeDialog();
  };

  return (
    <div className={`home-page${compact && routesOpen ? ' routes-open' : ''}`} style={{ '--sidebar-width': `${sidebarWidth}px` }}>
      <Sidebar
        width={sidebarWidth}
        onWidthChange={handleSidebarWidth}
        onClose={closeRoutes}
        routes={shownRoutes}
        status={shownStatus}
        selectedRouteId={shownSelectedId}
        onSelectRoute={handleSelectRoute}
        onAddRoute={handleAddRoute}
        onEditRoute={handleEditRoute}
        onDeleteRoute={handleDeleteRoute}
        onMoveRoute={actions.moveRoute}
        onAddWorkout={handleAddWorkout}
        onEditWorkout={handleEditWorkout}
        onDeleteWorkout={handleDeleteWorkout}
        onDeleteWorkouts={handleDeleteWorkouts}
        signedIn={signedIn}
        connectedSources={showingPerson ? null : connected}
        onToggleSource={toggleRouteSource}
        readOnly={showingPerson}
        viewingUser={viewing ? { id: viewing.id, name: viewing.name } : null}
        onCloseViewing={closeViewing}
        onOpenPerson={signedIn ? openPerson : undefined}
        viewRequest={viewRequest}
      />

      <main className="map-area">

        {!showingPerson && countryArrivals.length > 0 && (
          <div className="country-notices">
            {countryArrivals.map((arrival) => (
              <div key={arrival.id} className="page-alert alert alert-success country-notice" role="status">
                <span className="page-alert-text">{describeCountryArrival(arrival)}</span>
                <CountryFlag code={arrival.code} name={arrival.name} reached />
                <button
                  type="button"
                  className="close-btn"
                  onClick={() => dismissArrival(arrival.id)}
                  aria-label={t('country.dismiss', { name: arrival.name })}
                >
                  ×
                </button>
              </div>
            ))}
            {countryArrivals.length > 1 && (
              <button type="button" className="btn btn-secondary btn-small country-notices-close" onClick={dismissArrivals}>
                {t('common.closeAll')}
              </button>
            )}
          </div>
        )}
        {!showingPerson && completedNotice.length > 0 && (
          <div className="page-alert alert alert-success completion-notice" role="status">
            <span className="page-alert-text">{completionMessage(completedNotice, t)}</span>
            <button type="button" className="close-btn" onClick={() => setCompletedNotice([])} aria-label={t('common.dismiss')}>
              ×
            </button>
          </div>
        )}
        {!showingPerson && importNotice && (
          <div className="page-alert alert alert-info" role="status">
            <span className="page-alert-text">{translateText(importNotice)}</span>
            <button type="button" className="close-btn" onClick={() => setImportNotice('')} aria-label={t('common.dismiss')}>
              ×
            </button>
          </div>
        )}
        {notice && (
          <div className="page-alert alert alert-info" role="status">
            <span className="page-alert-text">{translateText(notice)}</span>
            <button type="button" className="close-btn" onClick={dismissNotice} aria-label={t('common.dismiss')}>
              ×
            </button>
          </div>
        )}
        {showingPerson && viewing.status === 'error' && (
          <div className="page-alert alert alert-error" role="alert">
            {translateText(viewing.error)}
          </div>
        )}
        {!showingPerson && status === 'error' && (
          <div className="page-alert alert alert-error" role="alert">
            {t('home.loadFailed', { message: error?.message })}
          </div>
        )}
        {!showingPerson && saveError && (
          <div className="page-alert alert alert-error" role="alert">
            {translateText(saveError.message)}
          </div>
        )}

        <div className="map-stage">
          <RouteMap
            route={showRouteForm ? preview ?? (dialog?.type === 'editRoute' ? dialogRoute : null) : selectedRoute}
            editable={showRouteForm}
            picking={Boolean(mapPlace?.picking)}
            pins={mapPlace?.pins}
            holdView={Boolean(mapPlace?.holdView)}
            onMapClick={handleMapClick}
            onEndpointDrag={handleEndpointDrag}
          />
          <div className="map-brand" aria-hidden="true">
            <Brand />
          </div>
          {compact && routesOpen && (
            <button type="button" className="routes-backdrop" aria-label={t('nav.closeRoutes')} onClick={closeRoutes} />
          )}
          {compact && !routesOpen && !showRouteForm && !showWorkoutForm && (
            <button type="button" className="routes-toggle" onClick={() => setRoutesOpen(true)}>
              {t('nav.routes')}
            </button>
          )}
          <a className="privacy-link" href="/privacy">
            {t('nav.privacy')}
          </a>
          <div className="map-corner">
            <NotificationBell />
            <div className="map-account">
              <AccountMenu
                connectionVersion={connectionVersion}
                onManageIntegration={(id) =>
                  (id === 'garmin' || id === 'strava') &&
                  setProviderDialog({ id, title: id === 'strava' ? 'Strava' : 'Garmin', notice: '' })
                }
              />
            </div>
          </div>
          {showRouteForm && (
            <RouteForm
              key={dialog.routeId ?? 'new'}
              route={dialogRoute ?? undefined}
              onSubmit={handleRouteSubmit}
              onCancel={closeDialog}
              onPreview={setPreview}
              onMapPlace={onMapPlace}
              onMapHandlers={onMapHandlers}
              onImportPast={setImportRouteId}
              connectionVersion={connectionVersion}
              defaultVisibility={user?.defaultRouteVisibility}
            />
          )}
        </div>
      </main>

      {importRoute && (
        <ImportPastDialog
          route={importRoute}
          policy={overlapPolicy}
          onPolicy={chooseOverlapPolicy}
          connectionVersion={connectionVersion}
          onClose={() => setImportRouteId(null)}
          onImported={(workouts, policy) => {
            const result = assignWorkoutsToRoutes(routes, workouts, [importRoute.id], policy);
            actions.assignWorkouts(workouts, [importRoute.id], policy);
            reportImport(result, policy, importRoute.name);
          }}
        />
      )}

      {providerDialog && (
        <GarminDialog
          provider={providerDialog.id}
          title={providerDialog.title}
          routes={routes}
          notice={providerDialog.notice}
          policy={overlapPolicy}
          onPolicy={chooseOverlapPolicy}
          onClose={() => setProviderDialog(null)}
          onImported={(workouts, routeIds, policy) => {
            const result = assignWorkoutsToRoutes(routes, workouts, routeIds, policy);
            actions.assignWorkouts(workouts, routeIds, policy);
            return reportImport(result, policy, '');
          }}
          onDisconnected={() => {
            setProviderDialog(null);
            setConnectionVersion((version) => version + 1);
          }}
        />
      )}

      {showWorkoutForm && (
        <WorkoutForm
          key={dialog.workoutId ?? 'new'}
          route={dialogRoute}
          workout={dialogWorkout ?? undefined}
          onSubmit={handleWorkoutSubmit}
          onCancel={closeDialog}
        />
      )}
    </div>
  );
};

export default HomePage;
