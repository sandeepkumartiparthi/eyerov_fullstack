import { Router } from 'express';
import { VALID_STATUSES } from '../db.js';
import { createAuthMiddleware } from '../middleware/auth.js';

function normalizeEquipmentInput(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const type = typeof body?.type === 'string' ? body.type.trim() : '';
  const status = typeof body?.status === 'string' ? body.status.trim() : '';
  return { name, type, status };
}

function validateEquipmentInput({ name, type, status }) {
  if (!name || name.length > 80) {
    return 'Equipment name is required and must be 80 characters or fewer';
  }
  if (!type || type.length > 40) {
    return 'Equipment type is required and must be 40 characters or fewer';
  }
  if (!VALID_STATUSES.includes(status)) {
    return `Status must be one of: ${VALID_STATUSES.join(', ')}`;
  }
  return null;
}

export function createEquipmentRouter(store, broadcast) {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      const type = typeof req.query.type === 'string' ? req.query.type.trim() : '';

      const items = await store.listEquipment({ search, status, type }, req.token);
      return res.json({ items });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/logs', async (req, res, next) => {
    try {
      const limitParam = Number(req.query.limit);
      const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 100) : 25;
      const logs = await store.listLogs(limit, req.token);
      return res.json({ logs });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const input = normalizeEquipmentInput(req.body);
      const validationError = validateEquipmentInput(input);
      if (validationError) {
        return res.status(400).json({ error: validationError });
      }

      const actor = req.user.username;
      const { item, log } = await store.createEquipment(
        input,
        actor,
        String(req.user.sub),
        req.token
      );
      broadcast('equipment:created', { item, log });

      return res.status(201).json({ item });
    } catch (err) {
      return next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid equipment id' });
      }

      const input = normalizeEquipmentInput(req.body);
      const validationError = validateEquipmentInput(input);
      if (validationError) {
        return res.status(400).json({ error: validationError });
      }

      const actor = req.user.username;
      const result = await store.updateEquipment(id, input, actor, req.token);
      if (!result) {
        return res.status(404).json({ error: 'Equipment item not found' });
      }

      broadcast('equipment:updated', result);
      return res.json({ item: result.item });
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/:id/status', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid equipment id' });
      }

      const status = typeof req.body?.status === 'string' ? req.body.status.trim() : '';
      if (!VALID_STATUSES.includes(status)) {
        return res.status(400).json({ error: `Status must be one of: ${VALID_STATUSES.join(', ')}` });
      }

      const actor = req.user.username;
      const result = await store.updateEquipmentStatus(id, status, actor, req.token);
      if (!result) {
        return res.status(404).json({ error: 'Equipment item not found' });
      }

      broadcast('equipment:updated', result);
      return res.json({ item: result.item });
    } catch (err) {
      return next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid equipment id' });
      }

      const actor = req.user.username;
      const result = await store.deleteEquipment(id, actor, req.token);
      if (!result) {
        return res.status(404).json({ error: 'Equipment item not found' });
      }

      broadcast('equipment:deleted', { id, log: result.log });
      return res.json({ deletedId: id });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
