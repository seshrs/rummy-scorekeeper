import type { Socket } from 'socket.io-client';

import { getStore } from '../storeRef';
import { isScorekeeper } from './helpers';
import { setGameState } from '../../features/game/gameSlice';
import { exitRoom, rejoinCurrentRoom, requestGameState } from './emitters';
import { markSynced } from './sync';
import { setRoleToViewer } from '../../features/room/roomSlice';
import Storage from '../../utils/Storage';

export default function registerListeners(socket: Socket) {
  /**************/
  /*    BOTH    */
  /**************/

  socket.on('heartbeat:ping', () => {
    console.info('heartbeat:ping');
    socket.emit('heartbeat:pong');
  });

  // Fires on the first connection and on every reconnect. A reconnected
  // socket has a new id and is in no rooms, so we must re-join.
  socket.on('connect', () => {
    console.log('socket connected', socket.id);
    rejoinCurrentRoom();
  });

  // The scorekeeper's full game state, relayed by the server.
  socket.on('setGameState', (state: GameStateType) => {
    if (isScorekeeper()) {
      console.warn('Received game state even though we are the scorekeeper...');
      return;
    }
    getStore().dispatch(setGameState(state));
    markSynced();
  });

  // Live roster/stats/password changes for everyone in the room.
  socket.on('roomData', (data: RoomData) => {
    getStore().dispatch({ type: 'room/roomDataReceived', payload: data });
  });

  // The scorekeeper changed the password and signed everyone else out.
  socket.on('kicked', () => {
    exitRoom();
  });

  socket.on('downgradeToViewer', () => {
    console.log('remote: directing us to downgrade to viewer');
    Storage.set('role', 'viewer');
    getStore().dispatch(setRoleToViewer());
    requestGameState();
  });
}
