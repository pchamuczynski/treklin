/**
 * Finding people by name, following them, and the events those actions create.
 * Search never returns an email address. A follower is still listed after they hide their profile.
 */
import { randomUUID } from 'node:crypto';
import { transaction } from '../db.js';

const likePattern = (query) => `%${String(query).replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

const toPerson = (row) => ({
  id: row.id,
  name: row.name,
  avatarUrl: row.avatar_url ?? null,
  following: Boolean(row.following),
  canFollow: Boolean(row.can_follow),
});

export const createCommunityRepository = (db) => {
  const searchStmt = db.prepare(`
    SELECT id, name, avatar_url,
      EXISTS(SELECT 1 FROM follows WHERE follower_id = ? AND followee_id = users.id) AS following
    FROM users
    WHERE discoverable = 1
      AND id != ?
      AND name LIKE ? ESCAPE '\\'
    ORDER BY name COLLATE NOCASE, id
    LIMIT 20
  `);
  const byId = db.prepare('SELECT id, discoverable, allow_follow FROM users WHERE id = ?');
  const existingFollow = db.prepare('SELECT 1 AS ok FROM follows WHERE follower_id = ? AND followee_id = ?');
  const insertFollow = db.prepare('INSERT INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)');
  const deleteFollow = db.prepare('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?');
  const followersStmt = db.prepare(`
    SELECT u.id, u.name, u.avatar_url,
      EXISTS(SELECT 1 FROM follows mine WHERE mine.follower_id = ? AND mine.followee_id = u.id) AS following,
      (u.discoverable = 1 AND u.allow_follow = 1) AS can_follow
    FROM follows f
    JOIN users u ON u.id = f.follower_id
    WHERE f.followee_id = ?
    ORDER BY f.created_at DESC, u.name COLLATE NOCASE
    LIMIT 100
  `);
  const insertEvent = db.prepare(
    'INSERT INTO community_events (id, user_id, type, actor_id, created_at) VALUES (?, ?, ?, ?, ?)',
  );
  const listEventsStmt = db.prepare(`
    SELECT community_events.id, community_events.type, community_events.created_at,
      users.id AS actor_id, users.name AS actor_name, users.avatar_url
    FROM community_events
    JOIN users ON users.id = community_events.actor_id
    WHERE community_events.user_id = ?
    ORDER BY community_events.created_at DESC, community_events.id DESC
    LIMIT 50
  `);
  const deleteEvent = db.prepare('DELETE FROM community_events WHERE id = ? AND user_id = ?');
  const deleteEvents = db.prepare('DELETE FROM community_events WHERE user_id = ?');

  const addEvent = (userId, type, actorId) => {
    if (userId === actorId) return;
    insertEvent.run(randomUUID(), userId, type, actorId, new Date().toISOString());
  };

  return {
    search(viewerId, query) {
      return searchStmt.all(viewerId, viewerId, likePattern(query.trim())).map((row) => toPerson({ ...row, can_follow: 1 }));
    },

    /** Everyone who follows this account, including people hidden from search. */
    followers(userId) {
      return followersStmt.all(userId, userId).map(toPerson);
    },

    events(userId) {
      return listEventsStmt.all(userId).map((row) => ({
        id: row.id,
        type: row.type,
        createdAt: row.created_at,
        actor: { id: row.actor_id, name: row.actor_name, avatarUrl: row.avatar_url ?? null },
      }));
    },

    dismissEvent(userId, eventId) {
      deleteEvent.run(eventId, userId);
    },

    dismissEvents(userId) {
      deleteEvents.run(userId);
    },

    /** Records an event for `userId` about something `actorId` did. Used when a friend invitation is accepted. */
    addEvent,

    /**
     * @throws {Error & { status: number }} when the follow is not allowed
     */
    follow(viewerId, targetId) {
      if (viewerId === targetId) {
        const error = new Error('You cannot follow yourself.');
        error.status = 400;
        throw error;
      }
      const target = byId.get(targetId);
      if (!target || !target.discoverable) {
        const error = new Error('That person could not be found.');
        error.status = 404;
        throw error;
      }
      if (!target.allow_follow) {
        const error = new Error('This person does not allow follows.');
        error.status = 403;
        throw error;
      }
      if (existingFollow.get(viewerId, targetId)) return;
      const now = new Date().toISOString();
      transaction(db, () => {
        insertFollow.run(viewerId, targetId, now);
        addEvent(targetId, 'followed', viewerId);
      });
    },

    unfollow(viewerId, targetId) {
      deleteFollow.run(viewerId, targetId);
    },
  };
};
