import React from 'react';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';

export default function RecentGames({ games }: { games: RoomStats['recent'] }) {
  return (
    <List dense disablePadding>
      {games.map((g) => (
        <ListItem key={g.uid} disableGutters>
          <ListItemText
            primary={`${g.gameName} · ${new Date(g.endedAt).toLocaleDateString()}`}
            secondary={g.players
              .map((p) => `${p.won ? '🏆 ' : ''}${p.name} ${p.score}`)
              .join(' · ')}
          />
        </ListItem>
      ))}
    </List>
  );
}
