import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';

import {
  joinRoom,
  JoinError,
  JoinRequest,
  upgradeToScorekeeper,
} from '../../app/Socket/emitters';

type RoomStateType = {
  id: string;
  role: ClientRole;
  serverStatus: ServerResponseStatus;
  /** Roster, stats and password status, from the server. */
  data: RoomData | null;
  /** Set when joining needs a password (or is throttled). */
  gate: JoinGate | null;
};

const initialState: RoomStateType = {
  id: '',
  role: 'viewer',
  serverStatus: 'uninitialized',
  data: null,
  gate: null,
};

export const setRoomId = createAsyncThunk<
  Awaited<ReturnType<typeof joinRoom>>,
  JoinRequest,
  { rejectValue: JoinGate }
>('room/setRoomId', async (request, { rejectWithValue }) => {
  try {
    return await joinRoom(request);
  } catch (e) {
    return rejectWithValue(e instanceof JoinError ? e.gate : { code: 'error' });
  }
});
export const setRoleToScorekeeper = createAsyncThunk(
  'room/setRoleToScorekeeper',
  upgradeToScorekeeper,
);

export const roomSlice = createSlice({
  name: 'room',
  initialState,
  reducers: {
    setRoleToViewer: (state) => {
      state.role = 'viewer';
    },
    setRole: (state, { payload }: PayloadAction<ClientRole>) => {
      state.role = payload;
    },
    /** We left the room (e.g. went back to the home page). */
    roomLeft: (state) => {
      state.id = '';
      state.role = 'viewer';
      state.serverStatus = 'uninitialized';
      state.data = null;
      state.gate = null;
    },
    roomDataReceived: (state, { payload }: PayloadAction<RoomData>) => {
      state.data = payload;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(setRoomId.fulfilled, (state, { payload }) => {
      state.id = payload.roomId;
      state.role = payload.role;
      state.serverStatus = 'ready';
      state.data = payload.data;
      state.gate = null;
    });
    builder.addCase(setRoomId.pending, (state) => {
      state.serverStatus = 'pending';
    });
    builder.addCase(setRoomId.rejected, (state, { payload }) => {
      state.serverStatus = 'error';
      state.id = '';
      state.role = 'viewer';
      state.data = null;
      if (payload && payload.code !== 'error') {
        state.gate = payload; // ask for the password
      } else {
        console.error('roomSlice: Failed to set room ID due to server error');
        state.gate = null;
      }
    });

    builder.addCase(setRoleToScorekeeper.fulfilled, (state) => {
      state.role = 'scorekeeper';
    });
    builder.addCase(setRoleToScorekeeper.rejected, () => {
      console.log('roomSlice: Failed to upgrade to scorekeeper');
    });
  },
});

export const { setRoleToViewer, setRole, roomLeft, roomDataReceived } =
  roomSlice.actions;

// Selectors
export const selectRoomId = ({ room }: { room: RoomStateType }) =>
  room.id !== '' && room.serverStatus === 'ready' ? room.id : null;
export const selectIsServerPending = ({ room }: { room: RoomStateType }) =>
  room.serverStatus === 'pending';
export const selectClientRole = ({ room }: { room: RoomStateType }) =>
  selectRoomId({ room }) == null ? null : room.role;

export const selectServerStatus = ({ room }: { room: RoomStateType }) =>
  room.serverStatus;

export default roomSlice.reducer;

export const selectRoomData = ({ room }: { room: RoomStateType }) => room.data;
export const selectJoinGate = ({ room }: { room: RoomStateType }) => room.gate;
