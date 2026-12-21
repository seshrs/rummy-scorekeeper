import React from 'react';
import { useSelector, useDispatch } from 'react-redux';
import CssBaseline from '@mui/material/CssBaseline';
import AppBar from '@mui/material/AppBar';
import Button from '@mui/material/Button';
import Toolbar from '@mui/material/Toolbar';
import Box from '@mui/material/Box';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import { makeStyles } from '@mui/styles';

import {
  startGame,
  selectConfig,
  selectGameHasBegun,
} from '../features/game/gameSlice';
import LedgerInput from '../features/ledger/LedgerInput';
import SettingsDialog from '../features/settings/SettingsDialog';
import AppBarTitle from './AppBarTitle';
import { confirmNewGame } from '../features/settings/newGame';
import BeginGameView from '../features/begin_game/BeginGame';
import GameRoundInput from '../features/game/GameRoundInput';
import GameScores from '../features/scores/GameScores';
import StatsView from '../features/stats/StatsView';

const useStyles = makeStyles((theme) => ({
  '@global': {
    ul: {
      margin: 0,
      padding: 0,
      listStyle: 'none',
    },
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

export default function GameView() {
  const classes = useStyles();
  const dispatch = useDispatch();
  const [tab, setTab] = React.useState<TabKey>('play');
  const [settingsOpen, setSettingsOpen] = React.useState(false);

  const gameHasBegun = useSelector(selectGameHasBegun);
  const cfg = useSelector(selectConfig);

  // Before a game starts there is no Scores tab. Fall back to the first tab
  // if the one we were on disappears (e.g. after "New game").
  const tabKeys: TabKey[] = gameHasBegun
    ? ['play', 'scores', 'stats']
    : ['play', 'stats'];
  const activeTab = tabKeys.includes(tab) ? tab : 'play';

  React.useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [activeTab]);

  const handleChangeTabs = (event: React.SyntheticEvent, value: TabKey) => {
    setTab(value);
  };

  const playLabel = !gameHasBegun
    ? 'Setup'
    : cfg.entryMode === 'ledger'
      ? 'Score Input'
      : 'Round Input';
  const tabs = (
    <Tabs
      variant="fullWidth"
      value={activeTab}
      onChange={handleChangeTabs}
      aria-label="nav tabs"
    >
      <LinkTab label={playLabel} value="play" href="#" {...a11yProps('play')} />
      {gameHasBegun ? (
        <LinkTab
          label="Scores"
          value="scores"
          href="#"
          {...a11yProps('scores')}
        />
      ) : null}
      <LinkTab label="Stats" value="stats" href="#" {...a11yProps('stats')} />
    </Tabs>
  );

  let mainComponent;
  if (activeTab === 'stats') {
    mainComponent = (
      <TabPanel value={activeTab} index="stats">
        <StatsView />
      </TabPanel>
    );
  } else if (!gameHasBegun) {
    mainComponent = (
      <BeginGameView
        onBeginGame={(names, config, links) =>
          dispatch(startGame({ names, config, links }))
        }
      />
    );
  } else {
    mainComponent = (
      <>
        <TabPanel value={activeTab} index="play">
          {cfg.entryMode === 'ledger' ? <LedgerInput /> : <GameRoundInput />}
        </TabPanel>
        <TabPanel value={activeTab} index="scores">
          <GameScores />
        </TabPanel>
      </>
    );
  }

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
          <AppBarTitle
            title={gameHasBegun ? cfg.name : 'Scorekeeper'}
            onChangeGame={
              gameHasBegun ? () => confirmNewGame(dispatch) : undefined
            }
          />
          {tabs}
          {gameHasBegun ? (
            <Button
              color="primary"
              variant="outlined"
              className={classes.link}
              onClick={() => setSettingsOpen(true)}
            >
              Settings
            </Button>
          ) : null}
        </Toolbar>
      </AppBar>

      {mainComponent}
      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
    </>
  );
}

type TabKey = 'play' | 'scores' | 'stats';

function TabPanel(props: {
  children?: React.ReactNode;
  index: TabKey;
  value: TabKey;
}) {
  const { children, value, index, ...other } = props;

  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`nav-tabpanel-${index}`}
      aria-labelledby={`nav-tab-${index}`}
      {...other}
    >
      {value === index && <Box p={3}>{children}</Box>}
    </div>
  );
}

function a11yProps(index: string) {
  return {
    id: `nav-tab-${index}`,
    'aria-controls': `nav-tabpanel-${index}`,
  };
}

function LinkTab(props: { label?: string; href?: string; value?: string }) {
  return (
    <Tab
      component="a"
      onClick={(event: React.MouseEvent<HTMLAnchorElement, MouseEvent>) => {
        event.preventDefault();
      }}
      {...props}
    />
  );
}
