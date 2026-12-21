import { getStore } from '../storeRef';
import { isScorekeeper } from './helpers';
import { setGameState } from './emitters';
import { saveGameState } from '../../utils/Persist';
import { trackResult } from './recorder';

let lastSynced: unknown = null;

/** Mark the current game state as already known to the server. */
export function markSynced() {
  lastSynced = getStore().getState().game;
}

/**
 * The scorekeeper publishes the full game state after every change (it is
 * small), so the server always holds the latest copy and viewers never need
 * to replay incremental events.
 */
export function startSync() {
  lastSynced = getStore().getState().game;
  getStore().subscribe(() => {
    const { game, room } = getStore().getState();
    if (game === lastSynced) return;
    lastSynced = game;
    if (!isScorekeeper() || !room.id) return;
    saveGameState(room.id, game);
    setGameState(game);
    trackResult(game);
  });
}
