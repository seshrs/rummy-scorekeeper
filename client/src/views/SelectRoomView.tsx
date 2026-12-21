import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch } from '../app/store';
import CssBaseline from '@mui/material/CssBaseline';
import Container from '@mui/material/Container';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import Grid from '@mui/material/Grid';
import Typography from '@mui/material/Typography';
import { makeStyles } from '@mui/styles';
import { Navigate } from 'react-router-dom';
import { exitRoom } from '../app/Socket/emitters';
import {
  setRoomId,
  selectIsServerPending,
  selectRoomId,
  selectJoinGate,
} from '../features/room/roomSlice';

const useStyles = makeStyles((theme) => ({
  heroContent: {
    padding: theme.spacing(8, 0, 8),
  },
}));

export default function SelectRoomView() {
  const classes = useStyles();
  const dispatch = useDispatch<AppDispatch>();
  const [roomId, setRoomIdState] = React.useState('');
  const [error, setError] = React.useState(false);
  // Only follow the join into a room if it was requested from this page.
  const [submitted, setSubmitted] = React.useState(false);

  // Arriving at the home page leaves any room we were in.
  React.useEffect(() => {
    exitRoom();
  }, []);
  const isServerPending = useSelector(selectIsServerPending);
  // This is the roomId saved in server and is the source of truth for navigation
  const savedRoomId = useSelector(selectRoomId);
  // A password-protected room is entered through its own page's password prompt.
  const needsPassword = useSelector(selectJoinGate) != null;

  const onSubmit = () => {
    if (!roomId || !roomId.trim()) {
      setError(true);
    } else {
      setError(false);
      setSubmitted(true);
      dispatch(setRoomId({ roomId }));
    }
  };
  const validate = (input: string) => {
    if (!input || !input.trim()) {
      setError(true);
    } else {
      setError(false);
    }
  };

  const button = isServerPending ? (
    <Button variant="contained" color="primary" size="large" disabled>
      Joining room...
    </Button>
  ) : (
    <Button
      variant="contained"
      color="primary"
      size="large"
      onClick={() => onSubmit()}
      disabled={roomId.length === 0}
    >
      Join room
    </Button>
  );
  return (
    <>
      {submitted && (savedRoomId || needsPassword) && (
        <Navigate to={`room/${savedRoomId ?? roomId}`} />
      )}
      <CssBaseline />
      <main>
        <Container maxWidth="lg" className={classes.heroContent}>
          <Typography
            component="h1"
            variant="h2"
            align="center"
            color="textPrimary"
            gutterBottom
          >
            Scorekeeper
          </Typography>
          <Typography
            variant="h5"
            align="center"
            color="textSecondary"
            component="p"
          >
            Enter your room ID
          </Typography>
        </Container>

        <Container maxWidth="lg">
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              onSubmit();
            }}
          >
            <Grid
              container
              spacing={3}
              direction="column"
              justifyContent="center"
              alignItems="center"
            >
              <Grid item>
                <TextField
                  value={roomId}
                  onChange={(e) => setRoomIdState(e.target.value)}
                  label="Room ID"
                  variant="outlined"
                  required
                  onBlur={(e) => validate(e.target.value)}
                  error={error}
                />
              </Grid>
              <Grid item>{button}</Grid>
            </Grid>
          </form>
        </Container>
      </main>
    </>
  );
}
