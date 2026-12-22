import { Socket } from 'socket.io';

import * as Rooms from './rooms';
import { hashPassword, hashToken, isValidPassword, verifyPassword } from './password';
import { recordFailure, recordSuccess, retryAfter } from './rateLimit';
import { computeStats, Stats, RosterPlayer } from './stats';
import { getStore, STALE_MS, Result, RoomPreset } from './store';

const SOCKET_ROOM_PREFIX = 'rummy-room-';

type Ack = (response: unknown) => void;

function channel(roomId: string) {
  return `${SOCKET_ROOM_PREFIX}${roomId}`;
}

/** Wrap handlers so a malformed event can never crash the process. */
function safe<A extends unknown[]>(fn: (...args: A) => void | Promise<void>) {
  return (...args: A) => {
    try {
      const out = fn(...args);
      if (out && typeof (out as Promise<void>).catch === 'function') {
        (out as Promise<void>).catch((e) => console.error('socket handler error', e));
      }
    } catch (e) {
      console.error('socket handler error', e);
    }
  };
}

function reply(ack: unknown, payload: unknown) {
  if (typeof ack === 'function') (ack as Ack)(payload);
}

export type RoomData = {
  /** True once the room has a roster, history or password stored on disk. */
  persistent: boolean;
  hasPassword: boolean;
  /** The scorekeeper has been away so long that anyone may claim the room. */
  stale: boolean;
  roster: RosterPlayer[];
  /** Game rules saved by the scorekeeper, offered when setting up a game. */
  presets: RoomPreset[];
  stats: Stats;
};

export function roomData(roomId: string, now = Date.now()): RoomData {
  const store = getStore();
  const meta = store.getRoomMeta(roomId);
  if (!meta) {
    return {
      persistent: false,
      hasPassword: false,
      stale: false,
      roster: [],
      presets: [],
      stats: computeStats([], []),
    };
  }
  return {
    persistent: true,
    hasPassword: !!meta.passwordHash,
    stale: now - meta.lastActivity > STALE_MS,
    roster: store.listPlayers(roomId),
    presets: store.listPresets(roomId),
    stats: store.stats(roomId),
  };
}

function clientIp(socket: Socket): string {
  if (process.env.TRUST_PROXY) {
    const fwd = socket.handshake.headers['x-forwarded-for'];
    const first = (Array.isArray(fwd) ? fwd[0] : fwd || '').split(',')[0].trim();
    if (first) return first;
  }
  return socket.handshake.address || 'unknown';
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

  function broadcastRoomData(roomId: string) {
    socket.nsp.to(channel(roomId)).emit('roomData', roomData(roomId));
  }

  /**
   * payload: { roomId, token, state?, password?, claim? }
   * ack:     { ok: true, role, state, data } | { ok: false, error, ... }
   * `token` is a client-generated secret identifying the admin of the room.
   * Holding the admin token skips the room password. `claim` wipes a stale
   * room's data and makes the caller its scorekeeper.
   */
  socket.on(
    'joinRoom',
    safe(async (payload: any, ack: unknown) => {
      const { roomId, token, state, password, claim } = payload || {};
      leaveCurrentRoom();
      const store = getStore();

      if (Rooms.isValidRoomId(roomId) && Rooms.isValidToken(token)) {
        let meta = store.getRoomMeta(roomId);
        if (meta && claim === true && store.isStale(roomId)) {
          store.deleteRoom(roomId);
          Rooms.forget(roomId);
          meta = undefined;
        }
        const isAdmin = !!meta && meta.adminHash === hashToken(token);
        if (meta && meta.passwordHash && meta.passwordSalt && !isAdmin) {
          const gate = {
            hasPassword: true,
            stale: store.isStale(roomId),
          };
          if (password === undefined || password === null || password === '') {
            return reply(ack, { ok: false, error: 'password_required', ...gate });
          }
          const ip = clientIp(socket);
          const wait = retryAfter(ip, roomId);
          if (wait > 0) {
            return reply(ack, {
              ok: false,
              error: 'too_many_attempts',
              retryAfter: wait,
              ...gate,
            });
          }
          const ok = await verifyPassword(password, meta.passwordHash, meta.passwordSalt);
          if (!ok) {
            recordFailure(ip, roomId);
            return reply(ack, { ok: false, error: 'wrong_password', ...gate });
          }
          recordSuccess(ip, roomId);
        }
      }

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
      reply(ack, {
        ok: true,
        role: result.role,
        state: result.room.state,
        data: roomData(result.room.id),
      });
      if (claim === true) broadcastRoomData(result.room.id);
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

  socket.on(
    'fetchRoomData',
    safe((ack: unknown) => {
      const roomId = getRoomId();
      reply(ack, roomId ? { ok: true, data: roomData(roomId) } : { ok: false });
    }),
  );

  /**
   * Scorekeeper-only actions on the durable part of a room. `needsRow` makes
   * the room durable first; actions that only touch existing data skip it so
   * a room is never stored just because it was used.
   */
  function adminAction(
    event: string,
    needsRow: boolean,
    run: (roomId: string, payload: any) => Result<any> | Promise<Result<any>>,
  ) {
    socket.on(
      event,
      safe(async (first: any, second: unknown) => {
        // Events without a payload pass the ack callback first.
        const ack = typeof first === 'function' ? first : second;
        const payload = typeof first === 'function' ? undefined : first;
        const roomId = getRoomId();
        const room = roomId ? Rooms.getRoom(roomId) : undefined;
        if (!roomId || !room || !Rooms.isAdmin(roomId, socket.id)) {
          return reply(ack, { ok: false, error: 'not_scorekeeper' });
        }
        const store = getStore();
        if (needsRow && !store.ensureRoom(roomId, room.adminHash)) {
          return reply(ack, { ok: false, error: 'server_full' });
        }
        const hasRow = !!store.getRoomMeta(roomId);
        if (!needsRow && !hasRow) return reply(ack, { ok: true, recorded: false });
        const result = await run(roomId, payload);
        // The scorekeeper may have been displaced while we were waiting.
        if (!Rooms.isAdmin(roomId, socket.id)) {
          return reply(ack, { ok: false, error: 'not_scorekeeper' });
        }
        if (result.ok) {
          store.touch(roomId, Date.now(), true);
          broadcastRoomData(roomId);
        }
        reply(ack, result);
      }),
    );
  }

  adminAction('roster:add', true, (roomId, p) => getStore().addPlayer(roomId, p && p.name));
  adminAction('roster:rename', true, (roomId, p) =>
    getStore().renamePlayer(roomId, p && p.id, p && p.name),
  );
  adminAction('roster:archive', true, (roomId, p) =>
    getStore().setPlayerArchived(roomId, p && p.id, p && p.archived),
  );
  adminAction('preset:save', true, (roomId, p) =>
    getStore().savePreset(roomId, p && p.name, p && p.config),
  );
  adminAction('preset:delete', false, (roomId, p) =>
    getStore().deletePreset(roomId, p && p.id),
  );
  adminAction('stats:record', false, (roomId, p) => getStore().recordGame(roomId, p));
  adminAction('stats:unrecord', false, (roomId, p) =>
    getStore().unrecordGame(roomId, p && p.uid),
  );
  adminAction('stats:reset', false, (roomId) => {
    getStore().resetStats(roomId);
    return { ok: true };
  });

  /**
   * payload: { password: string | null, kickViewers?: boolean }
   * A null password removes it. With kickViewers, everyone else currently in
   * the room is signed out (they must enter the new password to return).
   */
  adminAction('room:setPassword', true, async (roomId, p) => {
    const store = getStore();
    if (p && p.password === null) {
      store.setPassword(roomId, null, null);
    } else if (p && isValidPassword(p.password)) {
      const { hash, salt } = await hashPassword(p.password);
      store.setPassword(roomId, hash, salt);
      if (p.kickViewers === true) {
        socket.nsp.sockets.forEach((other) => {
          if (other.id === socket.id || other.data.roomId !== roomId) return;
          other.emit('kicked');
          other.leave(channel(roomId));
          Rooms.releaseSocket(roomId, other.id);
          other.data.roomId = undefined;
        });
      }
    } else {
      return { ok: false, error: 'invalid' };
    }
    return { ok: true };
  });

  socket.on('disconnect', safe(leaveCurrentRoom));
}
