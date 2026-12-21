import React from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import TextField from '@mui/material/TextField';

import { setRoomPassword } from '../../app/Socket/emitters';
import { errorMessage } from './messages';

type Props = { open: boolean; hasPassword: boolean; onClose: () => void };

/** Set or change the room password. (Removing it is a separate button.) */
export default function PasswordDialog({ open, hasPassword, onClose }: Props) {
  return open ? (
    <PasswordDialogContent hasPassword={hasPassword} onClose={onClose} />
  ) : null;
}

function PasswordDialogContent({ hasPassword, onClose }: Omit<Props, 'open'>) {
  const [password, setPassword] = React.useState('');
  const [kick, setKick] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const tooShort = password.length > 0 && password.length < 4;

  const save = async () => {
    setBusy(true);
    const result = await setRoomPassword(password, kick);
    setBusy(false);
    if (result.ok) onClose();
    else setError(errorMessage(result.error));
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (password.length >= 4 && !busy) save();
        }}
      >
        <DialogTitle>
          {hasPassword ? 'Change password' : 'Set a password'}
        </DialogTitle>
        <DialogContent>
          {error ? <Alert severity="error">{error}</Alert> : null}
          <TextField
            type="password"
            label="New room password"
            autoComplete="new-password"
            fullWidth
            margin="normal"
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            error={tooShort}
            helperText={
              tooShort
                ? 'Use at least 4 characters.'
                : 'Anyone who joins this room will need it. You won’t need it on this device.'
            }
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <FormControlLabel
            control={
              <Checkbox
                checked={kick}
                onChange={(e) => setKick(e.target.checked)}
              />
            }
            label="Sign everyone else out now"
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            variant="contained"
            disabled={password.length < 4 || busy}
          >
            Save
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
