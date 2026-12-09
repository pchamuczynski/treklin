import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { openDatabase } from '../src/db.js';

export const ORIGIN = 'http://localhost:5173';

/** Fake Google verifier: the "credential" is a JSON-encoded identity; "invalid" fails verification. */
const fakeGoogleVerifier = async (credential) => {
  if (credential === 'invalid') throw new Error('bad token');
  return { emailVerified: true, name: null, picture: null, ...JSON.parse(credential) };
};

export const createTestServer = ({ googleEnabled = true, env = {}, garmin, strava } = {}) => {
  const config = loadConfig({ NODE_ENV: 'test', DATABASE_PATH: ':memory:', APP_ORIGIN: ORIGIN, ...env });
  const db = openDatabase(':memory:');
  const messages = [];
  const mail = {
    messages,
    latest(email) {
      const target = String(email).toLowerCase();
      return [...messages].reverse().find((item) => item.to === target) ?? null;
    },
  };
  const { app, sessions } = createApp({
    config,
    db,
    verifyGoogleCredential: googleEnabled ? fakeGoogleVerifier : null,
    mailer: { sendConfirmation: async (message) => messages.push(message) },
    ...(garmin ? { garmin } : {}),
    ...(strava ? { strava } : {}),
  });

  /** A cookie-keeping client that sends the headers the real frontend sends. */
  const client = () => {
    const agent = request.agent(app);
    const withHeaders = (req) => req.set('X-Requested-With', 'map-runner').set('Origin', ORIGIN);
    return {
      get: (path) => agent.get(path),
      post: (path, body) => withHeaders(agent.post(path)).send(body),
      put: (path, body) => withHeaders(agent.put(path)).send(body),
      patch: (path, body) => withHeaders(agent.patch(path)).send(body),
      del: (path, body) => (body === undefined ? withHeaders(agent.delete(path)) : withHeaders(agent.delete(path)).send(body)),
      raw: agent,
    };
  };

  return { app, db, sessions, config, client, mail };
};

/** Registers with email and password, then opens the confirmation link on the same client. */
export const signUp = async (server, client, { email = 'runner@example.com', password = 'correct horse battery', name = 'Runner' } = {}) => {
  const created = await client.post('/api/auth/register', { email, password, ...(name === undefined ? {} : { name }) });
  if (created.status !== 201) return created;
  const message = server.mail.latest(email);
  if (!message) throw new Error(`No confirmation email for ${email}`);
  return client.post('/api/auth/confirm-email', { token: message.token });
};

export const googleCredential = (identity) => JSON.stringify(identity);
