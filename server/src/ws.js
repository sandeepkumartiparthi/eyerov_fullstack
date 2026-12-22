import { WebSocket, WebSocketServer } from 'ws';
import { verifyToken } from './middleware/auth.js';

export function attachWebSocketHub(httpServer) {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (socket, req) => {
    const requestUrl = new URL(req.url || '/ws', 'http://localhost');
    const token = requestUrl.searchParams.get('token');

    if (token) {
      try {
        socket.user = verifyToken(token);
      } catch {
        socket.close(4001, 'Invalid session token');
        return;
      }
    }

    socket.isAlive = true;
    socket.on('pong', () => {
      socket.isAlive = true;
    });

    socket.send(
      JSON.stringify({
        event: 'ws:connected',
        payload: { connectedClients: wss.clients.size }
      })
    );
  });

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (!client.isAlive) {
        client.terminate();
        continue;
      }
      client.isAlive = false;
      client.ping();
    }
  }, 30000);

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  function broadcast(event, payload) {
    const message = JSON.stringify({ event, payload });
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    }
  }

  return { wss, broadcast };
}
