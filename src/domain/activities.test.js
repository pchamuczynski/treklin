import { describe, expect, it } from 'vitest';
import { ACTIVITIES, isWorkoutActivity, normalizeActivities, normalizeActivity } from './activities.js';
import { validateRouteInput } from './route';
import { validateWorkoutInput } from './workout';

describe('activities', () => {
  it('supports the full list', () => {
    expect(ACTIVITIES).toEqual([
      'Running',
      'Treadmill',
      'Walking',
      'Hiking',
      'Cycling',
      'Stationary bike',
      'Motorcycle',
      'Swimming',
      'Kayaking',
      'Rowing',
      'Indoor rower',
      'Rollerski',
      'Ice skating',
      'Roller skating',
      'Cross-country skiing',
      'Downhill skiing',
    ]);
  });

  it('maps free text and aliases onto supported activities', () => {
    expect(normalizeActivity('cycling')).toBe('Cycling');
    expect(normalizeActivity(' Roller-ski ')).toBe('Rollerski');
    expect(normalizeActivity('XC ski')).toBe('Cross-country skiing');
    expect(normalizeActivity('Nordic skiing')).toBe('Cross-country skiing');
    expect(normalizeActivity('Treadmill')).toBe('Treadmill');
    expect(normalizeActivity('Indoor rower')).toBe('Indoor rower');
    expect(normalizeActivity('stationary bike')).toBe('Stationary bike');
    expect(normalizeActivity('motorbike')).toBe('Motorcycle');
    expect(normalizeActivity('ice skate')).toBe('Ice skating');
    expect(normalizeActivity('inline skate')).toBe('Roller skating');
    expect(normalizeActivity('alpine ski')).toBe('Downhill skiing');
    expect(normalizeActivity('rowing')).toBe('Rowing');
    expect(normalizeActivity('Yoga')).toBeNull();
  });

  it('normalizes lists: unknown dropped, duplicates removed, canonical order', () => {
    expect(normalizeActivities(['swim', 'Running', 'yoga', 'run', 'Kayak'])).toEqual(['Running', 'Swimming', 'Kayaking']);
    expect(normalizeActivities(undefined)).toEqual([]);
  });

  it('keeps legacy "Other" valid for stored workouts only', () => {
    expect(isWorkoutActivity('Other')).toBe(true);
    expect(ACTIVITIES).not.toContain('Other');
  });

  it('requires at least one supported activity on a route', () => {
    expect(validateRouteInput({ from: 'A', to: 'B', activities: [] })).toHaveProperty('activities');
    expect(validateRouteInput({ from: 'A', to: 'B', activities: ['Swimming'] })).not.toHaveProperty('activities');
  });

  it('limits workouts to the allowed activities', () => {
    const input = { date: '2025-01-01', activity: 'Kayaking', distanceKm: '3' };
    expect(validateWorkoutInput(input, '2025-01-02', ['Running'])).toHaveProperty('activity');
    expect(validateWorkoutInput(input, '2025-01-02', ['Running', 'Kayaking'])).toEqual({});
  });
});
