import { useEffect, useRef, useState } from 'react';
import type { WsEvent } from '../types';

export type ConnectionState = 'connected' | 'reconnecting' | 'disconnected';

export function useEquipmentSocket(
  token: string | null,
  onEvent: (event: WsEvent) => void
): ConnectionState {
  const [state, setState] = useState<ConnectionState>('disconnected');
  const handlerRef = useRef(onEvent);

  useEffect(() => {
    handlerRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!token) {
      setState('disconnected');
      return;
    }

    let active = true;
    let socket: WebSocket | null = null;
    let retryTimer: number | undefined;
    let attempt = 0;

    function connect() {
      if (!active) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token!)}`;
      socket = new WebSocket(url);

      socket.onopen = () => {
        if (!active) return;
        attempt = 0;
        setState('connected');
      };

      socket.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(msg.data) as WsEvent;
          handlerRef.current(parsed);
        } catch {
          return;
        }
      };

      socket.onclose = () => {
        if (!active) return;
        setState('reconnecting');
        const delay = Math.min(1000 * 2 ** attempt, 10000);
        attempt += 1;
        retryTimer = window.setTimeout(connect, delay);
      };

      socket.onerror = () => {
        socket?.close();
      };
    }

    connect();

    return () => {
      active = false;
      if (retryTimer) window.clearTimeout(retryTimer);
      socket?.close();
    };
  }, [token]);

  return state;
}
