import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Container from '@mui/material/Container';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import type { AppDispatch } from '../../app/store';
import { roomAction, setRoomPassword } from '../../app/Socket/emitters';
import Cmd from '../../utils/Cmd';
import {
  selectClientRole,
  selectRoomData,
  selectRoomId,
  setRoomId,
} from '../room/roomSlice';
import PasswordDialog from './PasswordDialog';
import RecentGames from './RecentGames';
import RosterManager from './RosterManager';
import StatsTable from './StatsTable';
import { errorMessage, STALE_DAYS } from './messages';

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Box component="section" sx={{ mb: 4 }}>
      <Typography component="h2" variant="h5" gutterBottom>
        {title}
      </Typography>
      {children}
    </Box>
  );
}

/** Room statistics for everyone; roster, password and reset for the scorekeeper. */
export default function StatsView() {
  const dispatch = useDispatch<AppDispatch>();
  const data = useSelector(selectRoomData);
  const roomId = useSelector(selectRoomId);
  const isScorekeeper = useSelector(selectClientRole) === 'scorekeeper';
  const [passwordOpen, setPasswordOpen] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const stats = data?.stats;
  const hasPassword = !!data?.hasPassword;

  const removePassword = () =>
    Cmd.openModal({
      title: 'Remove the room password?',
      description: 'Anyone who knows the room name will be able to join.',
      cancelText: 'Cancel',
      okText: 'Remove password',
      onOk: async () => {
        const result = await setRoomPassword(null, false);
        setError(result.ok ? null : errorMessage(result.error));
      },
    });

  const resetStats = () =>
    Cmd.openModal({
      title: 'Reset statistics?',
      description:
        'This deletes the results of every finished game in this room. The roster stays. This cannot be undone.',
      cancelText: 'Cancel',
      okText: 'Reset statistics',
      onOk: async () => {
        const result = await roomAction('stats:reset');
        setError(result.ok ? null : errorMessage(result.error));
      },
    });

  const claimRoom = () =>
    Cmd.openModal({
      title: 'Claim this room?',
      description: `The scorekeeper has been away for over ${STALE_DAYS} days. Claiming the room permanently deletes its players, statistics and password, and makes you the scorekeeper. This cannot be undone.`,
      cancelText: 'Cancel',
      okText: 'Delete everything and claim',
      onOk: () => roomId && dispatch(setRoomId({ roomId, claim: true })),
    });

  return (
    <Container maxWidth="md">
      {error ? (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      ) : null}
      {data?.stale && !isScorekeeper ? (
        <Alert
          severity="info"
          sx={{ mb: 2 }}
          action={
            <Button color="inherit" size="small" onClick={claimRoom}>
              Claim room
            </Button>
          }
        >
          Nobody has scored in this room for over {STALE_DAYS} days, so anyone
          can claim it (which erases its statistics).
        </Alert>
      ) : null}

      <Section title="Statistics">
        {stats ? (
          <StatsTable stats={stats} />
        ) : (
          <Typography color="textSecondary">
            No statistics yet.{' '}
            {isScorekeeper
              ? 'Add players to the roster below, then pick them when you start a game.'
              : ''}
          </Typography>
        )}
      </Section>

      {stats && stats.recent.length ? (
        <Section title="Recent games">
          <RecentGames games={stats.recent} />
        </Section>
      ) : null}

      {isScorekeeper ? (
        <>
          <Divider sx={{ mb: 3 }} />
          <Section title="Roster">
            <Typography color="textSecondary" gutterBottom>
              Players in the roster can be picked when you start a game, and
              their results add up here. Different numbers of players per game
              are fine.
            </Typography>
            <RosterManager roster={data?.roster ?? []} />
          </Section>

          <Section title="Room settings">
            <Typography gutterBottom>
              Password: <strong>{hasPassword ? 'on' : 'off'}</strong>
              {hasPassword
                ? ' — people need it to join this room.'
                : ' — anyone who knows the room name can join.'}
            </Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Button variant="outlined" onClick={() => setPasswordOpen(true)}>
                {hasPassword ? 'Change password' : 'Set a password'}
              </Button>
              {hasPassword ? (
                <Button variant="outlined" onClick={removePassword}>
                  Remove password
                </Button>
              ) : null}
              <Button
                variant="outlined"
                color="secondary"
                disabled={!stats || stats.totalGames === 0}
                onClick={resetStats}
              >
                Reset statistics
              </Button>
            </Stack>
          </Section>
          <PasswordDialog
            open={passwordOpen}
            hasPassword={hasPassword}
            onClose={() => setPasswordOpen(false)}
          />
        </>
      ) : null}
    </Container>
  );
}
