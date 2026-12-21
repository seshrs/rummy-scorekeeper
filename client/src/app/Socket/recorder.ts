import { roomAction } from './emitters';
import { buildGameRecord } from '../../features/stats/record';

let recorded: { uid: string; fingerprint: string } | null = null;

/**
 * Called whenever the scorekeeper's game changes. Records the result once the
 * game is over, and takes it back if the game is resumed (e.g. an undo), so
 * each game counts exactly once. The server ignores games with no roster
 * players, so this is safe in every room.
 */
export function trackResult(game: GameStateType) {
  const record = buildGameRecord(game);
  if (record) {
    const fingerprint = JSON.stringify(record.players);
    if (recorded?.uid === record.uid && recorded.fingerprint === fingerprint) {
      return;
    }
    recorded = { uid: record.uid, fingerprint };
    roomAction('stats:record', record);
  } else if (recorded && recorded.uid === game.uid) {
    roomAction('stats:unrecord', { uid: recorded.uid });
    recorded = null;
  }
}

export function resetRecorder() {
  recorded = null;
}
