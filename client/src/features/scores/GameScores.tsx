import React from 'react';
import Grid from '@mui/material/Grid';
import Typography from '@mui/material/Typography';
import Container from '@mui/material/Container';
import { makeStyles } from '@mui/styles';
import { useSelector } from 'react-redux';

import Leaderboard from './Leaderboard';
import Scoreboard from './Scoreboard';
import LedgerHistory from '../ledger/LedgerHistory';
import { selectConfig } from '../game/gameSlice';
import { describeRules } from '../game/config';

const useStyles = makeStyles((theme) => ({
  heroContent: {
    padding: theme.spacing(4, 0, 6),
  },
  playerGrid: {
    marginBottom: theme.spacing(2),
  },
}));

export default function Scores() {
  const classes = useStyles();
  const cfg = useSelector(selectConfig);

  return (
    <Container maxWidth="lg" className={classes.heroContent}>
      <Typography
        component="h1"
        variant="h2"
        align="center"
        color="textPrimary"
        gutterBottom
      >
        Scores
      </Typography>
      <Typography align="center" color="textSecondary" sx={{ mb: 3 }}>
        {cfg.name} · {describeRules(cfg)}
      </Typography>

      <Grid
        container
        className={classes.playerGrid}
        justifyContent="center"
        spacing={5}
        alignItems="flex-start"
      >
        <Grid item xs={12} md={8}>
          {cfg.entryMode === 'ledger' ? <LedgerHistory /> : <Scoreboard />}
        </Grid>
        <Grid item xs={12} md={4}>
          <Leaderboard />
        </Grid>
      </Grid>
    </Container>
  );
}
