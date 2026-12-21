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
  const [tabValue, setTabValue] = React.useState(0);
  const [settingsOpen, setSettingsOpen] = React.useState(false);

  React.useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [tabValue]);

  const gameHasBegun = useSelector(selectGameHasBegun);
  const cfg = useSelector(selectConfig);

  const handleChangeTabs = (
    event: React.SyntheticEvent,
    newTabValue: number,
  ) => {
    setTabValue(newTabValue);
  };

  // Show tabs only if the game has begun
  const tabs = gameHasBegun ? (
    <Tabs
      variant="fullWidth"
      value={tabValue}
      onChange={handleChangeTabs}
      aria-label="nav tabs"
    >
      <LinkTab
        label={cfg.entryMode === 'ledger' ? 'Score Input' : 'Round Input'}
        href="#"
        {...a11yProps(0)}
      />
      <LinkTab label="Scores" href="#" {...a11yProps(1)} />
    </Tabs>
  ) : null;

  const mainComponent = gameHasBegun ? (
    <>
      <TabPanel value={tabValue} index={0}>
        {cfg.entryMode === 'ledger' ? <LedgerInput /> : <GameRoundInput />}
      </TabPanel>
      <TabPanel value={tabValue} index={1}>
        <GameScores />
      </TabPanel>
    </>
  ) : (
    <BeginGameView
      onBeginGame={(names, config) => dispatch(startGame({ names, config }))}
    />
  );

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

function TabPanel(props: {
  children?: React.ReactNode;
  index: any;
  value: any;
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

function a11yProps(index: any) {
  return {
    id: `nav-tab-${index}`,
    'aria-controls': `nav-tabpanel-${index}`,
  };
}

function LinkTab(props: { label?: string; href?: string }) {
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
