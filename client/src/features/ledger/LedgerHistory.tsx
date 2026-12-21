import React from 'react';
import { useSelector, useDispatch } from 'react-redux';
import Paper from '@mui/material/Paper';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';
import Delete from '@mui/icons-material/Delete';

import {
  deleteLedgerEntry,
  selectConfig,
  selectLedger,
  selectPlayers,
} from '../game/gameSlice';
import { selectClientRole } from '../room/roomSlice';
import Cmd from '../../utils/Cmd';

/** Newest-first list of ledger entries; the scorekeeper can delete any. */
export default function LedgerHistory() {
  const dispatch = useDispatch();
  const cfg = useSelector(selectConfig);
  const players = useSelector(selectPlayers);
  const ledger = useSelector(selectLedger);
  const isScorekeeper = useSelector(selectClientRole) === 'scorekeeper';
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? '?';

  return (
    <TableContainer component={Paper} sx={{ maxHeight: 480 }}>
      <Table stickyHeader size="small" aria-label="history">
        <TableHead>
          <TableRow>
            <TableCell>Player</TableCell>
            <TableCell align="right">Change</TableCell>
            <TableCell align="right">Time</TableCell>
            {isScorekeeper ? <TableCell /> : null}
          </TableRow>
        </TableHead>
        <TableBody>
          {ledger.length === 0 ? (
            <TableRow>
              <TableCell colSpan={isScorekeeper ? 4 : 3} align="center">
                <Typography color="textSecondary">No entries yet</Typography>
              </TableCell>
            </TableRow>
          ) : null}
          {[...ledger].reverse().map((entry) => (
            <TableRow key={entry.id}>
              <TableCell>{nameOf(entry.playerId)}</TableCell>
              <TableCell align="right">
                {entry.delta > 0 ? '+' : entry.delta < 0 ? '−' : ''}
                {Math.abs(entry.delta)}
              </TableCell>
              <TableCell align="right">
                {new Date(entry.at).toLocaleTimeString([], {
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </TableCell>
              {isScorekeeper ? (
                <TableCell align="right" padding="none">
                  <IconButton
                    size="small"
                    aria-label={`delete entry for ${nameOf(entry.playerId)}`}
                    onClick={() =>
                      Cmd.openModal({
                        title: 'Delete this entry?',
                        description: `${nameOf(entry.playerId)}: ${entry.delta > 0 ? '+' : ''}${entry.delta}. Totals are recalculated.`,
                        cancelText: 'Cancel',
                        okText: 'Delete',
                        onOk: () => dispatch(deleteLedgerEntry(entry.id)),
                      })
                    }
                  >
                    <Delete fontSize="small" />
                  </IconButton>
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {cfg.ledger?.countdown ? (
        <Typography variant="caption" color="textSecondary" sx={{ p: 1 }}>
          Entries count down from the starting score.
        </Typography>
      ) : null}
    </TableContainer>
  );
}
