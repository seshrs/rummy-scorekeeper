import React from 'react';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Grid from '@mui/material/Grid';
import Typography from '@mui/material/Typography';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Alert from '@mui/material/Alert';
import Container from '@mui/material/Container';
import Icon from '@mui/material/Icon';
import Add from '@mui/icons-material/Add';
import Accordion from '@mui/material/Accordion';
import AccordionSummary from '@mui/material/AccordionSummary';
import AccordionDetails from '@mui/material/AccordionDetails';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import ExpandMore from '@mui/icons-material/ExpandMore';
import { useSelector } from 'react-redux';
import { roomAction } from '../../app/Socket/emitters';
import { selectRoomData } from '../room/roomSlice';
import { errorMessage } from '../stats/messages';
import type { RosterLink } from '../game/gameSlice';
import ListSubheader from '@mui/material/ListSubheader';
import ConfigSharing from './ConfigSharing';
import { parseGameConfig } from '../game/configFile';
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
  /** The roster player this entry counts toward (individual games). */
  rosterId?: number;
  /** Roster players making up this team (team games). */
  members?: number[];
};

type PropsType = {
  onBeginGame: (
    playerNames: Array<string>,
    config: GameConfig,
    links: Array<RosterLink>,
  ) => void;
};

let nextPlayerId = 0;

const ROOM_PRESET_PREFIX = 'room:';

export default function BeginGame(props: PropsType) {
  const classes = useStyles();
  const [players, setPlayers] = React.useState<Array<Player>>([]);
  // Start from the last game's setup (a custom one survives between games).
  const [config, setConfig] = React.useState<GameConfig>(() => {
    const last = cloneConfig(loadLastConfig() ?? RUMMY_21_CONFIG);
    // Saved-game ids belong to one room, so don't carry them to another.
    return last.presetId.startsWith(ROOM_PRESET_PREFIX)
      ? { ...last, presetId: 'custom' }
      : last;
  });
  const roomData = useSelector(selectRoomData);
  const roster = (roomData?.roster ?? []).filter((p) => !p.archived);
  const [newRosterName, setNewRosterName] = React.useState('');
  const [rosterError, setRosterError] = React.useState<string | null>(null);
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

  // Game rules the scorekeeper saved in this room (parsed, as they are untrusted).
  const roomGames = (roomData?.presets ?? []).flatMap((saved) => {
    const parsed = parseGameConfig(saved.config);
    return parsed.ok
      ? [
          {
            saved,
            config: {
              ...parsed.config,
              presetId: `${ROOM_PRESET_PREFIX}${saved.id}`,
            },
          },
        ]
      : [];
  });
  const currentRoomGame = roomGames.find(
    (g) => g.config.presetId === config.presetId,
  );

  const choosePreset = (id: string) => {
    const roomGame = roomGames.find((g) => g.config.presetId === id);
    if (roomGame) {
      setConfig(cloneConfig(roomGame.config));
      return;
    }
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

  const nicknameNote = (player: Player) => {
    const linkedName = roster.find((r) => r.id === player.rosterId)?.name;
    return linkedName && linkedName !== player.name
      ? `Stats: ${linkedName}`
      : undefined;
  };
  const togglePlayer = (rosterPlayer: RosterPlayer) => {
    const index = players.findIndex((p) => p.rosterId === rosterPlayer.id);
    if (index >= 0) {
      removePlayer(index);
    } else {
      setPlayers([
        ...players,
        {
          name: rosterPlayer.name,
          id: nextPlayerId++,
          rosterId: rosterPlayer.id,
        },
      ]);
    }
  };
  const setMembers = (index: number, members: number[]) => {
    const newPlayers = [...players];
    newPlayers[index] = { ...players[index], members };
    setPlayers(newPlayers);
  };
  const addToRoster = async () => {
    const result = await roomAction('roster:add', { name: newRosterName });
    if (!result.ok) {
      setRosterError(errorMessage(result.error));
      return;
    }
    setRosterError(null);
    const name = newRosterName.trim().replace(/\s+/g, ' ');
    setNewRosterName('');
    // Pick them for this game straight away (individual games only).
    if (!isTeams) {
      setPlayers((current) => [
        ...current,
        { name, id: nextPlayerId++, rosterId: result.id as number },
      ]);
    }
  };

  const onBeginGame = () => {
    // A saved game deleted in the meantime counts as a custom game.
    const finalConfig =
      config.presetId.startsWith(ROOM_PRESET_PREFIX) && !currentRoomGame
        ? { ...config, presetId: 'custom' }
        : config;
    saveLastConfig(finalConfig);
    props.onBeginGame(
      players.map((player) => player.name),
      finalConfig,
      players.map((player) => ({
        rosterId: isTeams ? undefined : player.rosterId,
        members: isTeams ? player.members : undefined,
      })),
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
            PRESETS.some((p) => p.id === config.presetId) || currentRoomGame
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
          {roomGames.length
            ? [
                <ListSubheader key="saved-header">
                  Saved in this room
                </ListSubheader>,
                ...roomGames.map(({ saved, config: c }) => (
                  <MenuItem key={c.presetId} value={c.presetId}>
                    {saved.name}
                  </MenuItem>
                )),
                <ListSubheader key="builtin-header">Games</ListSubheader>,
              ]
            : null}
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
            <ConfigSharing
              config={config}
              savedPreset={currentRoomGame?.saved}
              onImport={editConfig}
              onSaved={(id) =>
                setConfig({ ...config, presetId: `${ROOM_PRESET_PREFIX}${id}` })
              }
              onDeleted={() => editConfig(config)}
            />
          </AccordionDetails>
        </Accordion>
      </Container>

      <Container maxWidth="md" sx={{ mb: 4 }}>
        <Typography component="h2" variant="h6">
          Room players
        </Typography>
        <Typography variant="body2" color="textSecondary" sx={{ mb: 1 }}>
          {isTeams
            ? 'Add people to the room to track their results, then choose who is on each team.'
            : 'Pick who is playing to track wins and scores in this room’s stats. Or add guests below.'}
        </Typography>
        {rosterError ? (
          <Alert
            severity="error"
            sx={{ mb: 1 }}
            onClose={() => setRosterError(null)}
          >
            {rosterError}
          </Alert>
        ) : null}
        {!isTeams && roster.length ? (
          <Stack
            direction="row"
            spacing={1}
            flexWrap="wrap"
            useFlexGap
            sx={{ mb: 1 }}
          >
            {roster.map((p) => {
              const picked = players.some((x) => x.rosterId === p.id);
              return (
                <Chip
                  key={p.id}
                  label={p.name}
                  color={picked ? 'primary' : 'default'}
                  variant={picked ? 'filled' : 'outlined'}
                  onClick={() => togglePlayer(p)}
                  aria-pressed={picked}
                />
              );
            })}
          </Stack>
        ) : null}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (newRosterName.trim()) addToRoster();
          }}
        >
          <Stack direction="row" spacing={1}>
            <TextField
              size="small"
              label="Add to room"
              value={newRosterName}
              onChange={(e) => setNewRosterName(e.target.value)}
            />
            <Button
              type="submit"
              variant="outlined"
              disabled={!newRosterName.trim()}
            >
              Add
            </Button>
          </Stack>
        </form>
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
                linked={player.rosterId != null}
                caption={nicknameNote(player)}
                onChange={(newName) => setPlayerName(index, newName)}
                onRemove={() => removePlayer(index)}
              />
              {isTeams && roster.length ? (
                <TextField
                  select
                  fullWidth
                  size="small"
                  label="Members (for stats)"
                  sx={{ mt: 1 }}
                  SelectProps={{ multiple: true }}
                  value={player.members ?? []}
                  onChange={(e) =>
                    setMembers(index, e.target.value as unknown as number[])
                  }
                >
                  {roster.map((p) => (
                    <MenuItem key={p.id} value={p.id}>
                      {p.name}
                    </MenuItem>
                  ))}
                </TextField>
              ) : null}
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
