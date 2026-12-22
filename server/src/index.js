import http from 'node:http';
import { config } from './config.js';
import { openDatabase } from './db.js';
import { attachWebSocketHub } from './ws.js';
import { createApp } from './app.js';

const db = openDatabase();
const server = http.createServer();
const { broadcast } = attachWebSocketHub(server);
const app = createApp({ db, broadcast });

server.on('request', app);

server.listen(config.port, () => {
  console.log(`Equipment Tracker API + WS listening on http://localhost:${config.port}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
