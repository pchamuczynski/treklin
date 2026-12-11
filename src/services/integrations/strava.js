/**
 * Maps Strava activities (https://developers.strava.com/docs/reference/#api-models-SummaryActivity)
 * onto app workouts. Unsupported sport types are skipped.
 */
import { WORKOUT_SOURCES, createWorkout } from '../../domain/workout';

const SPORT_TYPE_TO_ACTIVITY = Object.freeze({
  Run: 'Running',
  TrailRun: 'Running',
  VirtualRun: 'Treadmill',
  Walk: 'Walking',
  Hike: 'Hiking',
  Ride: 'Cycling',
  MountainBikeRide: 'Cycling',
  GravelRide: 'Cycling',
  EBikeRide: 'Cycling',
  EMountainBikeRide: 'Cycling',
  VirtualRide: 'Stationary bike',
  Swim: 'Swimming',
  Kayaking: 'Kayaking',
  Rowing: 'Rowing',
  VirtualRow: 'Indoor rower',
  RollerSki: 'Rollerski',
  NordicSki: 'Cross-country skiing',
  AlpineSki: 'Downhill skiing',
  BackcountrySki: 'Downhill skiing',
  IceSkate: 'Ice skating',
  InlineSkate: 'Roller skating',
});

export const mapStravaActivity = (activity) => {
  const sport = activity?.sport_type ?? activity?.type;
  const kind = sport === 'Run' && activity?.trainer ? 'Treadmill'
    : sport === 'Ride' && activity?.trainer ? 'Stationary bike'
    : SPORT_TYPE_TO_ACTIVITY[sport];
  const distance = Number(activity?.distance);
  const startedAt = Date.parse(activity?.start_date);
  if (!kind || !(distance > 0) || activity.id == null || typeof activity.start_date_local !== 'string') return null;

  return createWorkout({
    // start_date_local is local wall-clock time, so its date part is the user's calendar day.
    date: activity.start_date_local.slice(0, 10),
    activity: kind,
    distance,
    duration: activity.elapsed_time,
    source: WORKOUT_SOURCES.STRAVA,
    externalId: activity.id,
    startedAt: Number.isFinite(startedAt) ? new Date(startedAt).toISOString() : null,
  });
};
