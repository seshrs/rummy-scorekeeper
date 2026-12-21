import React from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Archive from '@mui/icons-material/Archive';
import Edit from '@mui/icons-material/Edit';
import Unarchive from '@mui/icons-material/Unarchive';

import { roomAction } from '../../app/Socket/emitters';
import { errorMessage } from './messages';

/** Add, rename and archive the people whose results this room tracks. */
export default function RosterManager({ roster }: { roster: RosterPlayer[] }) {
  const [newName, setNewName] = React.useState('');
  const [editing, setEditing] = React.useState<{
    id: number;
    name: string;
  } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const run = async (event: string, payload: object): Promise<boolean> => {
    const result = await roomAction(event, payload);
    setError(result.ok ? null : errorMessage(result.error));
    return result.ok;
  };

  return (
    <>
      {error ? (
        <Alert severity="error" sx={{ mb: 1 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      ) : null}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (newName.trim() && (await run('roster:add', { name: newName }))) {
            setNewName('');
          }
        }}
      >
        <Stack direction="row" spacing={1}>
          <TextField
            size="small"
            label="Add a player"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <Button type="submit" variant="outlined" disabled={!newName.trim()}>
            Add
          </Button>
        </Stack>
      </form>
      <List dense>
        {roster.map((p) => (
          <ListItem
            key={p.id}
            disableGutters
            secondaryAction={
              editing?.id === p.id ? null : (
                <>
                  <IconButton
                    aria-label={`Rename ${p.name}`}
                    onClick={() => setEditing({ id: p.id, name: p.name })}
                  >
                    <Edit fontSize="small" />
                  </IconButton>
                  <IconButton
                    aria-label={`${p.archived ? 'Restore' : 'Archive'} ${p.name}`}
                    title={
                      p.archived
                        ? 'Restore to the roster'
                        : 'Archive (hides from new games, keeps their history)'
                    }
                    onClick={() =>
                      run('roster:archive', { id: p.id, archived: !p.archived })
                    }
                  >
                    {p.archived ? (
                      <Unarchive fontSize="small" />
                    ) : (
                      <Archive fontSize="small" />
                    )}
                  </IconButton>
                </>
              )
            }
          >
            {editing?.id === p.id ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (await run('roster:rename', editing)) setEditing(null);
                }}
              >
                <Stack direction="row" spacing={1}>
                  <TextField
                    size="small"
                    // eslint-disable-next-line jsx-a11y/no-autofocus
                    autoFocus
                    value={editing.name}
                    onChange={(e) =>
                      setEditing({ id: p.id, name: e.target.value })
                    }
                  />
                  <Button type="submit">Save</Button>
                  <Button onClick={() => setEditing(null)}>Cancel</Button>
                </Stack>
              </form>
            ) : (
              <ListItemText
                primary={p.name}
                secondary={p.archived ? 'Archived' : null}
                sx={{ opacity: p.archived ? 0.6 : 1 }}
              />
            )}
          </ListItem>
        ))}
      </List>
    </>
  );
}
