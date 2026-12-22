import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { createAuthRouter } from './routes/auth.js';
import { createEquipmentRouter } from './routes/equipment.js';

export function createApp({ store, broadcast }) {
  const app = express();

  const allowedOrigins = config.clientOrigin
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: config.clientOrigin === '*' || allowedOrigins.length === 0 ? true : allowedOrigins
    })
  );
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      authMode: store.authMode,
      timestamp: new Date().toISOString()
    });
  });

  app.get('/api/config', (_req, res) => {
    res.json({
      authMode: store.authMode,
      supabaseUrl: store.authMode === 'supabase' ? config.supabaseUrl : null,
      supabaseAnonKey: store.authMode === 'supabase' ? config.supabaseAnonKey : null
    });
  });

  app.use('/api/auth', createAuthRouter(store));
  app.use('/api/equipment', createEquipmentRouter(store, broadcast));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint not found' });
  });

  if (fs.existsSync(config.publicDir)) {
    app.use(express.static(config.publicDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(config.publicDir, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
