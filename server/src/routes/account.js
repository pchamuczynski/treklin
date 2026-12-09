/**
 * /api/account - the signed-in user changes their name or password, or deletes the account.
 */
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { HttpError } from '../middleware/errors.js';
import { toPublicUser } from '../repositories/users.js';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, hashPassword, verifyPassword } from '../security/passwords.js';
import { cleanName, emailField } from './auth.js';

const password = z
  .string({ error: 'Enter a password' })
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, `Password must be at most ${PASSWORD_MAX_LENGTH} characters`);

const patchBody = z
  .object({
    name: z.string().max(200).optional(),
    password: password.optional(),
    currentPassword: z.string().max(PASSWORD_MAX_LENGTH).optional(),
    discoverable: z.boolean().optional(),
    allowFollow: z.boolean().optional(),
    allowFriendInvites: z.boolean().optional(),
    defaultRouteVisibility: z.enum(['public', 'friends', 'private']).optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.password !== undefined ||
      value.discoverable !== undefined ||
      value.allowFollow !== undefined ||
      value.allowFriendInvites !== undefined ||
      value.defaultRouteVisibility !== undefined,
    { message: 'Nothing to update' },
  );

const deleteBody = z.object({
  currentPassword: z.string().max(PASSWORD_MAX_LENGTH).optional(),
  email: emailField.optional(),
});

const clearSessionCookie = (res, config) => {
  res.clearCookie(config.cookie.name, { httpOnly: true, secure: config.cookie.secure, sameSite: 'lax', path: '/' });
};

export const createAccountRouter = ({ users, sessions, config }) => {
  const router = express.Router();
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.authRateLimit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.')),
  });

  router.patch('/', limiter, async (req, res) => {
    const body = patchBody.parse(req.body);
    let row = req.user;

    if (body.name !== undefined) {
      const name = cleanName(body.name);
      if (!name) throw new HttpError(400, 'Enter a name');
      row = users.rename(row.id, name);
    }

    if (body.password !== undefined) {
      if (req.user.password_hash) {
        if (!body.currentPassword) throw new HttpError(400, 'Enter your current password');
        const valid = await verifyPassword(req.user.password_hash, body.currentPassword);
        if (!valid) throw new HttpError(401, 'Current password is wrong');
      }
      row = users.setPassword(req.user.id, await hashPassword(body.password));
    }

    if (
      body.discoverable !== undefined ||
      body.allowFollow !== undefined ||
      body.allowFriendInvites !== undefined ||
      body.defaultRouteVisibility !== undefined
    ) {
      row = users.updatePrivacy(req.user.id, {
        discoverable: body.discoverable,
        allowFollow: body.allowFollow,
        allowFriendInvites: body.allowFriendInvites,
        defaultRouteVisibility: body.defaultRouteVisibility,
      });
    }

    res.json({ user: toPublicUser(row) });
  });

  router.delete('/', limiter, async (req, res) => {
    const body = deleteBody.parse(req.body ?? {});
    if (req.user.password_hash) {
      const valid = await verifyPassword(req.user.password_hash, body.currentPassword ?? '');
      if (!valid) throw new HttpError(401, 'Current password is wrong');
    } else if (!body.email) {
      throw new HttpError(400, 'Enter the email address for this account');
    } else if (body.email !== req.user.email) {
      throw new HttpError(400, 'That email does not match this account');
    }

    users.deleteAccount(req.user.id);
    sessions.revoke(req.sessionToken);
    clearSessionCookie(res, config);
    res.status(204).end();
  });

  return router;
};
