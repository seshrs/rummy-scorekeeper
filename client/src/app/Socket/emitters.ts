import socket from './index';
import { getStore } from '../storeRef';
import {
  setGameState as setGameStateAction,
  resetGame,
} from '../../features/game/gameSlice';
import { markSynced } from './sync';
import { resetRecorder } from './recorder';
import { isScorekeeper } from './helpers';
import Storage from '../../utils/Storage';
import {
  clearPassword,
  getAdminToken,
  loadGameState,
  loadPassword,
  savePassword,
} from '../../utils/Persist';

// The room we have successfully joined; used to re-join after a reconnect.
let currentRoomId: string | null = null;

const ACK_TIMEOUT_MS = 10000;

type JoinAck =
  | { ok: true; role: ClientRole; state: GameStateType | null; data: RoomData }
  | {
      ok: false;
      error: string;
      hasPassword?: boolean;
      stale?: boolean;
      retryAfter?: number;
    };

export type JoinRequest = {
  roomId: string;
  /** A password typed by the user. Otherwise the saved one is tried. */
  password?: string;
  /** Wipe a stale room and become its scorekeeper. */
  claim?: boolean;
};

export class JoinError extends Error {
  gate: JoinGate;
  constructor(gate: JoinGate) {
    super(`joinRoom failed: ${gate.code}`);
    this.gate = gate;
  }
}

const GATE_CODES = ['password_required', 'wrong_password', 'too_many_attempts'];
export const isGateError = (e: unknown): e is JoinError =>
  e instanceof JoinError && GATE_CODES.includes(e.gate.code);

function emitWithAck<T>(event: string, ...args: any[]): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${event}: timed out`)),
      ACK_TIMEOUT_MS,
    );
    socket.emit(event, ...args, (response: T) => {
      clearTimeout(timer);
      resolve(response);
    });
  });
}

/** Apply server-provided state to the local store without echoing it back. */
function applyRemoteState(state: GameStateType | null) {
  getStore().dispatch(state ? setGameStateAction(state) : resetGame());
  markSynced();
}

export async function joinRoom({
  roomId,
  password,
  claim,
}: JoinRequest): Promise<{ roomId: string; role: ClientRole; data: RoomData }> {
  const persisted = loadGameState(roomId);
  const attempt = password ?? loadPassword(roomId) ?? undefined;
  const ack = await emitWithAck<JoinAck>('joinRoom', {
    roomId,
    token: getAdminToken(roomId),
    state: persisted,
    password: attempt,
    claim,
  });
  if (!ack.ok) {
    let code = ack.error as JoinGate['code'];
    if (code === 'wrong_password' && password === undefined) {
      // The saved password is out of date (it was changed): ask again.
      clearPassword(roomId);
      code = 'password_required';
    }
    throw new JoinError({
      code,
      hasPassword: ack.hasPassword,
      stale: ack.stale,
      retryAfter: ack.retryAfter,
    });
  }

  if (claim) clearPassword(roomId);
  else if (password !== undefined && ack.data.hasPassword) {
    savePassword(roomId, password);
  }
  currentRoomId = roomId;
  Storage.set('role', ack.role);
  // The server is authoritative; fall back to our saved copy if the room had
  // no state yet and we are its scorekeeper.
  applyRemoteState(
    ack.state || (ack.role === 'scorekeeper' ? persisted : null),
  );
  return { roomId, role: ack.role, data: ack.data };
}

/** Called on socket (re)connect: re-establish room membership and role. */
export async function rejoinCurrentRoom() {
  if (!currentRoomId) return;
  try {
    const { role, data } = await joinRoom({ roomId: currentRoomId });
    getStore().dispatch({ type: 'room/setRole', payload: role });
    getStore().dispatch({ type: 'room/roomDataReceived', payload: data });
  } catch (e) {
    if (isGateError(e)) {
      // The password changed while we were away: back to the password prompt.
      exitRoom();
      return;
    }
    console.error('failed to rejoin room after reconnect', e);
  }
}

export function leaveRoom() {
  currentRoomId = null;
  socket.emit('leaveRoom');
}

/**
 * Leave the current room and forget its game, e.g. to go back to the home
 * page. The scorekeeper's token and saved game stay in localStorage, so
 * coming back to the room restores it.
 */
export function exitRoom() {
  if (!currentRoomId) return;
  leaveRoom();
  resetRecorder();
  Storage.set('role', 'viewer');
  // Order matters: once the room is cleared, the sync subscriber stops
  // publishing, so resetting the game does not wipe the server's copy.
  getStore().dispatch({ type: 'room/roomLeft' });
  getStore().dispatch(resetGame());
  markSynced();
}

/******************/
/*  SCOREKEEPER   */
/******************/

export function setGameState(state: GameStateType) {
  if (!isScorekeeper() || !currentRoomId) {
    return;
  }
  socket.emit('setGameState', state);
}

/*****************/
/*    VIEWER     */
/*****************/

export async function upgradeToScorekeeper(): Promise<void> {
  if (isScorekeeper() || !currentRoomId) {
    return;
  }
  const ack = await emitWithAck<{ ok: boolean; state?: GameStateType | null }>(
    'upgradeToScorekeeper',
    { token: getAdminToken(currentRoomId) },
  );
  if (!ack.ok) {
    throw new Error('upgradeToScorekeeper failed');
  }
  Storage.set('role', 'scorekeeper');
  if (ack.state) applyRemoteState(ack.state);
}

export async function requestGameState() {
  if (isScorekeeper()) {
    return;
  }
  const { state } = await emitWithAck<{ state: GameStateType | null }>(
    'fetchGameState',
  );
  if (state) applyRemoteState(state);
}

/****************/
/*  ROOM DATA   */
/****************/

type ActionResult =
  { ok: true; [key: string]: unknown } | { ok: false; error: string };

/** Scorekeeper-only changes to the room's roster, stats and password. */
export async function roomAction(
  event: string,
  payload: unknown = {},
): Promise<ActionResult> {
  try {
    return await emitWithAck<ActionResult>(event, payload);
  } catch {
    return { ok: false, error: 'timeout' };
  }
}

export async function setRoomPassword(
  password: string | null,
  kickViewers: boolean,
): Promise<ActionResult> {
  const result = await roomAction('room:setPassword', {
    password,
    kickViewers,
  });
  if (result.ok && currentRoomId) {
    if (password) savePassword(currentRoomId, password);
    else clearPassword(currentRoomId);
  }
  return result;
}
