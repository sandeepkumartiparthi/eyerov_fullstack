import { createClient } from '@supabase/supabase-js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { openDatabase } from './db.js';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const PREDEFINED_EQUIPMENT = [
  { name: 'EyeROV TUNA-01', type: 'ROV', status: 'Deployed' },
  { name: 'EyeROV TUNA-02', type: 'ROV', status: 'Available' },
  { name: 'EyeROV TUNA-Mini', type: 'ROV', status: 'Available' },
  { name: 'Waterlinked DVL A50', type: 'Sensor', status: 'Deployed' },
  { name: 'Valeport MiniIPS2 Depth Sensor', type: 'Sensor', status: 'Available' },
  { name: 'Blueprint Oculus M750d', type: 'Sonar', status: 'Available' },
  { name: 'Tritech Micron Scanning Sonar', type: 'Sonar', status: 'Maintenance' },
  { name: 'Subsea Low-Light Cam 4K', type: 'Camera', status: 'Deployed' },
  { name: 'Lumen Subsea LED Array 10K', type: 'Lighting', status: 'Available' },
  { name: 'Kevlar Tether Reel 300m', type: 'Tether', status: 'Maintenance' },
  { name: 'Fiber Optic Umbilical 500m', type: 'Tether', status: 'Available' },
  { name: 'Topside Power Unit 48V', type: 'Power', status: 'Available' },
  { name: 'Subsea Li-Ion Battery Pod', type: 'Power', status: 'Deployed' },
  { name: '5-Function Grabber Arm', type: 'Tooling', status: 'Offline' },
  { name: 'Waterlinked UBL Positioning', type: 'Navigation', status: 'Deployed' },
  { name: 'Topside Pilot Console MK3', type: 'Control', status: 'Available' },
  { name: 'Subsea Ethernet Telemetry Mux', type: 'Telemetry', status: 'Available' }
];

function createSupabaseStore() {
  const authClient = createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });

  const adminClient = config.supabaseServiceRoleKey
    ? createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false }
      })
    : null;

  function dbFor(token) {
    if (adminClient) return adminClient;
    return createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } }
    });
  }

  function mapUser(user) {
    return {
      id: user.id,
      username: user.email || user.id,
      role: user.user_metadata?.role || 'operator'
    };
  }

  return {
    authMode: 'supabase',

    async verifyToken(token) {
      const { data, error } = await authClient.auth.getUser(token);
      if (error || !data?.user) {
        throw new HttpError(401, 'Session expired or invalid');
      }
      const mapped = mapUser(data.user);
      return { sub: mapped.id, username: mapped.username, role: mapped.role };
    },

    async login(identifier, password) {
      const { data, error } = await authClient.auth.signInWithPassword({
        email: identifier,
        password
      });
      if (error || !data?.session || !data?.user) {
        throw new HttpError(401, error?.message || 'Invalid email or password');
      }
      return {
        token: data.session.access_token,
        user: mapUser(data.user)
      };
    },

    async register(identifier, password) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier)) {
        throw new HttpError(400, 'Please enter a valid email address');
      }
      if (password.length < 6) {
        throw new HttpError(400, 'Password must be at least 6 characters');
      }

      if (adminClient) {
        const { error: createError } = await adminClient.auth.admin.createUser({
          email: identifier,
          password,
          email_confirm: true,
          user_metadata: { role: 'operator' }
        });

        if (createError) {
          const msg = createError.message.toLowerCase();
          if (msg.includes('already') || msg.includes('exists') || msg.includes('registered')) {
            throw new HttpError(409, 'An account with this email already exists');
          }
          throw new HttpError(400, createError.message);
        }

        const { data, error: signInError } = await authClient.auth.signInWithPassword({
          email: identifier,
          password
        });

        if (signInError || !data?.session || !data?.user) {
          throw new HttpError(500, 'Account created but could not start session');
        }

        return {
          token: data.session.access_token,
          user: mapUser(data.user)
        };
      }

      const { data, error } = await authClient.auth.signUp({
        email: identifier,
        password,
        options: { data: { role: 'operator' } }
      });

      if (error) {
        const msg = error.message.toLowerCase();
        if (msg.includes('already') || msg.includes('exists') || msg.includes('registered')) {
          throw new HttpError(409, 'An account with this email already exists');
        }
        if (msg.includes('is invalid')) {
          throw new HttpError(
            400,
            `${error.message}. Please use a real email address rather than a placeholder.`
          );
        }
        throw new HttpError(400, error.message);
      }

      if (!data?.session || !data?.user) {
        throw new HttpError(
          400,
          'Account created. Please confirm your email in your inbox, then sign in.'
        );
      }

      return {
        token: data.session.access_token,
        user: mapUser(data.user)
      };
    },

    async listEquipment({ search, status, type }, token) {
      let query = dbFor(token)
        .from('equipment')
        .select('*')
        .order('updated_at', { ascending: false })
        .order('id', { ascending: false });

      if (search) {
        const escaped = search.replace(/[%_,()]/g, '');
        if (escaped) {
          query = query.or(`name.ilike.%${escaped}%,type.ilike.%${escaped}%`);
        }
      }
      if (status && status !== 'All') {
        query = query.eq('status', status);
      }
      if (type && type !== 'All') {
        query = query.eq('type', type);
      }

      const { data, error } = await query;
      if (error) throw new Error(error.message);

      if ((!data || data.length === 0) && !search && (!status || status === 'All') && (!type || type === 'All')) {
        const client = dbFor(token);
        const { count } = await client
          .from('equipment_logs')
          .select('id', { count: 'exact', head: true });

        if (!count) {
          const { data: inserted, error: seedError } = await client
            .from('equipment')
            .insert(
              PREDEFINED_EQUIPMENT.map((item) => ({
                ...item,
                updated_by: 'system'
              }))
            )
            .select('*');

          if (!seedError && inserted?.length) {
            await client.from('equipment_logs').insert(
              inserted.map((row) => ({
                equipment_id: row.id,
                equipment_name: row.name,
                action: 'created',
                from_status: null,
                to_status: row.status,
                actor: 'system'
              }))
            );
            return inserted;
          }
        }
      }

      return data || [];
    },

    async listLogs(limit, token) {
      const { data, error } = await dbFor(token)
        .from('equipment_logs')
        .select('*')
        .order('id', { ascending: false })
        .limit(limit);

      if (error) throw new Error(error.message);
      return data || [];
    },

    async createEquipment(input, actor, userId, token) {
      const client = dbFor(token);
      const { data: created, error } = await client
        .from('equipment')
        .insert({
          name: input.name,
          type: input.type,
          status: input.status,
          updated_by: actor,
          user_id: userId || null
        })
        .select('*')
        .single();

      if (error) throw new Error(error.message);

      const { data: log, error: logError } = await client
        .from('equipment_logs')
        .insert({
          equipment_id: created.id,
          equipment_name: created.name,
          action: 'created',
          from_status: null,
          to_status: created.status,
          actor
        })
        .select('*')
        .single();

      if (logError) throw new Error(logError.message);
      return { item: created, log };
    },

    async updateEquipment(id, input, actor, token) {
      const client = dbFor(token);
      const { data: existing, error: fetchError } = await client
        .from('equipment')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (fetchError) throw new Error(fetchError.message);
      if (!existing) return null;

      const { data: updated, error: updateError } = await client
        .from('equipment')
        .update({
          name: input.name,
          type: input.type,
          status: input.status,
          updated_by: actor,
          updated_at: new Date().toISOString()
        })
        .eq('id', id)
        .select('*')
        .single();

      if (updateError) throw new Error(updateError.message);

      const action = existing.status !== updated.status ? 'status_changed' : 'updated';
      const { data: log, error: logError } = await client
        .from('equipment_logs')
        .insert({
          equipment_id: id,
          equipment_name: updated.name,
          action,
          from_status: existing.status,
          to_status: updated.status,
          actor
        })
        .select('*')
        .single();

      if (logError) throw new Error(logError.message);
      return { item: updated, log };
    },

    async updateEquipmentStatus(id, status, actor, token) {
      const client = dbFor(token);
      const { data: existing, error: fetchError } = await client
        .from('equipment')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (fetchError) throw new Error(fetchError.message);
      if (!existing) return null;

      const { data: updated, error: updateError } = await client
        .from('equipment')
        .update({
          status,
          updated_by: actor,
          updated_at: new Date().toISOString()
        })
        .eq('id', id)
        .select('*')
        .single();

      if (updateError) throw new Error(updateError.message);

      const { data: log, error: logError } = await client
        .from('equipment_logs')
        .insert({
          equipment_id: id,
          equipment_name: updated.name,
          action: 'status_changed',
          from_status: existing.status,
          to_status: status,
          actor
        })
        .select('*')
        .single();

      if (logError) throw new Error(logError.message);
      return { item: updated, log };
    },

    async deleteEquipment(id, actor, token) {
      const client = dbFor(token);
      const { data: existing, error: fetchError } = await client
        .from('equipment')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (fetchError) throw new Error(fetchError.message);
      if (!existing) return null;

      const { error: deleteError } = await client.from('equipment').delete().eq('id', id);
      if (deleteError) throw new Error(deleteError.message);

      const { data: log, error: logError } = await client
        .from('equipment_logs')
        .insert({
          equipment_id: id,
          equipment_name: existing.name,
          action: 'deleted',
          from_status: existing.status,
          to_status: null,
          actor
        })
        .select('*')
        .single();

      if (logError) throw new Error(logError.message);
      return { log };
    },

    close() {}
  };
}

function createSqliteStore(dbPath) {
  const db = openDatabase(dbPath);

  function signLocalToken(user) {
    return jwt.sign(
      { sub: user.id, username: user.username, role: user.role },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn }
    );
  }

  return {
    authMode: 'local',

    async verifyToken(token) {
      try {
        return jwt.verify(token, config.jwtSecret);
      } catch {
        throw new HttpError(401, 'Session expired or invalid');
      }
    },

    async login(identifier, password) {
      const user = db
        .prepare('SELECT id, username, password_hash, role FROM users WHERE username = ?')
        .get(identifier);

      if (!user || !bcrypt.compareSync(password, user.password_hash)) {
        throw new HttpError(401, 'Invalid username or password');
      }

      return {
        token: signLocalToken(user),
        user: { id: user.id, username: user.username, role: user.role }
      };
    },

    async register(identifier, password) {
      if (identifier.length < 3 || identifier.length > 32) {
        throw new HttpError(400, 'Username must be 3 to 32 characters');
      }
      if (!/^[a-zA-Z0-9_.-]+$/.test(identifier)) {
        throw new HttpError(400, 'Username may only contain letters, numbers, ., _, and -');
      }
      if (password.length < 6) {
        throw new HttpError(400, 'Password must be at least 6 characters');
      }

      const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(identifier);
      if (existing) {
        throw new HttpError(409, 'Username is already taken');
      }

      const passwordHash = bcrypt.hashSync(password, 10);
      const result = db
        .prepare('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)')
        .run(identifier, passwordHash, 'operator');

      const user = { id: Number(result.lastInsertRowid), username: identifier, role: 'operator' };
      return { token: signLocalToken(user), user };
    },

    async listEquipment({ search, status, type }) {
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
      return db
        .prepare(`SELECT * FROM equipment ${where} ORDER BY updated_at DESC, id DESC`)
        .all(...params);
    },

    async listLogs(limit) {
      return db.prepare('SELECT * FROM equipment_logs ORDER BY id DESC LIMIT ?').all(limit);
    },

    async createEquipment(input, actor) {
      const tx = db.transaction(() => {
        const insertResult = db
          .prepare('INSERT INTO equipment (name, type, status, updated_by) VALUES (?, ?, ?, ?)')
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

        return { item: created, log };
      });
      return tx();
    },

    async updateEquipment(id, input, actor) {
      const existing = db.prepare('SELECT * FROM equipment WHERE id = ?').get(id);
      if (!existing) return null;

      const tx = db.transaction(() => {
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

        return { item: updated, log };
      });
      return tx();
    },

    async updateEquipmentStatus(id, status, actor) {
      const existing = db.prepare('SELECT * FROM equipment WHERE id = ?').get(id);
      if (!existing) return null;

      const tx = db.transaction(() => {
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

        return { item: updated, log };
      });
      return tx();
    },

    async deleteEquipment(id, actor) {
      const existing = db.prepare('SELECT * FROM equipment WHERE id = ?').get(id);
      if (!existing) return null;

      const tx = db.transaction(() => {
        db.prepare('DELETE FROM equipment WHERE id = ?').run(id);
        const logResult = db
          .prepare(
            'INSERT INTO equipment_logs (equipment_id, equipment_name, action, from_status, to_status, actor) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(id, existing.name, 'deleted', existing.status, null, actor);

        const log = db
          .prepare('SELECT * FROM equipment_logs WHERE id = ?')
          .get(logResult.lastInsertRowid);

        return { log };
      });
      return tx();
    },

    close() {
      db.close();
    }
  };
}

export function createStore({ dbPath = config.dbPath, forceLocal = false } = {}) {
  const hasSupabase = !forceLocal && Boolean(config.supabaseUrl && config.supabaseAnonKey);

  if (hasSupabase) {
    return createSupabaseStore();
  }
  return createSqliteStore(dbPath);
}
