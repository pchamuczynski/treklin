import { describe, expect, it } from 'vitest';
import { createTestServer, googleCredential, signUp } from './helpers.js';

const register = (server, c, body = {}) => signUp(server, c, { email: 'Runner@Example.com', name: 'Runner', ...body });

describe('account settings', () => {
  it('requires a signed-in user', async () => {
    const { client } = createTestServer();
    expect((await client().patch('/api/account', { name: 'A' })).status).toBe(401);
    expect((await client().del('/api/account', { currentPassword: 'correct horse battery' })).status).toBe(401);
  });

  it('renames the account and keeps the new name', async () => {
    const server = createTestServer();
    const c = server.client();
    await register(server, c);

    const renamed = await c.patch('/api/account', { name: '  Patryk   Runner  ' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.user.name).toBe('Patryk Runner');
    expect(JSON.stringify(renamed.body)).not.toMatch(/argon2|password_hash/);
    expect((await c.get('/api/auth/me')).body.user.name).toBe('Patryk Runner');

    expect((await c.patch('/api/account', { name: '   ' })).status).toBe(400);
    expect((await c.get('/api/auth/me')).body.user.name).toBe('Patryk Runner');
  });

  it('changes the password only when the current one is right', async () => {
    const server = createTestServer();
    const c = server.client();
    await register(server, c);

    const wrong = await c.patch('/api/account', { password: 'a-new-password', currentPassword: 'nope-nope' });
    expect(wrong.status).toBe(401);
    expect((await server.client().post('/api/auth/login', { email: 'runner@example.com', password: 'correct horse battery' })).status).toBe(200);

    const changed = await c.patch('/api/account', { password: 'a-new-password', currentPassword: 'correct horse battery' });
    expect(changed.status).toBe(200);
    expect(changed.body.user.hasPassword).toBe(true);
    expect((await c.get('/api/auth/me')).status).toBe(200);
    expect((await server.client().post('/api/auth/login', { email: 'runner@example.com', password: 'correct horse battery' })).status).toBe(401);
    expect((await server.client().post('/api/auth/login', { email: 'runner@example.com', password: 'a-new-password' })).status).toBe(200);
  });

  it('lets a Google-only account set a password', async () => {
    const { client } = createTestServer();
    const c = client();
    await c.post('/api/auth/google', { credential: googleCredential({ sub: 'google-1', email: 'runner@example.com', name: 'Runner' }) });

    const set = await c.patch('/api/account', { password: 'a-new-password' });
    expect(set.status).toBe(200);
    expect(set.body.user).toMatchObject({ hasPassword: true, googleLinked: true });
    expect((await client().post('/api/auth/login', { email: 'runner@example.com', password: 'a-new-password' })).status).toBe(200);
  });

  it('deletes a password account only when the current password matches', async () => {
    const server = createTestServer();
    const { db } = server;
    const c = server.client();
    const created = await register(server, c);
    const now = new Date().toISOString();
    db.prepare('INSERT INTO route_sets (user_id, data, version, updated_at) VALUES (?, ?, ?, ?)').run(created.body.user.id, '[]', 1, now);
    db.prepare(
      'INSERT INTO integrations (user_id, provider, token, token_secret, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(created.body.user.id, 'strava', 'token', 'secret', now, now);

    expect((await c.del('/api/account', { currentPassword: 'nope-nope' })).status).toBe(401);
    expect((await c.get('/api/auth/me')).status).toBe(200);

    expect((await c.del('/api/account', { currentPassword: 'correct horse battery' })).status).toBe(204);
    expect((await c.get('/api/auth/me')).status).toBe(401);
    expect(db.prepare('SELECT COUNT(*) AS total FROM users').get().total).toBe(0);
    expect(db.prepare('SELECT COUNT(*) AS total FROM route_sets').get().total).toBe(0);
    expect(db.prepare('SELECT COUNT(*) AS total FROM integrations').get().total).toBe(0);
    expect(db.prepare('SELECT COUNT(*) AS total FROM sessions').get().total).toBe(0);
    expect((await server.client().post('/api/auth/login', { email: 'runner@example.com', password: 'correct horse battery' })).status).toBe(401);
  });

  it('deletes a Google-only account when the email matches', async () => {
    const { client, db } = createTestServer();
    const c = client();
    await c.post('/api/auth/google', { credential: googleCredential({ sub: 'google-1', email: 'runner@example.com', name: 'Runner' }) });

    expect((await c.del('/api/account', {})).status).toBe(400);
    expect((await c.del('/api/account', { email: 'other@example.com' })).status).toBe(400);
    expect(db.prepare('SELECT COUNT(*) AS total FROM users').get().total).toBe(1);

    expect((await c.del('/api/account', { email: 'Runner@Example.com' })).status).toBe(204);
    expect(db.prepare('SELECT COUNT(*) AS total FROM users').get().total).toBe(0);
  });

  it('stores the visibility used for new routes', async () => {
    const server = createTestServer();
    const c = server.client();
    const created = await register(server, c);
    expect(created.body.user.defaultRouteVisibility).toBe('public');
    expect(created.body.user.allowFriendInvites).toBe(true);

    const closed = await c.patch('/api/account', { allowFriendInvites: false });
    expect(closed.status).toBe(200);
    expect(closed.body.user.allowFriendInvites).toBe(false);
    expect(closed.body.user.discoverable).toBe(true);
    expect((await c.get('/api/auth/me')).body.user.allowFriendInvites).toBe(false);
    await c.patch('/api/account', { allowFriendInvites: true });

    const saved = await c.patch('/api/account', { defaultRouteVisibility: 'private' });
    expect(saved.status).toBe(200);
    expect(saved.body.user.defaultRouteVisibility).toBe('private');
    expect((await c.get('/api/auth/me')).body.user.defaultRouteVisibility).toBe('private');

    const friends = await c.patch('/api/account', { defaultRouteVisibility: 'friends' });
    expect(friends.status).toBe(200);
    expect(friends.body.user.defaultRouteVisibility).toBe('friends');
    expect((await c.get('/api/auth/me')).body.user.defaultRouteVisibility).toBe('friends');
  });
});
