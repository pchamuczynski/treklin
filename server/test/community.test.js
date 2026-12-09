import { describe, expect, it } from 'vitest';
import { createTestServer, signUp } from './helpers.js';

const register = (server, c, email, name) => signUp(server, c, { email, name });

describe('community search and follow', () => {
  it('requires a signed-in user', async () => {
    const server = createTestServer();
    const { client } = server;
    expect((await client().get('/api/community/users?q=Ann')).status).toBe(401);
  });

  it('finds people by name and never returns an email', async () => {
    const server = createTestServer();
    const { client } = server;
    const ann = client();
    const bob = client();
    await register(server, ann, 'ann@example.com', 'Anna Berg');
    await register(server, bob, 'bob@example.com', 'Bob Berg');

    const found = await bob.get('/api/community/users?q=berg');
    expect(found.status).toBe(200);
    expect(found.body.users).toEqual([
      { id: expect.any(String), name: 'Anna Berg', avatarUrl: null, following: false, canFollow: true, canView: false, friendship: 'none' },
    ]);
    expect(JSON.stringify(found.body)).not.toMatch(/example.com|email/i);

    expect((await ann.get('/api/community/users?q=anna')).body.users).toEqual([]);
    expect((await bob.get('/api/community/users?q=   ')).body.users).toEqual([]);
  });

  it('follows, unfollows, and keeps a follow when new follows are turned off', async () => {
    const server = createTestServer();
    const { client } = server;
    const ann = client();
    const bob = client();
    const anna = (await register(server, ann, 'ann@example.com', 'Anna Berg')).body.user;
    await register(server, bob, 'bob@example.com', 'Bob Berg');

    expect((await bob.post(`/api/community/users/${anna.id}/follow`)).status).toBe(204);
    expect((await bob.get('/api/community/users?q=anna')).body.users[0].following).toBe(true);

    await ann.patch('/api/account', { allowFollow: false });
    const cara = client();
    await register(server, cara, 'cara@example.com', 'Cara');
    expect((await cara.post(`/api/community/users/${anna.id}/follow`)).status).toBe(403);
    expect((await bob.get('/api/community/users?q=anna')).body.users[0].following).toBe(true);

    expect((await bob.del(`/api/community/users/${anna.id}/follow`)).status).toBe(204);
    expect((await bob.get('/api/community/users?q=anna')).body.users[0].following).toBe(false);
  });

  it('hides an account from search and refuses a new follow', async () => {
    const server = createTestServer();
    const { client } = server;
    const ann = client();
    const bob = client();
    const anna = (await register(server, ann, 'ann@example.com', 'Anna Berg')).body.user;
    await register(server, bob, 'bob@example.com', 'Bob Berg');

    const hidden = await ann.patch('/api/account', { discoverable: false });
    expect(hidden.body.user).toMatchObject({ discoverable: false, allowFollow: true });
    expect((await ann.get('/api/auth/me')).body.user.discoverable).toBe(false);
    expect((await bob.get('/api/community/users?q=anna')).body.users).toEqual([]);
    expect((await bob.post(`/api/community/users/${anna.id}/follow`)).status).toBe(404);

    await ann.patch('/api/account', { discoverable: true });
    expect((await bob.post(`/api/community/users/${anna.id}/follow`)).status).toBe(204);
    await ann.patch('/api/account', { discoverable: false });
    expect((await bob.del(`/api/community/users/${anna.id}/follow`)).status).toBe(204);
  });

  it('keeps a hidden follower visible and records one event for a new follow', async () => {
    const server = createTestServer();
    const { client } = server;
    const ann = client();
    const bob = client();
    const anna = (await register(server, ann, 'ann@example.com', 'Anna Berg')).body.user;
    const bobUser = (await register(server, bob, 'bob@example.com', 'Bob Berg')).body.user;

    expect((await bob.post(`/api/community/users/${anna.id}/follow`)).status).toBe(204);
    expect((await bob.post(`/api/community/users/${anna.id}/follow`)).status).toBe(204);

    await bob.patch('/api/account', { discoverable: false });
    expect((await ann.get('/api/community/users?q=bob')).body.users).toEqual([]);

    const followers = await ann.get('/api/community/followers');
    expect(followers.body.users).toEqual([
      { id: bobUser.id, name: 'Bob Berg', avatarUrl: null, following: false, canFollow: false, canView: true, friendship: 'none' },
    ]);
    expect(JSON.stringify(followers.body)).not.toMatch(/example.com/);

    const events = await ann.get('/api/community/events');
    expect(events.body.events).toEqual([
      {
        id: expect.any(String),
        type: 'followed',
        createdAt: expect.any(String),
        actor: { id: bobUser.id, name: 'Bob Berg', avatarUrl: null },
      },
    ]);

    expect((await ann.del(`/api/community/events/${events.body.events[0].id}`)).status).toBe(204);
    expect((await ann.get('/api/community/events')).body.events).toEqual([]);

    const cara = client();
    await register(server, cara, 'cara@example.com', 'Cara');
    await cara.post(`/api/community/users/${anna.id}/follow`);
    const dan = client();
    await register(server, dan, 'dan@example.com', 'Dan');
    await dan.post(`/api/community/users/${anna.id}/follow`);
    expect((await ann.get('/api/community/events')).body.events).toHaveLength(2);
    expect((await ann.del('/api/community/events')).status).toBe(204);
    expect((await ann.get('/api/community/events')).body.events).toEqual([]);
  });

  it('shows routes to someone you follow and to someone who follows you', async () => {
    const server = createTestServer();
    const { client } = server;
    const ann = client();
    const bob = client();
    const cara = client();
    const anna = (await register(server, ann, 'ann@example.com', 'Anna Berg')).body.user;
    const bobUser = (await register(server, bob, 'bob@example.com', 'Bob Berg')).body.user;
    await register(server, cara, 'cara@example.com', 'Cara');

    const workout = {
      id: 'w1',
      date: '2025-06-01',
      activity: 'Running',
      distance: 1000,
      duration: 600,
      source: 'strava',
      externalId: 'activity-secret',
      startedAt: '2025-06-01T08:00:00.000Z',
      createdAt: '2025-06-01T09:00:00.000Z',
    };
    await ann.put('/api/routes', {
      version: 0,
      routes: [
        {
          id: 'r1',
          name: 'Warsaw loop',
          from: 'Warsaw',
          to: 'Krakow',
          activities: ['Running'],
          coordinates: [
            [52.23, 21.01],
            [50.06, 19.94],
          ],
          distance: 295000,
          duration: 10000,
          provider: 'osrm',
          autoImport: { enabled: true, activities: ['Running'], sources: ['strava'], since: '2025-06-01T00:00:00.000Z', excluded: ['strava:activity-secret'] },
          workouts: [workout],
          createdAt: '2025-01-01T00:00:00.000Z',
        },
        {
          id: 'r2',
          name: 'Private loop',
          from: 'Warsaw',
          to: 'Krakow',
          activities: ['Running'],
          coordinates: [
            [52.23, 21.01],
            [50.06, 19.94],
          ],
          distance: 295000,
          duration: 10000,
          provider: 'osrm',
          visibility: 'private',
          workouts: [],
          createdAt: '2025-01-02T00:00:00.000Z',
        },
      ],
    });

    expect((await server.client().get(`/api/community/users/${anna.id}/routes`)).status).toBe(401);
    expect((await cara.get(`/api/community/users/${anna.id}/routes`)).status).toBe(403);
    expect((await ann.get(`/api/community/users/${anna.id}/routes`)).status).toBe(404);

    await bob.post(`/api/community/users/${anna.id}/follow`);
    const seenByFollower = await bob.get(`/api/community/users/${anna.id}/routes`);
    expect(seenByFollower.status).toBe(200);
    expect(seenByFollower.body.user).toEqual({ id: anna.id, name: 'Anna Berg', avatarUrl: null });
    expect(seenByFollower.body.routes.map((route) => route.id)).toEqual(['r1']);
    expect(seenByFollower.body.routes[0]).toMatchObject({
      id: 'r1',
      name: 'Warsaw loop',
      autoImport: { enabled: false, sources: [], excluded: [] },
    });
    expect(seenByFollower.body.routes[0].workouts).toEqual([
      {
        id: 'w1',
        date: '2025-06-01',
        activity: 'Running',
        distance: 1000,
        duration: 600,
        source: 'strava',
        startedAt: '2025-06-01T08:00:00.000Z',
        createdAt: '2025-06-01T09:00:00.000Z',
      },
    ]);
    expect(JSON.stringify(seenByFollower.body)).not.toMatch(/activity-secret|example.com/);
    expect((await bob.get('/api/community/following')).body.users.map((person) => person.id)).toEqual([anna.id]);
    expect((await bob.get('/api/community/users?q=anna')).body.users[0].canView).toBe(true);

    await ann.patch('/api/account', { discoverable: false });
    expect((await bob.get(`/api/community/users/${anna.id}/routes`)).status).toBe(200);
    const seenByFollowed = await ann.get(`/api/community/users/${bobUser.id}/routes`);
    expect(seenByFollowed.status).toBe(200);
    expect(seenByFollowed.body.user.name).toBe('Bob Berg');
    expect(seenByFollowed.body.routes).toEqual([]);

    await bob.del(`/api/community/users/${anna.id}/follow`);
    expect((await bob.get(`/api/community/users/${anna.id}/routes`)).status).toBe(403);
    expect((await ann.get(`/api/community/users/${bobUser.id}/routes`)).status).toBe(403);
  });
});

describe('friend invitations', () => {
  const publicRoute = {
    id: 'r1',
    name: 'Warsaw loop',
    from: 'Warsaw',
    to: 'Krakow',
    activities: ['Running'],
    coordinates: [
      [52.23, 21.01],
      [50.06, 19.94],
    ],
    distance: 295000,
    duration: 10000,
    provider: 'osrm',
    visibility: 'public',
    workouts: [],
    createdAt: '2025-01-01T00:00:00.000Z',
  };

  it('invites, accepts, and lets either person end the friendship', async () => {
    const server = createTestServer();
    const { client } = server;
    const ann = client();
    const bob = client();
    const anna = (await register(server, ann, 'ann@example.com', 'Anna Berg')).body.user;
    const bobUser = (await register(server, bob, 'bob@example.com', 'Bob Berg')).body.user;

    expect((await bob.post(`/api/community/users/${anna.id}/friend`)).status).toBe(204);
    expect((await bob.post(`/api/community/users/${anna.id}/friend`)).status).toBe(204);
    expect((await bob.post(`/api/community/users/${bobUser.id}/friend`)).status).toBe(400);

    const received = await ann.get('/api/community/friends');
    expect(received.body.received).toEqual([
      { id: bobUser.id, name: 'Bob Berg', avatarUrl: null, createdAt: expect.any(String) },
    ]);
    expect(received.body.sent).toEqual([]);
    expect(received.body.friends).toEqual([]);
    expect((await bob.get('/api/community/friends')).body.sent.map((person) => person.id)).toEqual([anna.id]);
    expect((await bob.get('/api/community/users?q=anna')).body.users[0].friendship).toBe('sent');
    expect((await ann.get('/api/community/users?q=bob')).body.users[0].friendship).toBe('received');

    expect((await bob.post(`/api/community/users/${anna.id}/friend/accept`)).status).toBe(404);
    expect((await ann.post(`/api/community/users/${bobUser.id}/friend/accept`)).status).toBe(204);
    expect((await ann.post(`/api/community/users/${bobUser.id}/friend/accept`)).status).toBe(204);

    expect((await ann.get('/api/community/friends')).body.friends).toEqual([
      { id: bobUser.id, name: 'Bob Berg', avatarUrl: null },
    ]);
    expect((await bob.get('/api/community/friends')).body.friends).toEqual([
      { id: anna.id, name: 'Anna Berg', avatarUrl: null },
    ]);
    expect((await ann.get('/api/community/friends')).body.received).toEqual([]);
    expect((await bob.get('/api/community/users?q=anna')).body.users[0]).toMatchObject({ friendship: 'friends', canView: true });

    const events = await bob.get('/api/community/events');
    expect(events.body.events).toEqual([
      {
        id: expect.any(String),
        type: 'friend_accepted',
        createdAt: expect.any(String),
        actor: { id: anna.id, name: 'Anna Berg', avatarUrl: null },
      },
    ]);
    expect((await ann.get('/api/community/events')).body.events).toEqual([]);
    expect((await ann.get('/api/community/following')).body.users.map((person) => person.id)).toEqual([bobUser.id]);
    expect((await bob.get('/api/community/following')).body.users.map((person) => person.id)).toEqual([anna.id]);
    expect((await bob.post(`/api/community/users/${anna.id}/friend`)).status).toBe(409);

    await ann.put('/api/routes', {
      version: 0,
      routes: [
        publicRoute,
        { ...publicRoute, id: 'r2', name: 'Private loop', visibility: 'private' },
        { ...publicRoute, id: 'r3', name: 'Friends loop', visibility: 'friends' },
      ],
    });
    expect((await bob.get(`/api/community/users/${anna.id}/routes`)).status).toBe(200);
    expect((await bob.get(`/api/community/users/${anna.id}/routes`)).body.routes.map((route) => route.id)).toEqual(['r1', 'r3']);

    expect((await bob.del(`/api/community/users/${anna.id}/friend`)).status).toBe(204);
    expect((await ann.get('/api/community/friends')).body.friends).toEqual([]);
    expect((await bob.get(`/api/community/users/${anna.id}/routes`)).body.routes.map((route) => route.id)).toEqual(['r1']);
    expect((await bob.post(`/api/community/users/${anna.id}/friend`)).status).toBe(204);
  });

  it('keeps a follow that already exists when the invitation is accepted', async () => {
    const server = createTestServer();
    const { client } = server;
    const ann = client();
    const bob = client();
    const anna = (await register(server, ann, 'ann@example.com', 'Anna Berg')).body.user;
    const bobUser = (await register(server, bob, 'bob@example.com', 'Bob Berg')).body.user;

    expect((await bob.post(`/api/community/users/${anna.id}/follow`)).status).toBe(204);
    await bob.post(`/api/community/users/${anna.id}/friend`);
    expect((await ann.post(`/api/community/users/${bobUser.id}/friend/accept`)).status).toBe(204);

    expect((await ann.get('/api/community/following')).body.users.map((person) => person.id)).toEqual([bobUser.id]);
    expect((await bob.get('/api/community/following')).body.users.map((person) => person.id)).toEqual([anna.id]);
    expect((await ann.get('/api/community/events')).body.events.map((event) => event.type)).toEqual(['followed']);
    expect((await bob.get('/api/community/events')).body.events.map((event) => event.type)).toEqual(['friend_accepted']);
  });

  it('declines an invitation and cancels one that was sent', async () => {
    const server = createTestServer();
    const { client } = server;
    const ann = client();
    const bob = client();
    const anna = (await register(server, ann, 'ann@example.com', 'Anna Berg')).body.user;
    const bobUser = (await register(server, bob, 'bob@example.com', 'Bob Berg')).body.user;

    await bob.post(`/api/community/users/${anna.id}/friend`);
    expect((await ann.post(`/api/community/users/${bobUser.id}/friend/reject`)).status).toBe(204);
    expect((await ann.get('/api/community/friends')).body.received).toEqual([]);
    expect((await ann.post(`/api/community/users/${bobUser.id}/friend/reject`)).status).toBe(404);
    expect((await bob.get('/api/community/events')).body.events).toEqual([]);

    expect((await bob.post(`/api/community/users/${anna.id}/friend`)).status).toBe(204);
    expect((await bob.del(`/api/community/users/${anna.id}/friend`)).status).toBe(204);
    expect((await ann.get('/api/community/friends')).body.received).toEqual([]);
    expect((await bob.post(`/api/community/users/${anna.id}/friend`)).status).toBe(204);
  });

  it('refuses a new invitation when the switch is off and still accepts one already sent', async () => {
    const server = createTestServer();
    const { client } = server;
    const ann = client();
    const bob = client();
    const cara = client();
    const anna = (await register(server, ann, 'ann@example.com', 'Anna Berg')).body.user;
    const bobUser = (await register(server, bob, 'bob@example.com', 'Bob Berg')).body.user;
    await register(server, cara, 'cara@example.com', 'Cara');

    await bob.post(`/api/community/users/${anna.id}/friend`);
    await ann.patch('/api/account', { discoverable: false, allowFriendInvites: false });

    expect((await cara.post(`/api/community/users/${anna.id}/friend`)).status).toBe(403);
    expect((await ann.post(`/api/community/users/${bobUser.id}/friend/accept`)).status).toBe(204);
    expect((await ann.get('/api/community/friends')).body.friends.map((person) => person.id)).toEqual([bobUser.id]);
    expect((await bob.get('/api/community/events')).body.events[0].type).toBe('friend_accepted');
  });
});
