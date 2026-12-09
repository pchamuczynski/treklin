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
      { id: expect.any(String), name: 'Anna Berg', avatarUrl: null, following: false, canFollow: true },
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
      { id: bobUser.id, name: 'Bob Berg', avatarUrl: null, following: false, canFollow: false },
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
});
