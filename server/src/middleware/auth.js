export function createAuthMiddleware(store) {
  return async function requireAuth(req, res, next) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';

    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    try {
      req.user = await store.verifyToken(token);
      req.token = token;
      return next();
    } catch {
      return res.status(401).json({ error: 'Session expired or invalid' });
    }
  };
}
