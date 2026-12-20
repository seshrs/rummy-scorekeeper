import React from 'react';
import Grid from '@mui/material/Grid';
import Typography from '@mui/material/Typography';
import Container from '@mui/material/Container';
import { makeStyles } from '@mui/styles';

import Leaderboard from './Leaderboard';
import Scoreboard from './Scoreboard';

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

      <Grid
        container
        className={classes.playerGrid}
        justifyContent="center"
        spacing={5}
        alignItems="flex-start"
      >
        <Grid item xs={12} md={8}>
          <Scoreboard />
        </Grid>
        <Grid item xs={12} md={4}>
          <Leaderboard />
        </Grid>
      </Grid>
    </Container>
  );
}
