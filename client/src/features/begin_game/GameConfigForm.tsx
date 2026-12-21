import React from 'react';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Delete from '@mui/icons-material/Delete';

type Props = {
  config: GameConfig;
  onChange: (config: GameConfig) => void;
  /** The scoring style cannot change once a game has started. */
  lockEntryMode?: boolean;
};

/** Parse a whole number from a text field; empty or invalid means undefined. */
function parseNum(value: string): number | undefined {
  const n = parseInt(value, 10);
  return Number.isNaN(n) ? undefined : n;
}

function Toggle(props: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <FormControlLabel
      label={props.label}
      control={
        <Switch
          checked={props.checked}
          onChange={(e) => props.onChange(e.target.checked)}
        />
      }
    />
  );
}

function NumberField(props: {
  label: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  min?: number;
}) {
  return (
    <TextField
      size="small"
      label={props.label}
      type="number"
      value={props.value ?? ''}
      inputProps={{ min: props.min }}
      onChange={(e) => props.onChange(parseNum(e.target.value))}
    />
  );
}

/** Editable rules for a game; every edit yields a complete new config. */
export default function GameConfigForm({
  config,
  onChange,
  lockEntryMode,
}: Props) {
  const set = (patch: Partial<GameConfig>) => onChange({ ...config, ...patch });
  const setRound = (patch: Partial<GameConfig['round']>) =>
    set({ round: { ...config.round, ...patch } });
  const setLedger = (patch: Partial<NonNullable<GameConfig['ledger']>>) =>
    set({ ledger: { ...config.ledger, ...patch } });
  const isLedger = config.entryMode === 'ledger';

  const setActions = (actions: RoundActionConfig[]) => set({ actions });
  const updateAction = (index: number, patch: Partial<RoundActionConfig>) =>
    setActions(
      config.actions.map((a, i) => (i === index ? { ...a, ...patch } : a)),
    );
  const addAction = () => {
    let n = config.actions.length + 1;
    while (config.actions.some((a) => a.id === `action${n}`)) n++;
    setActions([...config.actions, { id: `action${n}`, label: `Action ${n}` }]);
  };
  // Only one action may be the round's winner.
  const setWinner = (index: number, isWin: boolean) =>
    setActions(
      config.actions.map((a, i) => ({
        ...a,
        isWin: i === index ? isWin : false,
      })),
    );

  return (
    <Grid container spacing={2}>
      <Grid item xs={12} sm={6}>
        <TextField
          fullWidth
          size="small"
          label="Game name"
          value={config.name}
          onChange={(e) => set({ name: e.target.value })}
        />
      </Grid>
      <Grid item xs={12} sm={3}>
        <TextField
          select
          fullWidth
          size="small"
          label="Scoring"
          disabled={lockEntryMode}
          helperText={lockEntryMode ? 'Fixed once the game starts' : undefined}
          value={config.entryMode}
          onChange={(e) => {
            const entryMode = e.target.value as GameConfig['entryMode'];
            set({
              entryMode,
              round:
                entryMode === 'ledger'
                  ? { ...config.round, requireSingleWinner: false }
                  : config.round,
            });
          }}
        >
          <MenuItem value="rounds">By round</MenuItem>
          <MenuItem value="ledger">Running total (per turn)</MenuItem>
        </TextField>
      </Grid>
      <Grid item xs={12} sm={3}>
        <TextField
          select
          fullWidth
          size="small"
          label="Winner"
          value={config.direction}
          onChange={(e) =>
            set({ direction: e.target.value as ScoringDirection })
          }
        >
          <MenuItem value="highestWins">Highest score</MenuItem>
          <MenuItem value="lowestWins">Lowest score</MenuItem>
        </TextField>
      </Grid>

      <Grid item xs={12}>
        <Divider />
      </Grid>

      <Grid item xs={12} sm={4}>
        <NumberField
          label="Starting score"
          value={config.startingScore}
          onChange={(startingScore) => set({ startingScore })}
        />
      </Grid>
      <Grid item xs={12} sm={8}>
        <Toggle
          label="Game ends at a target score"
          checked={!!config.targetScore}
          onChange={(on) =>
            set({
              targetScore: on
                ? {
                    value: config.direction === 'lowestWins' ? 0 : 100,
                    mode:
                      config.direction === 'lowestWins'
                        ? 'reachOrPass'
                        : 'firstToReach',
                  }
                : undefined,
            })
          }
        />
        {config.targetScore ? (
          <Grid container spacing={2} sx={{ mt: 0 }}>
            <Grid item>
              <NumberField
                label="Target score"
                value={config.targetScore.value}
                onChange={(value) =>
                  set({
                    targetScore: {
                      ...config.targetScore!,
                      value: value ?? 0,
                    },
                  })
                }
              />
            </Grid>
            <Grid item>
              <TextField
                select
                size="small"
                label="Reached when"
                value={
                  config.targetScore.mode === 'reachOrPass' ? 'down' : 'up'
                }
                onChange={(e) =>
                  set({
                    targetScore: {
                      ...config.targetScore!,
                      mode:
                        e.target.value === 'down'
                          ? 'reachOrPass'
                          : isLedger
                            ? 'firstToReach'
                            : 'endOfRound',
                    },
                  })
                }
              >
                <MenuItem value="up">Score is at least the target</MenuItem>
                <MenuItem value="down">Score is at most the target</MenuItem>
              </TextField>
            </Grid>
          </Grid>
        ) : null}
      </Grid>

      <Grid item xs={12} sm={6}>
        <Toggle
          label="Players are eliminated"
          checked={config.elimination.enabled}
          onChange={(on) =>
            set({
              elimination: on
                ? { enabled: true, threshold: 100 }
                : { enabled: false },
            })
          }
        />
        {config.elimination.enabled ? (
          <NumberField
            label={
              config.direction === 'lowestWins'
                ? 'Out at (score ≥)'
                : 'Out at (score ≤ −)'
            }
            min={1}
            value={config.elimination.threshold}
            onChange={(threshold) =>
              set({ elimination: { enabled: true, threshold: threshold ?? 0 } })
            }
          />
        ) : null}
      </Grid>
      <Grid item xs={12} sm={6}>
        <Toggle
          label="Teams instead of individual players"
          checked={config.teams.enabled}
          onChange={(on) => set({ teams: { enabled: on } })}
        />
      </Grid>

      <Grid item xs={12}>
        <Toggle
          label="Allow negative points"
          checked={config.round.allowNegativePoints}
          onChange={(allowNegativePoints) => setRound({ allowNegativePoints })}
        />
      </Grid>

      {isLedger ? (
        <>
          <Grid item xs={12} sm={6}>
            <Toggle
              label="Track whose turn it is"
              checked={!!config.ledger?.turnOrder}
              onChange={(turnOrder) => setLedger({ turnOrder })}
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <Toggle
              label="Entries count down from the starting score"
              checked={!!config.ledger?.countdown}
              onChange={(countdown) => setLedger({ countdown })}
            />
          </Grid>
          <Grid item xs={12}>
            <TextField
              size="small"
              fullWidth
              label="Quick-add buttons (comma separated)"
              value={(config.ledger?.quickDeltas ?? []).join(', ')}
              onChange={(e) =>
                setLedger({
                  quickDeltas: e.target.value
                    .split(',')
                    .map((part) => parseInt(part.trim(), 10))
                    .filter((n) => !Number.isNaN(n) && n > 0),
                })
              }
            />
          </Grid>
        </>
      ) : (
        <>
          <Grid item xs={12} sm={6}>
            <Toggle
              label="Claims"
              checked={config.claims.enabled}
              onChange={(on) =>
                set({
                  claims: on ? { enabled: true, step: 10 } : { enabled: false },
                })
              }
            />
            {config.claims.enabled ? (
              <>
                <NumberField
                  label="Claims are multiples of"
                  min={1}
                  value={config.claims.step}
                  onChange={(step) =>
                    set({ claims: { enabled: true, step: step ?? 0 } })
                  }
                />
                <Typography
                  variant="caption"
                  color="textSecondary"
                  component="p"
                >
                  Claims are extra points added to every player who has not won
                  the round. The winner enters them in whole multiples of this
                  number (21-card Rummy uses 10).
                </Typography>
              </>
            ) : null}
          </Grid>
          <Grid item xs={12} sm={6}>
            <Toggle
              label="Show the dealer"
              checked={config.showDealer}
              onChange={(showDealer) => set({ showDealer })}
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <Toggle
              label="Each round needs exactly one winner"
              checked={config.round.requireSingleWinner}
              onChange={(requireSingleWinner) =>
                setRound({ requireSingleWinner })
              }
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <Toggle
              label="Each round's points add up to zero"
              checked={!!config.round.zeroSum}
              onChange={(zeroSum) => setRound({ zeroSum })}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <NumberField
              label="Max points per entry"
              min={1}
              value={config.round.maxPointsPerEntry}
              onChange={(maxPointsPerEntry) => setRound({ maxPointsPerEntry })}
            />
          </Grid>

          <Grid item xs={12}>
            <Divider />
            <Typography variant="subtitle1" sx={{ mt: 2 }}>
              Round actions
            </Typography>
            <Typography variant="body2" color="textSecondary" gutterBottom>
              Buttons a player can pick in a round, such as Win, Scoot or Draw.
            </Typography>
          </Grid>
          {config.actions.map((action, i) => (
            <Grid item xs={12} key={action.id}>
              <Grid container spacing={1} alignItems="center">
                <Grid item xs={12} sm={3}>
                  <TextField
                    size="small"
                    fullWidth
                    label="Label"
                    value={action.label}
                    onChange={(e) => updateAction(i, { label: e.target.value })}
                  />
                </Grid>
                <Grid item xs={6} sm={2}>
                  <NumberField
                    label="Fixed points"
                    value={action.fixedPoints}
                    onChange={(fixedPoints) =>
                      updateAction(i, {
                        fixedPoints,
                        lockPoints: fixedPoints != null,
                      })
                    }
                  />
                </Grid>
                <Grid item>
                  <Toggle
                    label="Winner"
                    checked={!!action.isWin}
                    onChange={(on) => setWinner(i, on)}
                  />
                </Grid>
                {config.claims.enabled ? (
                  <Grid item>
                    <Toggle
                      label="Free of claims"
                      checked={!!action.freeOfClaims}
                      onChange={(freeOfClaims) =>
                        updateAction(i, { freeOfClaims })
                      }
                    />
                  </Grid>
                ) : null}
                <Grid item>
                  <IconButton
                    aria-label={`remove ${action.label}`}
                    onClick={() =>
                      setActions(config.actions.filter((_, j) => j !== i))
                    }
                  >
                    <Delete />
                  </IconButton>
                </Grid>
              </Grid>
            </Grid>
          ))}
          <Grid item xs={12}>
            <Button onClick={addAction}>Add action</Button>
          </Grid>
        </>
      )}
    </Grid>
  );
}
