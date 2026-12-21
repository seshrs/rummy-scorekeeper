import React from 'react';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Grid from '@mui/material/Grid';
import Typography from '@mui/material/Typography';
import Container from '@mui/material/Container';
import Icon from '@mui/material/Icon';
import Add from '@mui/icons-material/Add';
import Accordion from '@mui/material/Accordion';
import AccordionSummary from '@mui/material/AccordionSummary';
import AccordionDetails from '@mui/material/AccordionDetails';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import ExpandMore from '@mui/icons-material/ExpandMore';
import PlayerCard from './PlayerCard';
import GameConfigForm from './GameConfigForm';
import useStyles from './styles';
import { PRESETS, cloneConfig, getPreset } from '../game/presets';
import { describeRules, validateConfig } from '../game/config';
import { RUMMY_21_CONFIG } from '../game/config';
import { loadLastConfig, saveLastConfig } from '../../utils/Persist';

type Player = {
  name: string;
  id: number;
};

type PropsType = {
  onBeginGame: (playerNames: Array<string>, config: GameConfig) => void;
};

let nextPlayerId = 0;

export default function BeginGame(props: PropsType) {
  const classes = useStyles();
  const [players, setPlayers] = React.useState<Array<Player>>([]);
  // Start from the last game's setup (a custom one survives between games).
  const [config, setConfig] = React.useState<GameConfig>(() =>
    cloneConfig(loadLastConfig() ?? RUMMY_21_CONFIG),
  );
  const isTeams = config.teams.enabled;
  const unit = isTeams ? 'Team' : 'Player';
  const configErrors = validateConfig(config);
  const { minPlayers, maxPlayers } = config.round;
  const countProblem =
    players.length < Math.max(minPlayers, 1)
      ? `Add at least ${Math.max(minPlayers, 1)} ${unit.toLowerCase()}${minPlayers === 1 ? '' : 's'}.`
      : maxPlayers != null && players.length > maxPlayers
        ? `This game allows at most ${maxPlayers} ${unit.toLowerCase()}s.`
        : null;
  const problem = configErrors[0] ?? countProblem;

  const choosePreset = (id: string) => {
    const preset = getPreset(id);
    if (preset) setConfig(cloneConfig(preset.config));
  };
  const editConfig = (edited: GameConfig) =>
    setConfig({ ...edited, presetId: 'custom' });

  const addPlayer = () =>
    setPlayers([
      ...players,
      { name: `${unit} ${players.length + 1}`, id: nextPlayerId++ },
    ]); // TODO: Replace the default player name with a random generator
  const removePlayer = (index: number) => {
    const newPlayers = [...players];
    newPlayers.splice(index, 1);
    setPlayers(newPlayers);
  };
  const setPlayerName = (index: number, newName: string) => {
    const newPlayers = [...players];
    newPlayers[index] = { ...players[index], name: newName };
    setPlayers(newPlayers);
  };

  const onBeginGame = () => {
    saveLastConfig(config);
    props.onBeginGame(
      players.map((player) => player.name),
      config,
    );
  };

  return (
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
          Choose a game, add {isTeams ? 'teams' : 'players'}, and begin.
        </Typography>
      </Container>

      <Container maxWidth="md" sx={{ mb: 4 }}>
        <TextField
          select
          fullWidth
          label="Game"
          value={
            PRESETS.some((p) => p.id === config.presetId)
              ? config.presetId
              : 'custom'
          }
          onChange={(e) =>
            e.target.value === 'custom'
              ? editConfig(config)
              : choosePreset(e.target.value)
          }
          helperText={describeRules(config)}
        >
          {PRESETS.map((preset) => (
            <MenuItem key={preset.id} value={preset.id}>
              {preset.label}
            </MenuItem>
          ))}
          <MenuItem value="custom">Custom (keep current settings)</MenuItem>
        </TextField>
        <Accordion sx={{ mt: 2 }} disableGutters>
          <AccordionSummary expandIcon={<ExpandMore />}>
            <Typography>Advanced settings</Typography>
          </AccordionSummary>
          <AccordionDetails>
            <GameConfigForm config={config} onChange={editConfig} />
          </AccordionDetails>
        </Accordion>
      </Container>

      <Container maxWidth="lg">
        <Grid
          container
          justifyContent="center"
          spacing={5}
          alignItems="center"
          className={classes.playerGrid}
        >
          {players.map((player, index) => (
            <Grid item key={player.id}>
              <PlayerCard
                name={player.name}
                unit={unit}
                onChange={(newName) => setPlayerName(index, newName)}
                onRemove={() => removePlayer(index)}
              />
            </Grid>
          ))}

          <Grid item key="Add Player">
            <Card
              elevation={0}
              className={classes.cardAddPlayer}
              onClick={addPlayer}
            >
              <CardContent>
                <div className={classes.cardPlayer}>
                  <Typography component="h2" variant="h4" color="textPrimary">
                    <Icon>
                      <Add />
                    </Icon>{' '}
                    Add {unit}
                  </Typography>
                </div>
              </CardContent>
            </Card>
          </Grid>
        </Grid>

        <Grid container spacing={5} justifyContent="center" alignItems="center">
          <Grid item>
            <Button
              variant="contained"
              color="primary"
              size="large"
              onClick={onBeginGame}
              disabled={problem != null}
            >
              Begin game
            </Button>
          </Grid>
          {problem ? (
            <Grid item xs={12}>
              <Typography align="center" color="textSecondary">
                {problem}
              </Typography>
            </Grid>
          ) : null}
        </Grid>
      </Container>
    </main>
  );
}
