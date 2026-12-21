import React from 'react';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

const ALL = 'all';

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Per-player results for the room, filterable by game. */
export default function StatsTable({ stats }: { stats: RoomStats }) {
  const [filter, setFilter] = React.useState(ALL);
  const key = stats.games.some((g) => g.key === filter) ? filter : ALL;
  const rows = key === ALL ? stats.all : (stats.byKey[key] ?? []);
  const showScores = key !== ALL;
  const showTeams = rows.some((r) => r.teamGames > 0);
  const showSolo = rows.some((r) => r.games > 0);

  if (stats.totalGames === 0) {
    return (
      <Typography color="textSecondary">
        No finished games yet. Results are recorded when a game ends with
        players from the room roster.
      </Typography>
    );
  }

  return (
    <>
      <TextField
        select
        size="small"
        label="Game"
        value={key}
        onChange={(e) => setFilter(e.target.value)}
        sx={{ mb: 2, minWidth: 220 }}
      >
        <MenuItem value={ALL}>All games ({stats.totalGames})</MenuItem>
        {stats.games.map((g) => (
          <MenuItem key={g.key} value={g.key}>
            {g.name} ({g.count})
          </MenuItem>
        ))}
      </TextField>
      <TableContainer component={Paper} variant="outlined">
        <Table size="small" aria-label="Player statistics">
          <TableHead>
            <TableRow>
              <TableCell>Player</TableCell>
              {showSolo ? (
                <>
                  <TableCell align="right">Played</TableCell>
                  <TableCell align="right">Wins</TableCell>
                  <TableCell align="right">Win rate</TableCell>
                  <TableCell
                    align="right"
                    title="Wins you'd expect if every game were a coin flip among its players"
                  >
                    Expected wins
                  </TableCell>
                </>
              ) : null}
              {showScores ? (
                <>
                  <TableCell align="right">Avg score</TableCell>
                  <TableCell align="right">Best score</TableCell>
                </>
              ) : null}
              {showTeams ? (
                <>
                  <TableCell align="right">Team games</TableCell>
                  <TableCell align="right">Team wins</TableCell>
                </>
              ) : null}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.playerId}>
                <TableCell component="th" scope="row">
                  {r.name}
                  {r.archived ? (
                    <Typography component="span" color="textSecondary">
                      {' '}
                      (inactive)
                    </Typography>
                  ) : null}
                </TableCell>
                {showSolo ? (
                  <>
                    <TableCell align="right">{r.games}</TableCell>
                    <TableCell align="right">{r.wins}</TableCell>
                    <TableCell align="right">
                      {r.games ? pct(r.winRate) : '–'}
                    </TableCell>
                    <TableCell align="right">
                      {r.games ? r.expectedWins : '–'}
                    </TableCell>
                  </>
                ) : null}
                {showScores ? (
                  <>
                    <TableCell align="right">{r.avgScore ?? '–'}</TableCell>
                    <TableCell align="right">{r.bestScore ?? '–'}</TableCell>
                  </>
                ) : null}
                {showTeams ? (
                  <>
                    <TableCell align="right">{r.teamGames}</TableCell>
                    <TableCell align="right">{r.teamWins}</TableCell>
                  </>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </>
  );
}
