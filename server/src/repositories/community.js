/**
 * Finding people by name, following them, inviting them to be friends, and the events those actions create.
 * Search never returns an email address. A follower is still listed after they hide their profile.
 * Routes are visible to someone you follow, someone who follows you, and an accepted friend.
 */

const friendshipSelect = (alias) => `
  (
    SELECT CASE
      WHEN status = 'accepted' THEN 'friends'
      WHEN requester_id = ? THEN 'sent'
      ELSE 'received'
    END
    FROM friendships
    WHERE user_low = min(?, ${alias}.id) AND user_high = max(?, ${alias}.id)
  ) AS friendship
`;
import { randomUUID } from 'node:crypto';
import { sanitizeRoutes } from '../../../src/domain/schema.js';
import { transaction } from '../db.js';

const likePattern = (query) => `%${String(query).replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

const toPerson = (row) => ({
  id: row.id,
  name: row.name,
  avatarUrl: row.avatar_url ?? null,
  following: Boolean(row.following),
  canFollow: Boolean(row.can_follow),
  canView: Boolean(row.can_view),
  friendship: row.friendship || 'none',
});

const toInvitation = (row) => ({
  id: row.id,
  name: row.name,
  avatarUrl: row.avatar_url ?? null,
  createdAt: row.created_at,
});

const orderedIds = (a, b) => (a < b ? [a, b] : [b, a]);

/** What another person is allowed to see. Integration ids and import settings stay on the owner's account. */
const SHARED_AUTO_IMPORT = Object.freeze({ enabled: false, activities: [], sources: [], since: null, excluded: [] });

const shareRoute = (route) => ({
  id: route.id,
  name: route.name,
  from: route.from,
  to: route.to,
  via: route.via ?? [],
  activities: route.activities,
  coordinates: route.coordinates,
  distance: route.distance,
  duration: route.duration,
  provider: route.provider,
  autoImport: SHARED_AUTO_IMPORT,
  workouts: route.workouts.map((workout) => ({
    id: workout.id,
    date: workout.date,
    activity: workout.activity,
    distance: workout.distance,
    duration: workout.duration,
    source: workout.source,
    startedAt: workout.startedAt,
    createdAt: workout.createdAt,
  })),
  deadline: route.deadline ?? null,
  createdAt: route.createdAt,
});

const fail = (status, message) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};

export const createCommunityRepository = (db) => {
  const searchStmt = db.prepare(`
    SELECT id, name, avatar_url,
      EXISTS(SELECT 1 FROM follows WHERE follower_id = ? AND followee_id = users.id) AS following,
      (
        EXISTS(SELECT 1 FROM follows WHERE follower_id = ? AND followee_id = users.id)
        OR EXISTS(SELECT 1 FROM follows WHERE follower_id = users.id AND followee_id = ?)
        OR EXISTS(
          SELECT 1 FROM friendships
          WHERE status = 'accepted' AND user_low = min(?, users.id) AND user_high = max(?, users.id)
        )
      ) AS can_view,
      ${friendshipSelect('users')}
    FROM users
    WHERE discoverable = 1
      AND id != ?
      AND name LIKE ? ESCAPE '\\'
    ORDER BY name COLLATE NOCASE, id
    LIMIT 20
  `);
  const byId = db.prepare('SELECT id, discoverable, allow_follow, allow_friend_invites FROM users WHERE id = ?');
  const existingFollow = db.prepare('SELECT 1 AS ok FROM follows WHERE follower_id = ? AND followee_id = ?');
  const insertFollow = db.prepare('INSERT INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)');
  const deleteFollow = db.prepare('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?');
  const followersStmt = db.prepare(`
    SELECT u.id, u.name, u.avatar_url,
      EXISTS(SELECT 1 FROM follows mine WHERE mine.follower_id = ? AND mine.followee_id = u.id) AS following,
      (u.discoverable = 1 AND u.allow_follow = 1) AS can_follow,
      1 AS can_view,
      ${friendshipSelect('u')}
    FROM follows f
    JOIN users u ON u.id = f.follower_id
    WHERE f.followee_id = ?
    ORDER BY f.created_at DESC, u.name COLLATE NOCASE
    LIMIT 100
  `);
  const followingStmt = db.prepare(`
    SELECT u.id, u.name, u.avatar_url,
      1 AS following,
      (u.discoverable = 1 AND u.allow_follow = 1) AS can_follow,
      1 AS can_view,
      ${friendshipSelect('u')}
    FROM follows f
    JOIN users u ON u.id = f.followee_id
    WHERE f.follower_id = ?
    ORDER BY f.created_at DESC, u.name COLLATE NOCASE
    LIMIT 100
  `);
  const personStmt = db.prepare('SELECT id, name, avatar_url FROM users WHERE id = ?');
  const linkedStmt = db.prepare(`
    SELECT 1 AS ok FROM follows
    WHERE (follower_id = ? AND followee_id = ?)
       OR (follower_id = ? AND followee_id = ?)
  `);
  const acceptedFriendStmt = db.prepare(
    `SELECT 1 AS ok FROM friendships WHERE status = 'accepted' AND user_low = ? AND user_high = ?`,
  );
  const friendshipStmt = db.prepare(
    'SELECT status, requester_id, created_at FROM friendships WHERE user_low = ? AND user_high = ?',
  );
  const insertFriendship = db.prepare(
    `INSERT INTO friendships (user_low, user_high, status, requester_id, created_at, updated_at) VALUES (?, ?, 'pending', ?, ?, ?)`,
  );
  const acceptFriendship = db.prepare(
    `UPDATE friendships SET status = 'accepted', updated_at = ? WHERE user_low = ? AND user_high = ? AND status = 'pending'`,
  );
  const deleteFriendship = db.prepare('DELETE FROM friendships WHERE user_low = ? AND user_high = ?');
  const friendsStmt = db.prepare(`
    SELECT u.id, u.name, u.avatar_url
    FROM friendships f
    JOIN users u ON u.id = CASE WHEN f.user_low = ? THEN f.user_high ELSE f.user_low END
    WHERE f.status = 'accepted' AND (f.user_low = ? OR f.user_high = ?)
    ORDER BY u.name COLLATE NOCASE, u.id
    LIMIT 100
  `);
  const receivedStmt = db.prepare(`
    SELECT u.id, u.name, u.avatar_url, f.created_at
    FROM friendships f
    JOIN users u ON u.id = f.requester_id
    WHERE f.status = 'pending' AND f.requester_id != ? AND (f.user_low = ? OR f.user_high = ?)
    ORDER BY f.created_at DESC, u.id
    LIMIT 100
  `);
  const sentStmt = db.prepare(`
    SELECT u.id, u.name, u.avatar_url, f.created_at
    FROM friendships f
    JOIN users u ON u.id = CASE WHEN f.user_low = ? THEN f.user_high ELSE f.user_low END
    WHERE f.status = 'pending' AND f.requester_id = ?
    ORDER BY f.created_at DESC, u.id
    LIMIT 100
  `);
  const routesStmt = db.prepare('SELECT data FROM route_sets WHERE user_id = ?');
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
      const pattern = likePattern(query.trim());
      return searchStmt
        .all(viewerId, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId, pattern)
        .map((row) => toPerson({ ...row, can_follow: 1 }));
    },

    /** Everyone who follows this account, including people hidden from search. */
    followers(userId) {
      return followersStmt.all(userId, userId, userId, userId, userId).map(toPerson);
    },

    /** Everyone this account follows. */
    following(userId) {
      return followingStmt.all(userId, userId, userId, userId).map(toPerson);
    },

    /** Accepted friends, invitations received, and invitations sent. */
    friendships(userId) {
      return {
        friends: friendsStmt.all(userId, userId, userId).map((row) => ({
          id: row.id,
          name: row.name,
          avatarUrl: row.avatar_url ?? null,
        })),
        received: receivedStmt.all(userId, userId, userId).map(toInvitation),
        sent: sentStmt.all(userId, userId).map(toInvitation),
      };
    },

    /**
     * Routes of someone the viewer follows, who follows the viewer, or who is an accepted friend.
     * @throws {Error & { status: number }}
     */
    sharedRoutes(viewerId, targetId) {
      if (viewerId === targetId) fail(404, 'That person could not be found.');
      const person = personStmt.get(targetId);
      if (!person) fail(404, 'That person could not be found.');
      const [low, high] = orderedIds(viewerId, targetId);
      const friend = Boolean(acceptedFriendStmt.get(low, high));
      if (!linkedStmt.get(viewerId, targetId, targetId, viewerId) && !friend) {
        fail(403, 'You can see routes of people you follow, people who follow you, and your friends.');
      }
      const stored = routesStmt.get(targetId);
      const routes = stored
        ? sanitizeRoutes(JSON.parse(stored.data))
            .filter((route) => route.visibility === 'public' || (friend && route.visibility === 'friends'))
            .map(shareRoute)
        : [];
      return {
        user: { id: person.id, name: person.name, avatarUrl: person.avatar_url ?? null },
        routes,
      };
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

    /**
     * Sends a friend invitation. A second invite from the same person does nothing.
     * @throws {Error & { status: number }}
     */
    invite(viewerId, targetId) {
      if (viewerId === targetId) fail(400, 'You cannot invite yourself.');
      const target = byId.get(targetId);
      if (!target) fail(404, 'That person could not be found.');
      const [low, high] = orderedIds(viewerId, targetId);
      transaction(db, () => {
        const existing = friendshipStmt.get(low, high);
        if (existing?.status === 'accepted') fail(409, 'You are already friends.');
        if (existing?.status === 'pending') {
          if (existing.requester_id === viewerId) return;
          fail(409, 'This person already invited you.');
        }
        if (!target.allow_friend_invites) fail(403, 'This person does not accept friend invitations.');
        const now = new Date().toISOString();
        insertFriendship.run(low, high, viewerId, now, now);
      });
    },

    /**
     * Accepts an invitation this account received.
     * Both people follow each other. A follow that already exists is left as it is.
     * The person who sent it gets one event: "accepted your friend invitation."
     * @throws {Error & { status: number }}
     */
    accept(viewerId, targetId) {
      if (viewerId === targetId) fail(404, 'That invitation could not be found.');
      const [low, high] = orderedIds(viewerId, targetId);
      transaction(db, () => {
        const existing = friendshipStmt.get(low, high);
        if (existing?.status === 'accepted') return;
        if (!existing || existing.status !== 'pending' || existing.requester_id === viewerId) {
          fail(404, 'That invitation could not be found.');
        }
        const now = new Date().toISOString();
        acceptFriendship.run(now, low, high);
        const followEachOther = (followerId, followeeId) => {
          if (!existingFollow.get(followerId, followeeId)) insertFollow.run(followerId, followeeId, now);
        };
        followEachOther(viewerId, existing.requester_id);
        followEachOther(existing.requester_id, viewerId);
        addEvent(existing.requester_id, 'friend_accepted', viewerId);
      });
    },

    /** Declines an invitation this account received. @throws {Error & { status: number }} */
    reject(viewerId, targetId) {
      if (viewerId === targetId) fail(404, 'That invitation could not be found.');
      const [low, high] = orderedIds(viewerId, targetId);
      transaction(db, () => {
        const existing = friendshipStmt.get(low, high);
        if (!existing || existing.status !== 'pending' || existing.requester_id === viewerId) {
          fail(404, 'That invitation could not be found.');
        }
        deleteFriendship.run(low, high);
      });
    },

    /**
     * Cancels an invitation this account sent, or ends an accepted friendship.
     * Missing pairs are left as they are.
     */
    endFriendship(viewerId, targetId) {
      if (viewerId === targetId) return;
      const [low, high] = orderedIds(viewerId, targetId);
      transaction(db, () => {
        const existing = friendshipStmt.get(low, high);
        if (!existing) return;
        if (existing.status === 'pending' && existing.requester_id !== viewerId) return;
        deleteFriendship.run(low, high);
      });
    },
  };
};
