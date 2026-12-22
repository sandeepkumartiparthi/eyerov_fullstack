import http from 'node:http';
import { config } from './config.js';
import { createStore } from './store.js';
import { attachWebSocketHub } from './ws.js';
import { createApp } from './app.js';

const store = createStore();
const server = http.createServer();
const { broadcast } = attachWebSocketHub(server, store);
const app = createApp({ store, broadcast });

server.on('request', app);

server.listen(config.port, () => {
  console.log(
    `Equipment Tracker API + WS (${store.authMode}) listening on http://localhost:${config.port}`
  );
});

function shutdown() {
  server.close(() => {
    store.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
