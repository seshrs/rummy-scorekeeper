/**
 * Admin commands, run on the server. Not reachable from the network.
 *   yarn room list
 *   yarn room clear-password <roomId>   (e.g. a forgotten password)
 *   yarn room delete <roomId>           (removes the roster, history and password)
 * Safe to run while the server is up (SQLite handles the concurrent access).
 */
import { getStore } from './store';

const [command, roomId] = process.argv.slice(2);
const store = getStore();

function needRoom(): string {
  if (!roomId) {
    console.error('Missing <roomId>');
    process.exit(1);
  }
  if (!store.getRoomMeta(roomId)) {
    console.error(`No stored room "${roomId}"`);
    process.exit(1);
  }
  return roomId;
}

switch (command) {
  case 'list': {
    const rooms = (store as any).db
      .prepare('SELECT id, password_hash IS NOT NULL AS pw, last_activity FROM rooms ORDER BY last_activity DESC')
      .all();
    rooms.forEach((r: any) =>
      console.log(`${r.id}\t${r.pw ? 'password' : 'open'}\t${new Date(r.last_activity).toISOString()}`),
    );
    console.log(`${rooms.length} stored room(s)`);
    break;
  }
  case 'clear-password':
    store.setPassword(needRoom(), null, null);
    console.log(`Cleared the password for "${roomId}".`);
    break;
  case 'delete':
    store.deleteRoom(needRoom());
    console.log(`Deleted "${roomId}" and all its data.`);
    break;
  default:
    console.error('Usage: room <list | clear-password <roomId> | delete <roomId>>');
    process.exit(1);
}
store.close();
