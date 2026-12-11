import { describe, expect, it } from 'vitest';
import { sanitizeRoutes } from './schema';

const legacyRoute = {
  id: 1718800000000,
  name: 'Warsaw → Krakow',
  from: 'Warsaw',
  to: 'Krakow',
  activities: ['Running'],
  coordinates: [
    [52.2297, 21.0122],
    [50.0647, 19.945],
  ],
  distance: 295000,
  duration: 10800,
  provider: 'google',
  coveredDistance: 999999, // stale stored value - must be ignored
  created: '2025-06-19T10:00:00.000Z',
  workouts: [
    { id: '1718800000001', date: '2025-06-19', activity: 'Running', distance: 5000, timestamp: '2025-06-19T10:00:00.000Z' },
  ],
};

describe('sanitizeRoutes', () => {
  it('migrates the legacy v1 format', () => {
    const [route] = sanitizeRoutes([legacyRoute]);
    expect(route.id).toBe('1718800000000');
    expect(route.createdAt).toBe('2025-06-19T10:00:00.000Z');
    expect(route).not.toHaveProperty('coveredDistance');
    expect(route.visibility).toBe('public');
    expect(route.via).toEqual([]);
    expect(route.deadline).toBeNull();
    expect(route.autoImport).toEqual({ enabled: false, activities: [], sources: [], since: null, excluded: [] });
    expect(route.workouts[0]).toMatchObject({ source: 'manual', externalId: null, createdAt: '2025-06-19T10:00:00.000Z' });
  });

  it('drops malformed routes and workouts instead of crashing', () => {
    const routes = sanitizeRoutes([
      null,
      'nope',
      { ...legacyRoute, id: 2, coordinates: [[1, 2]] },
      { ...legacyRoute, id: 3, workouts: [{ id: 'x', date: 'bad', activity: 'Running', distance: 1 }, 7] },
    ]);
    expect(routes.map((r) => r.id)).toEqual(['3']);
    expect(routes[0].workouts).toEqual([]);
  });

  it('maps legacy free-text route activities onto supported ones', () => {
    const [route] = sanitizeRoutes([{ ...legacyRoute, activities: ['running', 'cycling', 'Yoga', 'XC ski'] }]);
    expect(route.activities).toEqual(['Running', 'Cycling', 'Cross-country skiing']);
  });

  it('keeps public, private, and friends, and treats anything else as public', () => {
    const routes = sanitizeRoutes([
      { ...legacyRoute, id: 'public', visibility: 'public' },
      { ...legacyRoute, id: 'private', visibility: 'private' },
      { ...legacyRoute, id: 'friends', visibility: 'friends' },
      { ...legacyRoute, id: 'other', visibility: 'secret' },
    ]);
    expect(routes.map((route) => route.visibility)).toEqual(['public', 'private', 'friends', 'public']);
  });

  it('removes duplicate ids and non-array input', () => {
    expect(sanitizeRoutes([legacyRoute, legacyRoute])).toHaveLength(1);
    expect(sanitizeRoutes({})).toEqual([]);
  });

  it('keeps intermediate stops and drops a stop without a name', () => {
    const [route] = sanitizeRoutes([{
      ...legacyRoute,
      id: 9,
      via: [
        { name: 'Poznan', point: [52.4, 16.9] },
        { name: '  ', point: [1, 2] },
        { name: 'Lodz', point: [99, 0] },
        'Berlin',
      ],
    }]);
    expect(route.via).toEqual([
      { name: 'Poznan', point: [52.4, 16.9] },
      { name: 'Lodz', point: null },
      { name: 'Berlin', point: null },
    ]);
  });

  it('keeps the destination when a route has more points than the store allows', () => {
    const coordinates = Array.from({ length: 50_001 }, (_, index) => [index / 1000, index / 1000]);
    const [route] = sanitizeRoutes([{ ...legacyRoute, coordinates }]);
    expect(route.coordinates.length).toBeLessThanOrEqual(50_000);
    expect(route.coordinates[0]).toEqual(coordinates[0]);
    expect(route.coordinates.at(-1)).toEqual(coordinates.at(-1));
  });

  it('keeps a real deadline and drops one that is not a date', () => {
    const [kept] = sanitizeRoutes([{ ...legacyRoute, id: 'dated', deadline: '2026-12-20' }]);
    const [dropped] = sanitizeRoutes([{ ...legacyRoute, id: 'junk', deadline: 'soon' }]);
    expect(kept.deadline).toBe('2026-12-20');
    expect(dropped.deadline).toBeNull();
  });

  it('strips control characters and enforces length limits', () => {
    const [route] = sanitizeRoutes([{ ...legacyRoute, name: `evil\u0000${'x'.repeat(500)}` }]);
    expect(route.name.startsWith('evilx')).toBe(true);
    expect(route.name.length).toBe(100);
  });
});
