import { configureStore, ThunkAction, Action } from '@reduxjs/toolkit';
import gameReducer from '../features/game/gameSlice';
import roomReducer from '../features/room/roomSlice';
import { setStore } from './storeRef';

export const store = configureStore({
  reducer: {
    game: gameReducer,
    room: roomReducer,
  },
});

setStore(store);

export type AppStore = typeof store;
export type RootState = ReturnType<typeof store.getState>;
export type AppThunk<ReturnType = void> = ThunkAction<
  ReturnType,
  RootState,
  unknown,
  Action<string>
>;

export type AppDispatch = typeof store.dispatch;
