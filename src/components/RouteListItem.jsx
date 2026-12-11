import { memo, useEffect, useRef, useState } from 'react';
import { completionDate, importSourceLabel, isRouteCompleted } from '../domain/autoImport';
import { deadlineView, getCoveredDistance, getProgress } from '../domain/route';
import { normalizeVisibility, visibilityLabel } from '../domain/visibility';
import { totalWorkoutDuration } from '../domain/workout';
import { activityName } from '../i18n/translate';
import { useI18n } from '../i18n/useI18n';
import { formatDate, formatDateTime, formatDistance, formatDuration, formatPercent, formatRemaining, placeCity } from '../lib/format';
import ActivityIcon from './ActivityIcon';
import RouteBadges from './RouteBadges';

const RouteListItem = memo(function RouteListItem({
  route,
  isSelected,
  isExpanded,
  isDragging,
  dropPlacement,
  onSelect,
  onToggleExpanded,
  onEdit,
  onDelete,
  onAddWorkout,
  onEditWorkout,
  onDeleteWorkout,
  onDeleteWorkouts,
  dragHandlers,
  signedIn = false,
  connectedSources = null,
  onToggleSource,
  readOnly = false,
}) {
  const { t } = useI18n();
  const progress = getProgress(route);
  const workoutCount = route.workouts.length;
  const workoutsId = `workouts-${route.id}`;
  const completed = isRouteCompleted(route);
  const finishedOn = completionDate(route);
  const [folded, setFolded] = useState(completed);
  const [checkedIds, setCheckedIds] = useState(() => new Set());
  const checked = route.workouts.filter((workout) => checkedIds.has(workout.id));
  const allChecked = route.workouts.length > 0 && checked.length === route.workouts.length;
  const selectAllRef = useRef(null);

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = checked.length > 0 && !allChecked;
  }, [checked.length, allChecked]);

  const deadline = deadlineView(route);
  const visibilityMark = readOnly ? null : (
    <span className="route-visibility">{t('visibility.mark', { label: visibilityLabel(normalizeVisibility(route.visibility)) })}</span>
  );

  const toggleChecked = (workoutId) => {
    setCheckedIds((current) => {
      const next = new Set(current);
      if (next.has(workoutId)) next.delete(workoutId);
      else next.add(workoutId);
      return next;
    });
  };

  return (
    <li
      className={`route-item ${isSelected ? 'selected' : ''} ${isDragging ? 'dragging' : ''} ${dropPlacement ? `drop-${dropPlacement}` : ''}`}
      draggable={!readOnly}
      onDragStart={readOnly ? undefined : (e) => dragHandlers.onDragStart(e, route.id)}
      onDragEnd={readOnly ? undefined : dragHandlers.onDragEnd}
      onDragOver={readOnly ? undefined : (e) => dragHandlers.onDragOver(e, route.id)}
      onDrop={readOnly ? undefined : (e) => dragHandlers.onDrop(e, route.id)}
    >
      {!readOnly && (
        <div className="drag-handle" aria-hidden="true">
          ⋮⋮
        </div>
      )}

      <div className="route-content">
        <p className="route-dates">
          <span className="route-created-line">{t('route.createdOn', { date: formatDateTime(route.createdAt) })}</span>
          {deadline && (
            <span className="route-deadline">
              <span className="route-created-line">{t('route.passesOn', { date: formatDate(deadline.deadline) })}</span>
              <span className={`route-deadline-when is-${deadline.state}`}>{formatRemaining(deadline.remainingMs)}</span>
            </span>
          )}
        </p>
        <div className="route-fold-row">
          <button
            type="button"
            className="fold-route-btn"
            onClick={() => setFolded((value) => !value)}
            aria-expanded={!folded}
            title={folded ? t('route.unfold') : t('route.fold')}
            aria-label={folded ? t('route.unfoldName', { name: route.name }) : t('route.foldName', { name: route.name })}
          >
            {folded ? '▶' : '▼'}
          </button>
          <button type="button" className="route-select" onClick={() => onSelect(route.id)} aria-pressed={isSelected}>
            <span className="route-title">
              <span className="route-name">{route.name}</span>
              {visibilityMark}
            </span>
            {folded ? (
              <span className="route-details">
                <span className="route-path">
                  {placeCity(route.from)} → {placeCity(route.to)}
                </span>
                <span className="route-covered">
                  {formatDistance(getCoveredDistance(route))} / {formatDistance(route.distance)}
                </span>
              </span>
            ) : (
              <span className="route-details">
                <span className="route-distance">{formatDistance(route.distance)}</span>
                <span className="route-path">
                  {route.from} → {route.to}
                </span>
                <span className="route-activities">
                  {route.activities.length > 0
                    ? route.activities.map((activity) => (
                        <span key={activity} className="route-activity">
                          <ActivityIcon activity={activity} size={12} />
                          {activityName(activity)}
                        </span>
                      ))
                    : t('route.noActivities')}
                </span>
                {completed && finishedOn && (
                  <span className="route-auto-import route-completed">{t('route.completedOn', { date: formatDate(finishedOn) })}</span>
                )}
                {!completed && route.autoImport.enabled && (
                  <span className="route-auto-import" title={t('route.importingSince', { date: formatDateTime(route.autoImport.since) })}>
                    {t('route.importingSinceShort', { date: formatDateTime(route.autoImport.since) })}
                  </span>
                )}
              </span>
            )}
          </button>
        </div>

        <RouteBadges route={route} />

        {!readOnly && !completed && signedIn && connectedSources && (
          <div className="route-sources">
            {connectedSources.length === 0 ? (
              <span className="route-auto-import">{t('route.connectToImport')}</span>
            ) : (
              connectedSources.map((id) => (
                <label key={id} className="route-source">
                  <input
                    type="checkbox"
                    checked={(route.autoImport.sources ?? []).includes(id)}
                    onChange={(event) => onToggleSource(route.id, id, event.target.checked)}
                  />
                  {importSourceLabel(id)}
                </label>
              ))
            )}
          </div>
        )}

        {!folded && <div className="route-progress">
          <div
            className="progress-bar-mini"
            role="progressbar"
            aria-label={t('route.progress')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
          >
            <div className="progress-fill-mini" style={{ width: `${progress * 100}%` }} />
          </div>
          <div className="route-stats-row">
            <span className="workout-count-mini">
              {t(workoutCount === 1 ? 'route.workoutOne' : 'route.workouts', { count: workoutCount })}
              <span className="workout-time-mini" title={t('route.totalTime')}>
                {' '}
                · {formatDuration(totalWorkoutDuration(route.workouts))}
              </span>
            </span>
            <span className="progress-percentage">
              {formatDistance(getCoveredDistance(route))} ({formatPercent(progress)})
            </span>
            <div className="progress-actions">
              <button
                type="button"
                className="expand-workouts-btn"
                onClick={() => onToggleExpanded(route.id)}
                aria-expanded={isExpanded}
                aria-controls={workoutsId}
                title={t('route.viewWorkouts')}
              >
                {isExpanded ? '▼' : '▶'}
              </button>
              {!readOnly && (
                <button
                  type="button"
                  className="add-workout-mini-btn"
                  onClick={() => onAddWorkout(route.id)}
                  title={t('route.addWorkout')}
                  aria-label={t('route.addWorkoutTo', { name: route.name })}
                >
                  +
                </button>
              )}
            </div>
          </div>
          {isExpanded && !readOnly && workoutCount > 0 && (
            <label className="workout-select-all">
              <input
                ref={selectAllRef}
                type="checkbox"
                checked={allChecked}
                onChange={() => setCheckedIds(allChecked ? new Set() : new Set(route.workouts.map((workout) => workout.id)))}
              />
              {t('check.selectAll')}
            </label>
          )}
          {isExpanded && (
            <ul className="expanded-workouts" id={workoutsId}>
              {workoutCount > 0 ? (
                route.workouts.map((workout) => (
                  <li key={workout.id} className="workout-text-item">
                    {!readOnly && (
                      <label className="workout-row-check">
                        <input
                          type="checkbox"
                          checked={checkedIds.has(workout.id)}
                          onChange={() => toggleChecked(workout.id)}
                          aria-label={t('route.selectWorkout', { activity: activityName(workout.activity), date: formatDate(workout.date) })}
                        />
                      </label>
                    )}
                    <span className="workout-text-body">
                      <span className="workout-date">{formatDate(workout.date)}</span>
                      <span className="workout-text-info">
                        <ActivityIcon activity={workout.activity} size={14} />
                        <strong>{activityName(workout.activity)}</strong>
                        <span className="workout-distance">{formatDistance(workout.distance)}</span>
                      </span>
                    </span>
                    {!readOnly && (
                      <span className="item-actions">
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => onEditWorkout(route.id, workout.id)}
                          title={t('route.editWorkoutTitle')}
                        >
                          ✏️
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn-danger"
                          onClick={(e) => onDeleteWorkout(route.id, workout.id, e.currentTarget)}
                          title={t('route.deleteWorkoutTitle')}
                        >
                          🗑️
                        </button>
                      </span>
                    )}
                  </li>
                ))
              ) : (
                <li className="no-workouts">{t('route.noWorkouts')}</li>
              )}
            </ul>
          )}
          {isExpanded && !readOnly && checked.length > 0 && (
            <button
              type="button"
              className="delete-workouts-btn"
              onClick={(event) => onDeleteWorkouts(route.id, checked.map((workout) => workout.id), event.currentTarget)}
            >
              {t('route.deleteSelected')}
            </button>
          )}
        </div>}
      </div>

      {!readOnly && (
        <div className="item-actions">
          <button type="button" className="icon-btn" onClick={() => onEdit(route.id)} title={t('route.editRoute')}>
            ✏️
          </button>
          <button type="button" className="icon-btn icon-btn-danger" onClick={(e) => onDelete(route.id, e.currentTarget)} title={t('route.deleteRoute')}>
            🗑️
          </button>
        </div>
      )}
    </li>
  );
});

export default RouteListItem;
