import { Socket } from 'socket.io';

import * as Rooms from './rooms';

const SOCKET_ROOM_PREFIX = 'rummy-room-';

type Ack = (response: unknown) => void;

function channel(roomId: string) {
  return `${SOCKET_ROOM_PREFIX}${roomId}`;
}

/** Wrap handlers so a malformed event can never crash the process. */
function safe<A extends unknown[]>(fn: (...args: A) => void) {
  return (...args: A) => {
    try {
      fn(...args);
    } catch (e) {
      console.error('socket handler error', e);
    }
  };
}

function reply(ack: unknown, payload: unknown) {
  if (typeof ack === 'function') (ack as Ack)(payload);
}

export default function handleIncomingConnection(socket: Socket) {
  const getRoomId = (): string | undefined => socket.data.roomId;

  function leaveCurrentRoom() {
    const roomId = getRoomId();
    if (!roomId) return;
    socket.leave(channel(roomId));
    Rooms.releaseSocket(roomId, socket.id);
    socket.data.roomId = undefined;
  }

  /**
   * payload: { roomId, token, state? }
   * ack:     { ok: true, role, state } | { ok: false, error }
   * `token` is a client-generated secret identifying the admin of the room.
   */
  socket.on(
    'joinRoom',
    safe((payload: any, ack: unknown) => {
      const { roomId, token, state } = payload || {};
      leaveCurrentRoom();

      const result = Rooms.join(roomId, token, socket.id, state);
      if (!result.ok) {
        reply(ack, { ok: false, error: result.error });
        return;
      }

      socket.join(channel(result.room.id));
      socket.data.roomId = result.room.id;
      if (result.takenOver) {
        // Same admin reconnected from a new socket (or a second tab).
        socket.to(result.takenOver).emit('downgradeToViewer');
      }
      reply(ack, { ok: true, role: result.role, state: result.room.state });
    }),
  );

  socket.on('leaveRoom', safe(leaveCurrentRoom));

  /** Viewer asks to become the scorekeeper. payload: { token } */
  socket.on(
    'upgradeToScorekeeper',
    safe((payload: any, ack: unknown) => {
      const roomId = getRoomId();
      if (!roomId) return reply(ack, { ok: false });
      const result = Rooms.takeOver(roomId, payload && payload.token, socket.id);
      if (!result.ok) return reply(ack, { ok: false });
      if (result.displaced) {
        socket.to(result.displaced).emit('downgradeToViewer');
      }
      reply(ack, { ok: true, state: result.room.state });
    }),
  );

  /** Scorekeeper publishes the full latest game state. */
  socket.on(
    'setGameState',
    safe((state: unknown) => {
      const roomId = getRoomId();
      if (!roomId || !Rooms.setState(roomId, socket.id, state)) return;
      socket.to(channel(roomId)).emit('setGameState', state);
    }),
  );

  /** Viewer re-sync. ack: { state } */
  socket.on(
    'fetchGameState',
    safe((ack: unknown) => {
      const roomId = getRoomId();
      const room = roomId ? Rooms.getRoom(roomId) : undefined;
      reply(ack, { state: room ? room.state : null });
    }),
  );

  socket.on('disconnect', safe(leaveCurrentRoom));
}
