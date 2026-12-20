import type { Server } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { adminAuth } from './firebase-admin.ts';

interface SocketClient extends WebSocket {
  uid?: string;
  rooms: Set<string>;
  isAlive: boolean;
}

let wss: WebSocketServer | null = null;
const clients = new Set<SocketClient>();

export function initWebSocketHub(server: Server): void {
  wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (rawSocket) => {
    const socket = rawSocket as SocketClient;
    socket.rooms = new Set(['global']);
    socket.isAlive = true;
    clients.add(socket);

    socket.on('pong', () => {
      socket.isAlive = true;
    });

    socket.on('message', async (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as {
          type?: string;
          token?: string;
          room?: string;
        };

        if (msg.type === 'auth' && typeof msg.token === 'string' && msg.token.trim()) {
          try {
            const decoded = await adminAuth.verifyIdToken(msg.token.trim());
            socket.uid = decoded.uid;
            socket.rooms.add(`user:${decoded.uid}`);
            socket.send(JSON.stringify({ type: 'auth:ok', uid: decoded.uid }));
          } catch {
            socket.send(JSON.stringify({ type: 'auth:error' }));
          }
          return;
        }

        if (msg.type === 'join' && typeof msg.room === 'string') {
          if (msg.room.startsWith('channel:') || msg.room === 'global') {
            socket.rooms.add(msg.room);
          } else if (msg.room.startsWith('dm:') && socket.uid) {
            socket.rooms.add(msg.room);
          }
          return;
        }

        if (msg.type === 'leave' && typeof msg.room === 'string') {
          socket.rooms.delete(msg.room);
        }
      } catch {
        // Ignore malformed client payloads
      }
    });

    socket.on('close', () => {
      clients.delete(socket);
    });

    socket.on('error', () => {
      clients.delete(socket);
    });
  });

  const interval = setInterval(() => {
    for (const client of clients) {
      if (!client.isAlive) {
        client.terminate();
        clients.delete(client);
        continue;
      }
      client.isAlive = false;
      client.ping();
    }
  }, 30000);

  wss.on('close', () => clearInterval(interval));
}

export function broadcastToRoom(room: string, event: string, payload: unknown): void {
  const frame = JSON.stringify({ type: event, payload, room });
  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN && client.rooms.has(room)) {
      client.send(frame);
    }
  }
}

export function broadcastToUser(uid: string, event: string, payload: unknown): void {
  broadcastToRoom(`user:${uid}`, event, payload);
}

export function getActiveSocketCount(): number {
  return clients.size;
}
