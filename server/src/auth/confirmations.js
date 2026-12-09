/**
 * One-time links that prove the person can read the address they registered with.
 * The database stores only the SHA-256 hash of the token.
 */
import { createHash, randomBytes } from 'node:crypto';

const CONFIRM_TTL_MS = 24 * 60 * 60 * 1000;
const hashToken = (token) => createHash('sha256').update(token).digest('hex');

export const createEmailConfirmations = (db) => {
  const insert = db.prepare(
    'INSERT INTO email_confirmations (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
  );
  const removeForUser = db.prepare('DELETE FROM email_confirmations WHERE user_id = ?');
  const find = db.prepare('SELECT user_id, expires_at FROM email_confirmations WHERE token_hash = ?');
  const remove = db.prepare('DELETE FROM email_confirmations WHERE token_hash = ?');

  return {
    /** Replaces any earlier link for this account. @returns {string} the raw token for the email */
    issue(userId, now = new Date()) {
      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(now.getTime() + CONFIRM_TTL_MS);
      removeForUser.run(userId);
      insert.run(hashToken(token), userId, now.toISOString(), expiresAt.toISOString());
      return token;
    },

    /** Returns the account id and deletes the link. Expired and unknown links return null. */
    consume(token, now = new Date()) {
      if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
      const hashed = hashToken(token);
      const row = find.get(hashed);
      if (!row) return null;
      remove.run(hashed);
      if (row.expires_at <= now.toISOString()) return null;
      return row.user_id;
    },
  };
};
