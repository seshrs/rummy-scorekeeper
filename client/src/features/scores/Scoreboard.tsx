import React from 'react';
import { useSelector, useDispatch } from 'react-redux';

import { makeStyles } from '@mui/styles';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Tooltip from '@mui/material/Tooltip';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';
import DeleteForever from '@mui/icons-material/DeleteForever';
import green from '@mui/material/colors/green';

import { findAction } from './engine';
import {
  selectConfig,
  selectClaims,
  selectPlayers,
  selectRound,
  selectCurrentDealerIndex,
  selectIsGameOver,
  deleteLastRound,
} from '../game/gameSlice';
import { selectClientRole } from '../room/roomSlice';
import Cmd from '../../utils/Cmd';

const useStyles = makeStyles((theme) => ({
  inactivePlayerScore: {
    backgroundColor: theme.palette.grey[300],
  },
  winnerScore: {
    backgroundColor: green[50],
  },
  borderRight: {
    borderRight: `solid 1px ${theme.palette.grey['A100']}`,
  },
  floatLeftButton: {
    float: 'left',
  },
  roundTextWithButton: {
    padding: '12px',
    marginRight: '35px',
  },
}));

export default function Scoreboard() {
  const classes = useStyles();
  const claims = useSelector(selectClaims);
  const players = useSelector(selectPlayers);
  const lastCompleteRound = useSelector(selectRound) - 1;
  const cfg = useSelector(selectConfig);

  const roundsScores: Array<Array<RoundScoreType>> = [];
  for (let i = 0; i < lastCompleteRound; ++i) {
    roundsScores.push(players.map((player) => player.roundScores[i]));
  }

  return (
    <TableContainer component={Paper}>
      <Table stickyHeader size="small" aria-label="scoreboard">
        <TableHead>
          <TableRow>
            <TableCell className={classes.borderRight} align="center">
              Round
            </TableCell>
            {cfg.claims.enabled ? (
              <TableCell className={classes.borderRight} align="center">
                {cfg.claims.label ?? 'Claims'}
              </TableCell>
            ) : null}
            {players.map((player) => (
              <TableCell align="center" key={player.id}>
                {player.name}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {roundsScores.map((roundScore, i) => (
            <ScoreboardRow
              key={i}
              round={i + 1}
              claims={claims[i]}
              scores={roundScore}
            />
          ))}
          <CurrentDealerRow />
        </TableBody>
      </Table>
    </TableContainer>
  );
}

function ScoreboardRow(props: {
  round: number;
  claims: number;
  scores: Array<RoundScoreType>;
}) {
  const classes = useStyles();
  const dispatch = useDispatch();
  const players = useSelector(selectPlayers);
  const lastPlayedRound = useSelector(selectRound) - 1;
  const isScorekeeper = useSelector(selectClientRole) === 'scorekeeper';
  const cfg = useSelector(selectConfig);

  return (
    <TableRow>
      <TableCell className={classes.borderRight} align="center">
        {isScorekeeper && lastPlayedRound === props.round ? (
          <>
            <IconButton
              className={classes.floatLeftButton}
              color="secondary"
              aria-label="delete last round scores"
              onClick={() =>
                Cmd.openModal({
                  title: `Delete round ${props.round} scores?`,
                  description: `If you delete this round, then this round's scores can be changed in the 'Round Input' tab. You will permanently lose any scores entered for round ${
                    props.round + 1
                  }.`,
                  cancelText: 'Cancel',
                  okText: `Delete round ${props.round} scores`,
                  onOk: () => dispatch(deleteLastRound()),
                })
              }
            >
              <DeleteForever />
            </IconButton>
            <div className={classes.roundTextWithButton}>{props.round}</div>
          </>
        ) : (
          props.round
        )}
      </TableCell>
      {cfg.claims.enabled ? (
        <TableCell className={classes.borderRight} align="center">
          {props.claims}
        </TableCell>
      ) : null}
      {props.scores.map((score, i) => {
        if (props.round > players[i].lastRoundPlayed) {
          return (
            <TableCell
              key={i}
              className={classes.inactivePlayerScore}
              align="center"
            />
          );
        }
        const action = findAction(cfg, score.action);
        if (action?.isWin && score.freeOfClaims) {
          return (
            <TableCell key={i} className={classes.winnerScore} align="center">
              <Tooltip title="Winner" placement="right" arrow>
                <Typography variant="body2">D</Typography>
              </Tooltip>
            </TableCell>
          );
        }
        if (score.freeOfClaims || score.points == null) {
          return (
            <TableCell key={i} align="center">
              <Tooltip title="Free of claims" placement="right" arrow>
                <Typography variant="body2">F</Typography>
              </Tooltip>
            </TableCell>
          );
        }
        return (
          <TableCell key={i} align="center">
            {action && !action.isWin ? (
              <Tooltip title={action.label} placement="right" arrow>
                <Typography variant="body2">{score.points}</Typography>
              </Tooltip>
            ) : (
              score.points
            )}
          </TableCell>
        );
      })}
    </TableRow>
  );
}

function CurrentDealerRow() {
  const classes = useStyles();
  const round = useSelector(selectRound);
  const players = useSelector(selectPlayers);
  const currentDealerIndex = useSelector(selectCurrentDealerIndex);
  const isGameOver = useSelector(selectIsGameOver);
  const cfg = useSelector(selectConfig);

  if (isGameOver || !cfg.showDealer) {
    return null;
  }

  return (
    <TableRow>
      <TableCell className={classes.borderRight} align="center">
        {round}
      </TableCell>
      <TableCell
        colSpan={players.length + (cfg.claims.enabled ? 1 : 0)}
        align="center"
      >
        <Typography color="textSecondary">Current dealer:</Typography>
        <Typography variant="h6">{players[currentDealerIndex].name}</Typography>
      </TableCell>
    </TableRow>
  );
}
