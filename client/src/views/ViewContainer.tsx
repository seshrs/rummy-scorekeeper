import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch } from '../app/store';
import { useParams } from 'react-router-dom';
import {
  selectRoomId,
  selectClientRole,
  setRoomId,
  selectServerStatus,
  selectJoinGate,
} from '../features/room/roomSlice';
import ScorekeeperView from './ScorekeeperView';
import ViewerView from './ViewerView';
import Modal from './Modal';
import PasswordGate from '../features/room/PasswordGate';
import { leaveRoom } from '../app/Socket/emitters';
import { CircularProgress, Grid } from '@mui/material';

const ProgressView = () => (
  <Grid
    container
    spacing={0}
    direction="column"
    alignItems="center"
    justifyContent="center"
    style={{ minHeight: '100vh' }}
  >
    <Grid item xs={3}>
      <CircularProgress />
    </Grid>
  </Grid>
);

// Once navigated to view container, you have two possibilities:
// 1. The room already exists and we just need to render it
// 2. The room does not exist, so we need to create it
export default function ViewContainer() {
  const roomIdInState = useSelector(selectRoomId);
  const serverStatus = useSelector(selectServerStatus);
  const { roomId } = useParams();
  const dispatch = useDispatch<AppDispatch>();
  const role = useSelector(selectClientRole);
  const gate = useSelector(selectJoinGate);

  React.useEffect(() => {
    if (roomIdInState) {
      const unloadHandler = () => leaveRoom();
      window.addEventListener('beforeunload', unloadHandler);
      return () => {
        window.removeEventListener('beforeunload', unloadHandler);
      };
    } else if (roomId) {
      dispatch(setRoomId({ roomId }));
    }
  }, [roomIdInState, dispatch, roomId]);

  if (roomIdInState && roomIdInState !== roomId) {
    throw new Error(
      'Some catastrophic error occurred and the room you are logged in to and URL do not match',
    );
  }

  let view;
  if (!roomIdInState && gate && roomId) {
    view = <PasswordGate roomId={roomId} />;
  } else if (
    !roomIdInState &&
    (serverStatus === 'pending' || serverStatus === 'uninitialized')
  ) {
    view = <ProgressView />;
  } else if (role === 'scorekeeper') {
    view = <ScorekeeperView />;
  } else {
    view = <ViewerView />;
  }

  return (
    <>
      {view}
      <Modal />
    </>
  );
}
