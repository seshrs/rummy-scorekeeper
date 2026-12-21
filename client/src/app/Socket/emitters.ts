import socket from './index';
import { getStore } from '../storeRef';
import {
  setGameState as setGameStateAction,
  resetGame,
} from '../../features/game/gameSlice';
import { markSynced } from './sync';
import { isScorekeeper } from './helpers';
import Storage from '../../utils/Storage';
import { getAdminToken, loadGameState } from '../../utils/Persist';

// The room we have successfully joined; used to re-join after a reconnect.
let currentRoomId: string | null = null;

const ACK_TIMEOUT_MS = 10000;

type JoinAck =
  | { ok: true; role: ClientRole; state: GameStateType | null }
  | { ok: false; error: string };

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

export async function joinRoom(
  roomId: string,
): Promise<{ roomId: string; role: ClientRole }> {
  const persisted = loadGameState(roomId);
  const ack = await emitWithAck<JoinAck>('joinRoom', {
    roomId,
    token: getAdminToken(roomId),
    state: persisted,
  });
  if (!ack.ok) {
    throw new Error(`joinRoom failed: ${ack.error}`);
  }

  currentRoomId = roomId;
  Storage.set('role', ack.role);
  // The server is authoritative; fall back to our saved copy if the room had
  // no state yet and we are its scorekeeper.
  applyRemoteState(
    ack.state || (ack.role === 'scorekeeper' ? persisted : null),
  );
  return { roomId, role: ack.role };
}

/** Called on socket (re)connect: re-establish room membership and role. */
export async function rejoinCurrentRoom() {
  if (!currentRoomId) return;
  try {
    const { role } = await joinRoom(currentRoomId);
    getStore().dispatch({ type: 'room/setRole', payload: role });
  } catch (e) {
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
