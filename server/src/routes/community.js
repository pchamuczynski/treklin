/**
 * /api/community - search people by name, follow them, and invite them to be friends.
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

  const act = (fn) => {
    try {
      fn();
    } catch (error) {
      if (error.status) throw new HttpError(error.status, error.message);
      throw error;
    }
  };

  router.get('/friends', (req, res) => {
    res.json(community.friendships(req.user.id));
  });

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
    act(() => community.follow(req.user.id, id));
    res.status(204).end();
  });

  router.delete('/users/:id/follow', (req, res) => {
    const { id } = idParams.parse(req.params);
    community.unfollow(req.user.id, id);
    res.status(204).end();
  });

  router.post('/users/:id/friend', (req, res) => {
    const { id } = idParams.parse(req.params);
    act(() => community.invite(req.user.id, id));
    res.status(204).end();
  });

  router.post('/users/:id/friend/accept', (req, res) => {
    const { id } = idParams.parse(req.params);
    act(() => community.accept(req.user.id, id));
    res.status(204).end();
  });

  router.post('/users/:id/friend/reject', (req, res) => {
    const { id } = idParams.parse(req.params);
    act(() => community.reject(req.user.id, id));
    res.status(204).end();
  });

  router.delete('/users/:id/friend', (req, res) => {
    const { id } = idParams.parse(req.params);
    act(() => community.endFriendship(req.user.id, id));
    res.status(204).end();
  });

  return router;
};
