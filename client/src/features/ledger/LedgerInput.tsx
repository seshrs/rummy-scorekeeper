import React from 'react';
import { useSelector, useDispatch } from 'react-redux';
import Badge from '@mui/material/Badge';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Container from '@mui/material/Container';
import Grid from '@mui/material/Grid';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import green from '@mui/material/colors/green';

import {
  addLedgerEntry,
  deleteLedgerEntry,
  resetGame,
  selectConfig,
  selectCurrentDealerIndex,
  selectIsEnded,
  selectIsGameOver,
  selectLedger,
  selectPlayers,
  setGameEnded,
} from '../game/gameSlice';
import { leaders } from '../scores/engine';
import { describeRules } from '../game/config';
import { selectClientRole } from '../room/roomSlice';
import Cmd from '../../utils/Cmd';

/** Score entry for ledger games: players add (or subtract) points on their turn. */
export default function LedgerInput() {
  const dispatch = useDispatch();
  const cfg = useSelector(selectConfig);
  const players = useSelector(selectPlayers);
  const ledger = useSelector(selectLedger);
  const turnIndex = useSelector(selectCurrentDealerIndex);
  const isGameOver = useSelector(selectIsGameOver);
  const isEnded = useSelector(selectIsEnded);
  const isScorekeeper = useSelector(selectClientRole) === 'scorekeeper';
  const winners = isGameOver ? leaders(players, cfg) : [];

  return (
    <Container maxWidth="lg" component="main" sx={{ py: 4 }}>
      <Typography
        component="h1"
        variant="h3"
        align="center"
        color="textPrimary"
        gutterBottom
      >
        {cfg.name}
      </Typography>
      <Typography align="center" color="textSecondary" sx={{ mb: 4 }}>
        {describeRules(cfg)}
      </Typography>

      <Grid container justifyContent="center" spacing={4} sx={{ mb: 3 }}>
        {players.map((player, i) => (
          <Grid item key={player.id}>
            <LedgerPlayerCard
              player={player}
              isTurn={!!cfg.ledger?.turnOrder && !isGameOver && i === turnIndex}
              isWinner={winners.includes(player)}
              disabled={isGameOver}
            />
          </Grid>
        ))}
      </Grid>

      <Grid container justifyContent="center" spacing={2}>
        <Grid item>
          <Button
            variant="outlined"
            disabled={ledger.length === 0}
            onClick={() => dispatch(deleteLedgerEntry(undefined))}
          >
            Undo last entry
          </Button>
        </Grid>
        {isScorekeeper && isGameOver ? (
          <Grid item>
            <Button variant="contained" onClick={() => dispatch(resetGame())}>
              New game
            </Button>
          </Grid>
        ) : null}
        {isScorekeeper ? (
          <Grid item>
            {isEnded ? (
              <Button
                variant="outlined"
                color="secondary"
                onClick={() => dispatch(setGameEnded(false))}
              >
                Resume game
              </Button>
            ) : !isGameOver ? (
              <Button
                variant="outlined"
                color="secondary"
                onClick={() =>
                  Cmd.openModal({
                    title: 'End the game?',
                    description:
                      'The current leader wins. You can resume the game afterwards.',
                    cancelText: 'Cancel',
                    okText: 'End game',
                    onOk: () => dispatch(setGameEnded(true)),
                  })
                }
              >
                End game
              </Button>
            ) : null}
          </Grid>
        ) : null}
      </Grid>
    </Container>
  );
}

function LedgerPlayerCard(props: {
  player: PlayerType;
  isTurn: boolean;
  isWinner: boolean;
  disabled: boolean;
}) {
  const { player, isTurn, isWinner, disabled } = props;
  const dispatch = useDispatch();
  const cfg = useSelector(selectConfig);
  const [value, setValue] = React.useState('');

  const countdown = !!cfg.ledger?.countdown;
  const parsed = parseInt(value, 10);
  const invalid =
    value !== '' &&
    (Number.isNaN(parsed) || (!cfg.round.allowNegativePoints && parsed < 0));

  const add = (amount: number) => {
    if (amount === 0) return;
    dispatch(
      addLedgerEntry({
        playerId: player.id,
        delta: countdown ? -amount : amount,
      }),
    );
  };
  const submit = () => {
    if (value === '' || invalid) return;
    add(parsed);
    setValue('');
  };

  const card = (
    <Card
      sx={{
        minWidth: 240,
        backgroundColor: isWinner ? green[50] : undefined,
      }}
    >
      <CardContent sx={{ textAlign: 'center' }}>
        <Typography component="h2" variant="h5" color="textPrimary">
          {player.name}
        </Typography>
        <Typography variant="h3" component="p" sx={{ my: 1 }}>
          {player.totalScore}
        </Typography>
        {isWinner ? (
          <Typography color="textSecondary">
            Winner!{' '}
            <span role="img" aria-label="Hooray!">
              🎉
            </span>
          </Typography>
        ) : null}
        {!disabled ? (
          <>
            {cfg.ledger?.quickDeltas?.length ? (
              <Grid
                container
                spacing={1}
                justifyContent="center"
                sx={{ mb: 1 }}
              >
                {cfg.ledger.quickDeltas.map((amount) => (
                  <Grid item key={amount}>
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => add(amount)}
                      aria-label={`${countdown ? 'subtract' : 'add'} ${amount} for ${player.name}`}
                    >
                      {countdown ? '−' : '+'}
                      {amount}
                    </Button>
                  </Grid>
                ))}
              </Grid>
            ) : null}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <Grid container spacing={1} alignItems="center" wrap="nowrap">
                <Grid item xs>
                  <TextField
                    size="small"
                    fullWidth
                    label={countdown ? 'Score thrown' : 'Points'}
                    type="number"
                    value={value}
                    error={invalid}
                    inputProps={{
                      min: cfg.round.allowNegativePoints ? undefined : 0,
                      inputMode: cfg.round.allowNegativePoints
                        ? undefined
                        : 'numeric',
                    }}
                    onChange={(e) => setValue(e.target.value)}
                  />
                </Grid>
                <Grid item>
                  <Button
                    type="submit"
                    variant="contained"
                    disabled={value === '' || invalid}
                  >
                    {countdown ? 'Subtract' : 'Add'}
                  </Button>
                </Grid>
              </Grid>
            </form>
          </>
        ) : null}
      </CardContent>
    </Card>
  );

  return isTurn ? (
    <Badge badgeContent="Turn" color="primary">
      {card}
    </Badge>
  ) : (
    card
  );
}
