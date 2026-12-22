import { WebSocket, WebSocketServer } from 'ws';

export function attachWebSocketHub(httpServer, store) {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', async (socket, req) => {
    const rawUrl = req.url || '';
    const queryIndex = rawUrl.indexOf('?');
    const params = new URLSearchParams(queryIndex >= 0 ? rawUrl.slice(queryIndex + 1) : '');
    const token = params.get('token');

    if (token) {
      try {
        socket.user = await store.verifyToken(token);
      } catch {
        socket.close(4001, 'Invalid session token');
        return;
      }
    }

    socket.isAlive = true;
    socket.on('pong', () => {
      socket.isAlive = true;
    });

    if (socket.readyState === WebSocket.OPEN) {
      socket.send(
        JSON.stringify({
          event: 'ws:connected',
          payload: { connectedClients: wss.clients.size }
        })
      );
    }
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
