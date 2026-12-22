import { Router } from 'express';
import { VALID_STATUSES } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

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

export function createEquipmentRouter(db, broadcast) {
  const router = Router();

  router.use(requireAuth);

  router.get('/', (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const type = typeof req.query.type === 'string' ? req.query.type.trim() : '';

    const clauses = [];
    const params = [];

    if (search) {
      clauses.push('(name LIKE ? OR type LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
    }
    if (status && status !== 'All') {
      clauses.push('status = ?');
      params.push(status);
    }
    if (type && type !== 'All') {
      clauses.push('type = ?');
      params.push(type);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const items = db
      .prepare(`SELECT * FROM equipment ${where} ORDER BY updated_at DESC, id DESC`)
      .all(...params);

    return res.json({ items });
  });

  router.get('/logs', (req, res) => {
    const limitParam = Number(req.query.limit);
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 100) : 25;

    const logs = db
      .prepare('SELECT * FROM equipment_logs ORDER BY id DESC LIMIT ?')
      .all(limit);

    return res.json({ logs });
  });

  router.post('/', (req, res) => {
    const input = normalizeEquipmentInput(req.body);
    const validationError = validateEquipmentInput(input);

    if (validationError) {
      return res.status(400).json({ error: validationError });
    }

    const actor = req.user.username;

    const createTx = db.transaction(() => {
      const insertResult = db
        .prepare(
          'INSERT INTO equipment (name, type, status, updated_by) VALUES (?, ?, ?, ?)'
        )
        .run(input.name, input.type, input.status, actor);

      const created = db
        .prepare('SELECT * FROM equipment WHERE id = ?')
        .get(insertResult.lastInsertRowid);

      const logResult = db
        .prepare(
          'INSERT INTO equipment_logs (equipment_id, equipment_name, action, from_status, to_status, actor) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(created.id, created.name, 'created', null, created.status, actor);

      const log = db
        .prepare('SELECT * FROM equipment_logs WHERE id = ?')
        .get(logResult.lastInsertRowid);

      return { created, log };
    });

    const { created, log } = createTx();
    broadcast('equipment:created', { item: created, log });

    return res.status(201).json({ item: created });
  });

  router.put('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid equipment id' });
    }

    const existing = db.prepare('SELECT * FROM equipment WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Equipment item not found' });
    }

    const input = normalizeEquipmentInput(req.body);
    const validationError = validateEquipmentInput(input);
    if (validationError) {
      return res.status(400).json({ error: validationError });
    }

    const actor = req.user.username;

    const updateTx = db.transaction(() => {
      db.prepare(
        `UPDATE equipment
         SET name = ?, type = ?, status = ?, updated_by = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(input.name, input.type, input.status, actor, id);

      const updated = db.prepare('SELECT * FROM equipment WHERE id = ?').get(id);

      const action = existing.status !== updated.status ? 'status_changed' : 'updated';
      const logResult = db
        .prepare(
          'INSERT INTO equipment_logs (equipment_id, equipment_name, action, from_status, to_status, actor) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(id, updated.name, action, existing.status, updated.status, actor);

      const log = db
        .prepare('SELECT * FROM equipment_logs WHERE id = ?')
        .get(logResult.lastInsertRowid);

      return { updated, log };
    });

    const { updated, log } = updateTx();
    broadcast('equipment:updated', { item: updated, log });

    return res.json({ item: updated });
  });

  router.patch('/:id/status', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid equipment id' });
    }

    const status = typeof req.body?.status === 'string' ? req.body.status.trim() : '';
    if (!VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: `Status must be one of: ${VALID_STATUSES.join(', ')}` });
    }

    const existing = db.prepare('SELECT * FROM equipment WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Equipment item not found' });
    }

    const actor = req.user.username;

    const statusTx = db.transaction(() => {
      db.prepare(
        `UPDATE equipment
         SET status = ?, updated_by = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(status, actor, id);

      const updated = db.prepare('SELECT * FROM equipment WHERE id = ?').get(id);

      const logResult = db
        .prepare(
          'INSERT INTO equipment_logs (equipment_id, equipment_name, action, from_status, to_status, actor) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(id, updated.name, 'status_changed', existing.status, status, actor);

      const log = db
        .prepare('SELECT * FROM equipment_logs WHERE id = ?')
        .get(logResult.lastInsertRowid);

      return { updated, log };
    });

    const { updated, log } = statusTx();
    broadcast('equipment:updated', { item: updated, log });

    return res.json({ item: updated });
  });

  router.delete('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid equipment id' });
    }

    const existing = db.prepare('SELECT * FROM equipment WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Equipment item not found' });
    }

    const actor = req.user.username;

    const deleteTx = db.transaction(() => {
      db.prepare('DELETE FROM equipment WHERE id = ?').run(id);
      const logResult = db
        .prepare(
          'INSERT INTO equipment_logs (equipment_id, equipment_name, action, from_status, to_status, actor) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(id, existing.name, 'deleted', existing.status, null, actor);

      return db
        .prepare('SELECT * FROM equipment_logs WHERE id = ?')
        .get(logResult.lastInsertRowid);
    });

    const log = deleteTx();
    broadcast('equipment:deleted', { id, log });

    return res.json({ deletedId: id });
  });

  return router;
}
