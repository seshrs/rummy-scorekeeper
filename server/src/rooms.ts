/**
 * In-memory room registry. The server is the source of truth for each room's
 * latest game state, so viewers (and a reconnecting admin) never depend on
 * another browser being online.
 *
 * Admin identity is a client-generated secret token, not a socket id, so an
 * admin can reclaim the room after a reconnect, reload, or server restart.
 */

export const MAX_ROOMS = Number(process.env.MAX_ROOMS) || 500;
export const ROOM_TTL_MS =
  (Number(process.env.ROOM_TTL_HOURS) || 24) * 60 * 60 * 1000;
export const MAX_ROOM_ID_LENGTH = 64;
export const MAX_STATE_BYTES = 100 * 1024;

export type Room = {
  id: string;
  adminToken: string;
  adminSocketId: string | null;
  state: unknown | null;
  lastActivity: number;
};

export type JoinResult =
  | { ok: true; role: 'scorekeeper' | 'viewer'; room: Room; takenOver?: string }
  | { ok: false; error: 'invalid_room_id' | 'invalid_token' | 'server_full' };

const rooms = new Map<string, Room>();

export function isValidRoomId(roomId: unknown): roomId is string {
  return (
    typeof roomId === 'string' &&
    roomId.trim().length > 0 &&
    roomId.length <= MAX_ROOM_ID_LENGTH
  );
}

export function isValidToken(token: unknown): token is string {
  return typeof token === 'string' && token.length >= 16 && token.length <= 128;
}

export function isValidState(state: unknown): boolean {
  if (state == null || typeof state !== 'object' || Array.isArray(state)) {
    return false;
  }
  try {
    return JSON.stringify(state).length <= MAX_STATE_BYTES;
  } catch {
    return false;
  }
}

export function getRoom(roomId: string): Room | undefined {
  return rooms.get(roomId);
}

export function roomCount(): number {
  return rooms.size;
}

/**
 * Join (or create) a room.
 * - New room: caller becomes admin, optionally seeding state they persisted
 *   locally (e.g. after a server restart).
 * - Existing room, matching token: caller reclaims admin.
 * - Otherwise: caller is a viewer.
 */
export function join(
  roomId: unknown,
  token: unknown,
  socketId: string,
  seedState?: unknown,
  now = Date.now(),
): JoinResult {
  if (!isValidRoomId(roomId)) return { ok: false, error: 'invalid_room_id' };
  if (!isValidToken(token)) return { ok: false, error: 'invalid_token' };

  let room = rooms.get(roomId);
  if (!room) {
    if (rooms.size >= MAX_ROOMS) {
      sweep(now);
      if (rooms.size >= MAX_ROOMS) return { ok: false, error: 'server_full' };
    }
    room = {
      id: roomId,
      adminToken: token,
      adminSocketId: socketId,
      state: isValidState(seedState) ? seedState : null,
      lastActivity: now,
    };
    rooms.set(roomId, room);
    return { ok: true, role: 'scorekeeper', room };
  }

  room.lastActivity = now;
  if (room.adminToken === token) {
    const takenOver =
      room.adminSocketId && room.adminSocketId !== socketId
        ? room.adminSocketId
        : undefined;
    room.adminSocketId = socketId;
    return { ok: true, role: 'scorekeeper', room, takenOver };
  }
  return { ok: true, role: 'viewer', room };
}

/** A viewer takes over the room. Returns the displaced admin socket, if any. */
export function takeOver(
  roomId: string,
  token: unknown,
  socketId: string,
  now = Date.now(),
): { ok: false } | { ok: true; displaced: string | null; room: Room } {
  const room = rooms.get(roomId);
  if (!room || !isValidToken(token)) return { ok: false };
  const displaced =
    room.adminSocketId && room.adminSocketId !== socketId
      ? room.adminSocketId
      : null;
  room.adminToken = token;
  room.adminSocketId = socketId;
  room.lastActivity = now;
  return { ok: true, displaced, room };
}

export function isAdmin(roomId: string, socketId: string): boolean {
  return rooms.get(roomId)?.adminSocketId === socketId;
}

export function setState(
  roomId: string,
  socketId: string,
  state: unknown,
  now = Date.now(),
): boolean {
  const room = rooms.get(roomId);
  if (!room || room.adminSocketId !== socketId || !isValidState(state)) {
    return false;
  }
  room.state = state;
  room.lastActivity = now;
  return true;
}

/** Called when a socket disconnects or leaves. The room itself is kept. */
export function releaseSocket(roomId: string, socketId: string): void {
  const room = rooms.get(roomId);
  if (room && room.adminSocketId === socketId) {
    room.adminSocketId = null;
  }
}

/** Remove rooms idle longer than the TTL. Returns removed room IDs. */
export function sweep(now = Date.now()): string[] {
  const removed: string[] = [];
  rooms.forEach((room, id) => {
    if (now - room.lastActivity > ROOM_TTL_MS) {
      rooms.delete(id);
      removed.push(id);
    }
  });
  return removed;
}

export function _resetForTests(): void {
  rooms.clear();
}
