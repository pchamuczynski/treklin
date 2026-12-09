import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isRouteCompleted } from '../domain/autoImport';
import { useI18n } from '../i18n/useI18n';
import Brand from './Brand';
import CommunityPanel from './CommunityPanel';
import RouteListItem from './RouteListItem';
import './Sidebar.css';

const DRAG_MIME = 'application/x-map-runner-route';

const RouteSection = ({ title, count, open, onToggle, children }) => (
  <section className="route-section">
    <h3>
      <button type="button" className="route-section-toggle" aria-expanded={open} onClick={onToggle}>
        <span aria-hidden="true">{open ? '▼' : '▶'}</span>
        {title}
        <span className="route-section-count">{count}</span>
      </button>
    </h3>
    {open && children}
  </section>
);

const Sidebar = ({
  routes,
  status,
  selectedRouteId,
  width,
  onWidthChange,
  onClose,
  onSelectRoute,
  onAddRoute,
  onEditRoute,
  onDeleteRoute,
  onMoveRoute,
  onAddWorkout,
  onEditWorkout,
  onDeleteWorkout,
  onDeleteWorkouts,
  signedIn = false,
  connectedSources = null,
  onToggleSource,
  readOnly = false,
  viewingUser = null,
  onCloseViewing,
  onOpenPerson,
  viewRequest = 0,
}) => {
  const { t } = useI18n();
  const [draggedId, setDraggedId] = useState(null);
  const [dropTargetId, setDropTargetId] = useState(null);
  const draggedIdRef = useRef(null);
  const [expandedId, setExpandedId] = useState(null);
  const [tab, setTab] = useState('routes');
  const [activeOpen, setActiveOpen] = useState(true);
  const [completedOpen, setCompletedOpen] = useState(false);

  useEffect(() => {
    if (!viewRequest) return;
    setTab('routes');
    setActiveOpen(true);
    setCompletedOpen(true);
  }, [viewRequest]);
  const widthRef = useRef(width);
  widthRef.current = width;

  const resizeBy = useCallback((delta) => onWidthChange(widthRef.current + delta), [onWidthChange]);

  const startResize = (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startWidth = widthRef.current;
    const move = (moveEvent) => onWidthChange(startWidth + moveEvent.clientX - startX);
    const stop = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
  };

  const toggleExpanded = useCallback((routeId) => setExpandedId((current) => (current === routeId ? null : routeId)), []);

  const sameSection = useCallback(
    (sourceId, targetId) => {
      const source = routes.find((route) => route.id === sourceId);
      const target = routes.find((route) => route.id === targetId);
      return Boolean(source && target && isRouteCompleted(source) === isRouteCompleted(target));
    },
    [routes],
  );

  const dragHandlers = useMemo(
    () => ({
      onDragStart: (e, routeId) => {
        draggedIdRef.current = routeId;
        setDraggedId(routeId);
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData(DRAG_MIME, routeId);
      },
      onDragEnd: () => {
        draggedIdRef.current = null;
        setDraggedId(null);
        setDropTargetId(null);
      },
      onDragOver: (e, targetId) => {
        if (!e.dataTransfer.types.includes(DRAG_MIME) || !sameSection(draggedIdRef.current, targetId)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setDropTargetId((current) => (current === targetId ? current : targetId));
      },
      onDrop: (e, targetId) => {
        e.preventDefault();
        const routeId = e.dataTransfer.getData(DRAG_MIME);
        draggedIdRef.current = null;
        setDraggedId(null);
        setDropTargetId(null);
        if (routeId && routeId !== targetId && sameSection(routeId, targetId)) onMoveRoute(routeId, targetId);
      },
    }),
    [onMoveRoute, sameSection],
  );

  const active = routes.filter((route) => !isRouteCompleted(route));
  const completed = routes.filter((route) => isRouteCompleted(route));

  const dropPlacement = (routeId) => {
    if (!draggedId || dropTargetId !== routeId || draggedId === routeId) return null;
    const from = routes.findIndex((route) => route.id === draggedId);
    const to = routes.findIndex((route) => route.id === routeId);
    if (from === -1 || to === -1) return null;
    return from < to ? 'after' : 'before';
  };

  const renderRoutes = (items) => (
    <ul className="routes-list">
      {items.map((route) => (
        <RouteListItem
          key={route.id}
          route={route}
          isSelected={route.id === selectedRouteId}
          isExpanded={route.id === expandedId}
          isDragging={route.id === draggedId}
          dropPlacement={dropPlacement(route.id)}
          onSelect={onSelectRoute}
          onToggleExpanded={toggleExpanded}
          onEdit={onEditRoute}
          onDelete={onDeleteRoute}
          onAddWorkout={onAddWorkout}
          onEditWorkout={onEditWorkout}
          onDeleteWorkout={onDeleteWorkout}
          onDeleteWorkouts={onDeleteWorkouts}
          dragHandlers={dragHandlers}
          readOnly={readOnly}
          signedIn={signedIn}
          connectedSources={connectedSources}
          onToggleSource={onToggleSource}
        />
      ))}
    </ul>
  );

  return (
    <aside className="sidebar" aria-label={tab === 'routes' ? t('nav.routes') : t('nav.community')}>
      <div className="sidebar-header">
        <Brand heading />
        {status === 'loading' && tab === 'routes' && <span className="spinner" aria-label={t('nav.loadingRoutes')} />}
        <button type="button" className="sidebar-close" onClick={onClose} aria-label={t('common.close')}>
          ×
        </button>
      </div>
      <div className="sidebar-tabs" role="tablist" aria-label={t('nav.sidebar')}>
        <button type="button" role="tab" aria-selected={tab === 'routes'} className="sidebar-tab" onClick={() => setTab('routes')}>
          {t('nav.routes')}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'community'} className="sidebar-tab" onClick={() => setTab('community')}>
          {t('nav.community')}
        </button>
      </div>
      <div className="sidebar-content">
        {tab === 'community' ? (
          <CommunityPanel signedIn={signedIn} onOpenPerson={onOpenPerson} />
        ) : (
          <>
            {viewingUser && (
              <div className="viewing-person">
                <p>{t('nav.personRoutes', { name: viewingUser.name })}</p>
                <button type="button" className="btn btn-secondary btn-small" onClick={onCloseViewing}>
                  {t('nav.myRoutes')}
                </button>
              </div>
            )}
            {!readOnly && (
              <button type="button" className="add-route-btn" onClick={onAddRoute} disabled={status !== 'ready'}>
                {t('nav.addRoute')}
              </button>
            )}

            {status === 'ready' && routes.length === 0 && (
              <p className="sidebar-empty">
                {viewingUser ? t('nav.noRoutesPerson', { name: viewingUser.name }) : t('nav.noRoutes')}
              </p>
            )}

            {active.length > 0 && (
              <RouteSection title={t('nav.active')} count={active.length} open={activeOpen} onToggle={() => setActiveOpen((open) => !open)}>
                {renderRoutes(active)}
              </RouteSection>
            )}

            {completed.length > 0 && (
              <RouteSection
                title={t('nav.completed')}
                count={completed.length}
                open={completedOpen}
                onToggle={() => setCompletedOpen((open) => !open)}
              >
                {renderRoutes(completed)}
              </RouteSection>
            )}
          </>
        )}
      </div>
      <div
        className="sidebar-resize"
        role="separator"
        aria-orientation="vertical"
        aria-label={t('nav.resize')}
        aria-valuemin={240}
        aria-valuemax={640}
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={startResize}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          resizeBy(event.key === 'ArrowLeft' ? -16 : 16);
        }}
      />
    </aside>
  );
};

export default Sidebar;
