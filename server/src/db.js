import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config } from './config.js';

export const VALID_STATUSES = ['Available', 'Deployed', 'Maintenance', 'Offline'];

export function openDatabase(dbPath = config.dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'operator',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS equipment (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Available', 'Deployed', 'Maintenance', 'Offline')),
      updated_by TEXT NOT NULL DEFAULT 'system',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS equipment_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      equipment_id INTEGER,
      equipment_name TEXT NOT NULL,
      action TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT,
      actor TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_equipment_status ON equipment(status);
    CREATE INDEX IF NOT EXISTS idx_equipment_type ON equipment(type);
    CREATE INDEX IF NOT EXISTS idx_logs_created_at ON equipment_logs(created_at DESC);
  `);

  seedEquipment(db);
  return db;
}

function seedEquipment(db) {
  const itemCount = db.prepare('SELECT COUNT(*) AS count FROM equipment').get().count;
  if (itemCount > 0) return;

  const insertItem = db.prepare(
    'INSERT INTO equipment (name, type, status, updated_by) VALUES (?, ?, ?, ?)'
  );
  const insertLog = db.prepare(
    'INSERT INTO equipment_logs (equipment_id, equipment_name, action, from_status, to_status, actor) VALUES (?, ?, ?, ?, ?, ?)'
  );

  const initialItems = [
    ['EyeROV TUNA-01', 'ROV', 'Deployed'],
    ['EyeROV TUNA-02', 'ROV', 'Available'],
    ['EyeROV TUNA-Mini', 'ROV', 'Available'],
    ['Waterlinked DVL A50', 'Sensor', 'Deployed'],
    ['Valeport MiniIPS2 Depth Sensor', 'Sensor', 'Available'],
    ['Blueprint Oculus M750d', 'Sonar', 'Available'],
    ['Tritech Micron Scanning Sonar', 'Sonar', 'Maintenance'],
    ['Subsea Low-Light Cam 4K', 'Camera', 'Deployed'],
    ['Lumen Subsea LED Array 10K', 'Lighting', 'Available'],
    ['Kevlar Tether Reel 300m', 'Tether', 'Maintenance'],
    ['Fiber Optic Umbilical 500m', 'Tether', 'Available'],
    ['Topside Power Unit 48V', 'Power', 'Available'],
    ['Subsea Li-Ion Battery Pod', 'Power', 'Deployed'],
    ['5-Function Grabber Arm', 'Tooling', 'Offline'],
    ['Waterlinked UBL Positioning', 'Navigation', 'Deployed'],
    ['Topside Pilot Console MK3', 'Control', 'Available'],
    ['Subsea Ethernet Telemetry Mux', 'Telemetry', 'Available']
  ];

  const tx = db.transaction(() => {
    for (const [name, type, status] of initialItems) {
      const result = insertItem.run(name, type, status, 'system');
      insertLog.run(result.lastInsertRowid, name, 'created', null, status, 'system');
    }
  });

  tx();
}
