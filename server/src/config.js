import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(currentDir, '..');

export const config = {
  port: Number(process.env.PORT) || 4000,
  jwtSecret: process.env.JWT_SECRET || 'eyerov-dev-secret-change-in-prod',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  dbPath: process.env.DB_PATH || path.join(rootDir, 'data', 'equipment.db'),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  publicDir: process.env.PUBLIC_DIR || path.join(rootDir, 'public')
};
