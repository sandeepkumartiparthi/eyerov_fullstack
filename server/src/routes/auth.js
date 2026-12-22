import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { requireAuth, signToken } from '../middleware/auth.js';

export function createAuthRouter(db) {
  const router = Router();

  router.post('/login', (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    const user = db
      .prepare('SELECT id, username, password_hash, role FROM users WHERE username = ?')
      .get(username);

    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    const token = signToken(user);
    return res.json({
      token,
      user: { id: user.id, username: user.username, role: user.role }
    });
  });

  router.post('/register', (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (username.length < 3 || username.length > 32) {
      return res.status(400).json({ error: 'Username must be 3 to 32 characters' });
    }

    if (!/^[a-zA-Z0-9_.-]+$/.test(username)) {
      return res.status(400).json({ error: 'Username may only contain letters, numbers, ., _, and -' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (existing) {
      return res.status(409).json({ error: 'Username is already taken' });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const result = db
      .prepare('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)')
      .run(username, passwordHash, 'operator');

    const user = { id: Number(result.lastInsertRowid), username, role: 'operator' };
    const token = signToken(user);

    return res.status(201).json({ token, user });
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
