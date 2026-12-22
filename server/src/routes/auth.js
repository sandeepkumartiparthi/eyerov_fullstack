import { Router } from 'express';
import { createAuthMiddleware } from '../middleware/auth.js';

export function createAuthRouter(store) {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.post('/login', async (req, res, next) => {
    try {
      const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!username || !password) {
        return res.status(400).json({ error: 'Credentials are required' });
      }

      const session = await store.login(username, password);
      return res.json(session);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      return next(err);
    }
  });

  router.post('/register', async (req, res, next) => {
    try {
      const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!username || !password) {
        return res.status(400).json({ error: 'Credentials are required' });
      }

      const session = await store.register(username, password);
      return res.status(201).json(session);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      return next(err);
    }
  });

  router.get('/me', requireAuth, (req, res) => {
    return res.json({
      user: {
        id: req.user.sub,
        username: req.user.username,
        role: req.user.role
      }
    });
  });

  return router;
}
