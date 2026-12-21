import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router-dom';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Container from '@mui/material/Container';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import type { AppDispatch } from '../../app/store';
import Cmd from '../../utils/Cmd';
import { STALE_DAYS } from '../stats/messages';
import { selectIsServerPending, selectJoinGate, setRoomId } from './roomSlice';

/** Shown instead of a room when it needs a password to join. */
export default function PasswordGate({ roomId }: { roomId: string }) {
  const dispatch = useDispatch<AppDispatch>();
  const gate = useSelector(selectJoinGate);
  const pending = useSelector(selectIsServerPending);
  const [password, setPassword] = React.useState('');

  if (!gate) return null;

  const claim = () =>
    Cmd.openModal({
      title: 'Claim this room?',
      description: `Nobody has scored in this room for over ${STALE_DAYS} days. Claiming it permanently deletes its players, statistics and password, and makes you its scorekeeper. This cannot be undone.`,
      cancelText: 'Cancel',
      okText: 'Delete everything and claim',
      onOk: () => dispatch(setRoomId({ roomId, claim: true })),
    });

  return (
    <Container maxWidth="xs" sx={{ pt: 10 }}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (password) dispatch(setRoomId({ roomId, password }));
        }}
      >
        <Stack spacing={2}>
          <Typography component="h1" variant="h4" align="center">
            Room “{roomId}”
          </Typography>
          <Typography align="center" color="textSecondary">
            This room is password protected.
          </Typography>
          {gate.code === 'wrong_password' ? (
            <Alert severity="error">That password isn’t right.</Alert>
          ) : null}
          {gate.code === 'too_many_attempts' ? (
            <Alert severity="warning">
              Too many attempts. Try again in{' '}
              {Math.max(1, Math.ceil((gate.retryAfter ?? 60) / 60))} minute(s).
            </Alert>
          ) : null}
          <TextField
            type="password"
            label="Room password"
            autoComplete="off"
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button
            type="submit"
            variant="contained"
            size="large"
            disabled={!password || pending}
          >
            Join room
          </Button>
          {gate.stale ? (
            <Alert
              severity="info"
              action={
                <Button color="inherit" size="small" onClick={claim}>
                  Claim
                </Button>
              }
            >
              This room has been unused for over {STALE_DAYS} days. If you’ve
              forgotten the password, you can claim it, which erases its data.
            </Alert>
          ) : null}
          <Typography align="center" variant="body2">
            <Link component={RouterLink} to="/">
              Choose a different room
            </Link>
          </Typography>
        </Stack>
      </form>
    </Container>
  );
}
