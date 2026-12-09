import { describe, expect, it } from 'vitest';
import { mergeFollows, pendingInvitations } from './communityFollows';

const person = (id, extra = {}) => ({ id, name: id, avatarUrl: null, canFollow: true, canView: true, friendship: 'none', ...extra });

describe('mergeFollows', () => {
  it('shows who follows whom and leaves friends out', () => {
    const rows = mergeFollows(
      [person('ann', { following: true }), person('friend', { following: true, friendship: 'friends' })],
      [person('bob', { following: false }), person('ann', { following: true }), person('friend', { following: true, friendship: 'friends' })],
      [person('friend')],
    );

    expect(rows.map((row) => [row.id, row.direction, row.following])).toEqual([
      ['ann', 'You follow each other', true],
      ['bob', 'Follows you', false],
    ]);
  });

  it('keeps someone you follow when they do not follow you', () => {
    const rows = mergeFollows([person('cara', { following: true })], [], []);
    expect(rows).toEqual([expect.objectContaining({ id: 'cara', direction: 'You follow them', following: true, followsYou: false })]);
  });
});

describe('pendingInvitations', () => {
  it('lists a received invitation before a sent one and says which way it went', () => {
    const rows = pendingInvitations(
      [person('ann', { createdAt: '2026-12-09T10:00:00.000Z' })],
      [person('bob', { createdAt: '2026-12-09T11:00:00.000Z' })],
    );
    expect(rows.map((row) => [row.id, row.direction, row.friendship, row.canView])).toEqual([
      ['ann', 'Invitation received', 'received', false],
      ['bob', 'Invitation sent', 'sent', false],
    ]);
  });

  it('keeps one row when the same person is listed twice', () => {
    const rows = pendingInvitations([person('ann')], [person('ann')]);
    expect(rows).toEqual([expect.objectContaining({ id: 'ann', direction: 'Invitation received', friendship: 'received' })]);
  });
});
