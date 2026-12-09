/**
 * /api/community - search people by name, follow them, and unfollow them.
 */
import express from 'express';
import { z } from 'zod';
import { HttpError } from '../middleware/errors.js';

const querySchema = z.object({
  q: z.string().max(60).optional(),
});

const idParams = z.object({ id: z.uuid('That person could not be found.') });

export const createCommunityRouter = ({ community }) => {
  const router = express.Router();

  router.get('/followers', (req, res) => {
    res.json({ users: community.followers(req.user.id) });
  });

  router.get('/following', (req, res) => {
    res.json({ users: community.following(req.user.id) });
  });

  router.get('/events', (req, res) => {
    res.json({ events: community.events(req.user.id) });
  });

  router.delete('/events/:id', (req, res) => {
    const { id } = idParams.parse(req.params);
    community.dismissEvent(req.user.id, id);
    res.status(204).end();
  });

  router.delete('/events', (req, res) => {
    community.dismissEvents(req.user.id);
    res.status(204).end();
  });

  router.get('/users', (req, res) => {
    const { q = '' } = querySchema.parse(req.query);
    const query = q.trim();
    res.json({ users: query ? community.search(req.user.id, query) : [] });
  });

  router.get('/users/:id/routes', (req, res) => {
    const { id } = idParams.parse(req.params);
    try {
      res.json(community.sharedRoutes(req.user.id, id));
    } catch (error) {
      if (error.status) throw new HttpError(error.status, error.message);
      throw error;
    }
  });

  router.post('/users/:id/follow', (req, res) => {
    const { id } = idParams.parse(req.params);
    try {
      community.follow(req.user.id, id);
    } catch (error) {
      if (error.status) throw new HttpError(error.status, error.message);
      throw error;
    }
    res.status(204).end();
  });

  router.delete('/users/:id/follow', (req, res) => {
    const { id } = idParams.parse(req.params);
    community.unfollow(req.user.id, id);
    res.status(204).end();
  });

  return router;
};
