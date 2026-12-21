import React from 'react';
import { useSelector, useDispatch } from 'react-redux';
import Grid from '@mui/material/Grid';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Container from '@mui/material/Container';
import { makeStyles } from '@mui/styles';

import TextField from '@mui/material/TextField';
import {
  startNextRound,
  setClaimsForCurrentRound,
  setGameEnded,
  resetGame,
  selectCanCompleteRound,
  selectCurrentRoundOver,
  selectConfig,
  selectCurrentRoundClaims,
  selectPlayers,
  selectRound,
  selectCurrentDealerIndex,
  selectIsGameOver,
  selectIsEnded,
  selectUsesWinnerFlow,
} from './gameSlice';
import GameInputPlayerCard from './GameInputPlayerCard';
import { leaders } from '../scores/engine';
import { selectClientRole } from '../room/roomSlice';
import Cmd from '../../utils/Cmd';

const useStyles = makeStyles((theme) => ({
  heroContent: {
    padding: theme.spacing(4, 0, 6),
  },
  playerGrid: {
    marginBottom: theme.spacing(2),
  },
}));

export default function GameRoundInput() {
  const classes = useStyles();
  const round = useSelector(selectRound);
  const players = useSelector(selectPlayers);
  const cfg = useSelector(selectConfig);
  const winnerFlow = useSelector(selectUsesWinnerFlow);
  const isGameOver = useSelector(selectIsGameOver);
  const isEnded = useSelector(selectIsEnded);
  const canCompleteRound = useSelector(selectCanCompleteRound);
  const isRoundOver = useSelector(selectCurrentRoundOver);
  const claims = useSelector(selectCurrentRoundClaims);
  const isScorekeeper = useSelector(selectClientRole) === 'scorekeeper';
  const winners = isGameOver ? leaders(players, cfg) : [];
  const currentDealerIndex = useSelector(selectCurrentDealerIndex);
  const dispatch = useDispatch();

  const playerCards = players.map((player, i) => (
    <Grid item key={player.id}>
      <GameInputPlayerCard
        player={player}
        isDealer={cfg.showDealer && i === currentDealerIndex}
        isGameOver={isGameOver}
        isWinner={winners.includes(player)}
      />
    </Grid>
  ));

  return (
    <Container maxWidth="lg" className={classes.heroContent} component="main">
      <Typography
        component="h1"
        variant="h2"
        align="center"
        color="textPrimary"
        gutterBottom
      >
        Round {round}
      </Typography>

      <Grid
        container
        className={classes.playerGrid}
        justifyContent="center"
        spacing={5}
        alignItems="center"
      >
        {playerCards}
      </Grid>

      {cfg.claims.enabled && !winnerFlow && !isGameOver ? (
        <Grid container justifyContent="center" spacing={0} sx={{ mb: 2 }}>
          <TextField
            label={cfg.claims.label ?? 'Claims'}
            variant="outlined"
            type="number"
            value={claims}
            inputProps={{ min: 0, step: cfg.claims.step }}
            onChange={(e) =>
              dispatch(setClaimsForCurrentRound(parseInt(e.target.value, 10)))
            }
            onFocus={(e) => e.target.select()}
          />
        </Grid>
      ) : null}

      <Grid container justifyContent="center" spacing={2} alignItems="center">
        {!isGameOver && (!winnerFlow || isRoundOver) ? (
          <Grid item>
            <Button
              variant="contained"
              color="primary"
              disabled={!canCompleteRound}
              onClick={() => dispatch(startNextRound())}
            >
              Complete round
            </Button>
          </Grid>
        ) : null}
        {isScorekeeper && isGameOver ? (
          <Grid item>
            <Button variant="contained" onClick={() => dispatch(resetGame())}>
              New game
            </Button>
          </Grid>
        ) : null}
        {isScorekeeper && !cfg.elimination.enabled ? (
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
                      'The current leader wins. Scores for the round in progress are not counted. You can resume the game afterwards.',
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
