import React from 'react';
import { useSelector, useDispatch } from 'react-redux';
import type { AppDispatch } from '../app/store';
import CssBaseline from '@mui/material/CssBaseline';
import AppBar from '@mui/material/AppBar';
import Toolbar from '@mui/material/Toolbar';
import Container from '@mui/material/Container';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { makeStyles } from '@mui/styles';

import GameScores from '../features/scores/GameScores';
import StatsView from '../features/stats/StatsView';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import { selectRoomData } from '../features/room/roomSlice';
import { selectConfig, selectHasScores } from '../features/game/gameSlice';
import { setRoleToScorekeeper } from '../features/room/roomSlice';
import Cmd from '../utils/Cmd';
import AppBarTitle from './AppBarTitle';

const useStyles = makeStyles((theme) => ({
  heroContent: {
    padding: theme.spacing(8, 0, 4),
  },
  appBar: {
    borderBottom: `1px solid ${theme.palette.divider}`,
  },
  toolbar: {
    flexWrap: 'wrap',
  },
  toolbarTitle: {
    flexGrow: 1,
  },
  link: {
    margin: theme.spacing(1, 1.5),
  },
}));

export default function ViewerView() {
  const classes = useStyles();
  const dispatch = useDispatch<AppDispatch>();
  const areScoresAvailable = useSelector(selectHasScores);
  const cfg = useSelector(selectConfig);
  const hasStats = useSelector(selectRoomData)?.persistent ?? false;
  const [tab, setTab] = React.useState<'scores' | 'stats'>('scores');
  const activeTab = hasStats ? tab : 'scores';

  return (
    <>
      <CssBaseline />
      <AppBar
        position="sticky"
        color="default"
        elevation={0}
        className={classes.appBar}
      >
        <Toolbar className={classes.toolbar}>
          <AppBarTitle title={areScoresAvailable ? cfg.name : 'Scorekeeper'} />
          {hasStats ? (
            <Tabs
              value={activeTab}
              onChange={(e, value) => setTab(value)}
              aria-label="nav tabs"
            >
              <Tab label="Scores" value="scores" />
              <Tab label="Stats" value="stats" />
            </Tabs>
          ) : null}
          <Button
            color="secondary"
            variant="contained"
            className={classes.link}
            onClick={() =>
              Cmd.openModal({
                title: 'Take over the room?',
                description:
                  'If you take over the room, you can enter scores for the room. The current scorekeeper will be downgraded into a "viewer".',
                cancelText: 'Cancel',
                okText: 'Become scorekeeper',
                onOk: () => dispatch(setRoleToScorekeeper()),
              })
            }
          >
            Take Over
          </Button>
        </Toolbar>
      </AppBar>
      <main>
        {activeTab === 'stats' ? <StatsView /> : null}
        {activeTab === 'stats' ? null : areScoresAvailable ? null : (
          <Container maxWidth="lg" className={classes.heroContent}>
            <Typography
              component="p"
              variant="h5"
              align="center"
              color="textSecondary"
              gutterBottom
            >
              Waiting for scores...
            </Typography>
          </Container>
        )}

        {activeTab === 'scores' && areScoresAvailable ? <GameScores /> : null}
      </main>
    </>
  );
}
