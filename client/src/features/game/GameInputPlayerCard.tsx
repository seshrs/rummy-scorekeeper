import React from 'react';
import { useSelector, useDispatch } from 'react-redux';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Badge from '@mui/material/Badge';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import TextField from '@mui/material/TextField';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import { makeStyles } from '@mui/styles';
import green from '@mui/material/colors/green';

import {
  setClaimsForCurrentRound,
  selectConfig,
  selectCurrentRoundClaims,
  selectCurrentRoundOver,
  selectRound,
  selectUsesWinnerFlow,
  setPlayerScoreForCurrentRound,
} from './gameSlice';
import { findAction } from '../scores/engine';

type PropsType = {
  player: PlayerType;
  isDealer?: boolean;
  isGameOver?: boolean;
  isWinner?: boolean;
};

const useStyles = makeStyles((theme) => ({
  '@global': {
    ul: {
      margin: 0,
      padding: 0,
      listStyle: 'none',
    },
  },
  cardPlayer: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'baseline',
    margin: theme.spacing(2),
    textAlign: 'center',
  },
  cardScoot: {
    backgroundColor: theme.palette.grey[200],
  },
  cardWin: {
    backgroundColor: green[50],
  },
  cardInactive: {
    backgroundColor: theme.palette.grey[300],
  },
  cardButton: {
    margin: theme.spacing(0.5, 0),
  },
  cardInput: {
    marginTop: theme.spacing(2),
  },
}));

export default function GameInputPlayerCard(props: PropsType) {
  if (!props.player.active) {
    return <InactivePlayer {...props} />;
  } else if (props.isGameOver) {
    return props.isWinner ? (
      <WinnerPlayer {...props} />
    ) : (
      <FinalPlayer {...props} />
    );
  } else {
    return <ActivePlayer {...props} />;
  }
}

function ActivePlayer({ player, isDealer }: PropsType) {
  const classes = useStyles();
  const dispatch = useDispatch();

  const cfg = useSelector(selectConfig);
  const winnerFlow = useSelector(selectUsesWinnerFlow);
  const round = useSelector(selectRound);
  const isRoundOver = useSelector(selectCurrentRoundOver);
  const currentPlayerScore = player.roundScores[round - 1];
  const currentRoundClaims = useSelector(selectCurrentRoundClaims);

  const action = findAction(cfg, currentPlayerScore.action);
  const isWinner = !!action?.isWin;
  // A fixed-points action that is not the win (Rummy: scoot, middle scoot).
  const isFixedAction = !!action && !isWinner && action.fixedPoints != null;
  // In the winner flow nobody enters points until someone has won.
  const inputsOpen = winnerFlow ? isRoundOver : true;

  const dispatchScoreUpdate = (scoreUpdate: Partial<RoundScoreType>) => {
    const score: RoundScoreType = {
      ...currentPlayerScore,
      ...scoreUpdate,
    };
    dispatch(setPlayerScoreForCurrentRound({ id: player.id, score }));
  };

  const chooseAction = (chosen: RoundActionConfig) =>
    dispatchScoreUpdate({
      action: chosen.id,
      ...(chosen.fixedPoints != null ? { points: chosen.fixedPoints } : {}),
      freeOfClaims: !!chosen.freeOfClaims,
    });

  // Non-winning actions first and the winning one last, as the buttons were
  // laid out for Rummy.
  const orderedActions = [
    ...cfg.actions.filter((a) => !a.isWin),
    ...cfg.actions.filter((a) => a.isWin),
  ];
  const showActionButtons =
    orderedActions.length > 0 &&
    currentPlayerScore.action == null &&
    (winnerFlow ? !isRoundOver : true);
  const regularButtons = showActionButtons ? (
    <>
      {orderedActions.map((a) => (
        <Button
          key={a.id}
          className={classes.cardButton}
          fullWidth
          variant={a.isWin ? 'contained' : 'outlined'}
          color={a.isWin ? 'primary' : 'secondary'}
          onClick={() => chooseAction(a)}
        >
          {a.label}
        </Button>
      ))}
    </>
  ) : null;

  const maxPoints = cfg.round.maxPointsPerEntry;
  const pointsValue = currentPlayerScore.points;
  const pointsError =
    pointsValue != null &&
    ((!cfg.round.allowNegativePoints && pointsValue < 0) ||
      (maxPoints != null && pointsValue > maxPoints));

  const claimsInput =
    cfg.claims.enabled && winnerFlow && isWinner ? (
      <li>
        <TextField
          className={classes.cardInput}
          label={cfg.claims.label ?? 'Claims'}
          variant="outlined"
          type="number"
          value={currentRoundClaims}
          inputProps={{ min: 0, step: cfg.claims.step }}
          error={
            currentRoundClaims < 0 || currentRoundClaims % cfg.claims.step !== 0
          }
          onChange={(e) =>
            dispatch(setClaimsForCurrentRound(parseInt(e.target.value, 10)))
          }
          onFocus={(e) => e.target.select()}
        />
      </li>
    ) : null;

  const pointsField =
    currentPlayerScore.freeOfClaims || action?.lockPoints ? null : (
      <li>
        <TextField
          className={classes.cardInput}
          label="Points"
          variant="outlined"
          type="number"
          value={pointsValue == null ? '' : pointsValue}
          inputProps={{
            min: cfg.round.allowNegativePoints ? undefined : 0,
            max: maxPoints,
            inputMode: cfg.round.allowNegativePoints ? undefined : 'numeric',
          }}
          error={!!pointsError}
          onChange={(e) => {
            const newNum = parseInt(e.target.value, 10);
            dispatchScoreUpdate({
              points: Number.isNaN(newNum) ? null : newNum,
            });
          }}
          onFocus={(e) => e.target.select()}
        />
      </li>
    );

  const freeOfClaimsBox =
    cfg.claims.enabled && currentPlayerScore.action == null ? (
      <li>
        <FormControlLabel
          label="Free of claims"
          control={
            <Checkbox
              checked={currentPlayerScore.freeOfClaims}
              onChange={(e) =>
                dispatchScoreUpdate({
                  freeOfClaims: e.target.checked,
                  points: null,
                })
              }
              color="primary"
            />
          }
        />
      </li>
    ) : null;

  const pointsInput = !inputsOpen ? null : winnerFlow && isWinner ? (
    claimsInput
  ) : winnerFlow && isFixedAction ? null : (
    <>
      {pointsField}
      {freeOfClaimsBox}
    </>
  );

  const resetButton =
    currentPlayerScore.action != null ? (
      <Button
        className={classes.cardButton}
        fullWidth
        variant="contained"
        color="secondary"
        onClick={() =>
          dispatchScoreUpdate({ action: null, points: 0, freeOfClaims: false })
        }
      >
        Reset
      </Button>
    ) : null;

  const card = (
    <Card
      className={
        isFixedAction
          ? classes.cardScoot
          : isWinner
            ? classes.cardWin
            : undefined
      }
    >
      <CardContent>
        <div className={classes.cardPlayer}>
          <ul>
            <li>
              <Typography component="h2" variant="h5" color="textPrimary">
                {player.name}
              </Typography>
            </li>
            {currentPlayerScore.action != null ? (
              <li>
                <Typography component="h3" variant="h6" color="textSecondary">
                  {action?.label ?? currentPlayerScore.action}
                </Typography>
              </li>
            ) : null}
            {pointsInput ? pointsInput : null}
          </ul>
        </div>
        {regularButtons}
        {resetButton}
      </CardContent>
    </Card>
  );

  if (isDealer) {
    return (
      <Badge
        badgeContent={cfg.entryMode === 'ledger' ? 'Turn' : 'Dealer'}
        color="primary"
      >
        {card}
      </Badge>
    );
  }

  return card;
}

function InactivePlayer({ player }: PropsType) {
  const classes = useStyles();
  return (
    <Card className={classes.cardInactive}>
      <CardContent>
        <div className={classes.cardPlayer}>
          <ul>
            <li>
              <Typography component="h2" variant="h5" color="textPrimary">
                {player.name}
              </Typography>
            </li>
            <li>
              <Typography component="h3" variant="h6" color="textSecondary">
                Out
              </Typography>
            </li>
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}

function WinnerPlayer({ player }: PropsType) {
  const classes = useStyles();
  return (
    <Card className={classes.cardWin}>
      <CardContent>
        <div className={classes.cardPlayer}>
          <ul>
            <li>
              <Typography component="h2" variant="h5" color="textPrimary">
                {player.name}
              </Typography>
            </li>
            <li>
              <Typography component="h3" variant="h6" color="textSecondary">
                Winner!{' '}
                <span role="img" aria-label="Hooray!">
                  🎉
                </span>
              </Typography>
            </li>
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}

function FinalPlayer({ player }: PropsType) {
  const classes = useStyles();
  return (
    <Card>
      <CardContent>
        <div className={classes.cardPlayer}>
          <ul>
            <li>
              <Typography component="h2" variant="h5" color="textPrimary">
                {player.name}
              </Typography>
            </li>
            <li>
              <Typography component="h3" variant="h6" color="textSecondary">
                {player.totalScore} points
              </Typography>
            </li>
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}
