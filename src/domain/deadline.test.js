import { describe, expect, it } from 'vitest';
import { setLanguage } from '../i18n/translate';
import { formatRemaining } from '../lib/format';
import { createRoute, deadlineView, updateRoute } from './route';

const geometry = { coordinates: [[0, 0], [0, 1]], distance: 1000, duration: 1, provider: 'osrm' };

const routeAt = (createdAt, deadline) => ({ createdAt, deadline });

describe('deadlineView', () => {
  const created = new Date(2026, 0, 1);
  const deadline = '2026-06-01';
  const end = new Date(2026, 5, 2).getTime();
  const total = end - created.getTime();
  const route = routeAt(created.toISOString(), deadline);

  it('stays green until less than 10% of the window is left', () => {
    expect(deadlineView(route, new Date(created.getTime() + total * 0.5)).state).toBe('ok');
    expect(deadlineView(route, new Date(end - total * 0.1)).state).toBe('ok');
  });

  it('turns orange inside the last 10% and red after the deadline day', () => {
    expect(deadlineView(route, new Date(end - total * 0.1 + 60_000)).state).toBe('soon');
    expect(deadlineView(route, new Date(end - 1)).state).toBe('soon');
    expect(deadlineView(route, new Date(end)).state).toBe('overdue');
  });

  it('is absent when the route has no deadline', () => {
    expect(deadlineView(routeAt(created.toISOString(), null))).toBeNull();
    expect(deadlineView(routeAt(created.toISOString(), 'soon'))).toBeNull();
  });
});

describe('deadline on a route', () => {
  it('keeps a deadline across edits that do not mention it, and clears one that is removed', () => {
    const created = createRoute(
      { name: 'R', from: 'A', to: 'B', activities: ['Running'], deadline: '2026-12-20' },
      geometry,
    );
    expect(created.deadline).toBe('2026-12-20');

    const renamed = updateRoute(created, { name: 'Renamed', from: 'A', to: 'B', activities: ['Running'] });
    expect(renamed.deadline).toBe('2026-12-20');

    const extended = updateRoute(created, { ...created, deadline: '2027-03-01' });
    expect(extended.deadline).toBe('2027-03-01');

    const cleared = updateRoute(created, { ...created, deadline: null });
    expect(cleared.deadline).toBeNull();
  });
});

describe('formatRemaining', () => {
  it('names the time left in the current language', () => {
    setLanguage('en');
    expect(formatRemaining(14 * 86_400_000)).toMatch(/14/);
    setLanguage('pl');
    expect(formatRemaining(14 * 86_400_000)).toMatch(/14/);
    expect(formatRemaining(-3 * 86_400_000)).toMatch(/3/);
    setLanguage('en');
  });
});
