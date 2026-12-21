import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';

import GameConfigForm from '../begin_game/GameConfigForm';
import { cloneConfig } from '../game/presets';
import { validateConfig } from '../game/config';
import { resetGame, selectConfig, updateConfig } from '../game/gameSlice';
import Cmd from '../../utils/Cmd';

type Props = { open: boolean; onClose: () => void };

/** Change the rules of the game in progress, or start a different game. */
export default function SettingsDialog({ open, onClose }: Props) {
  // Mounted only while open, so each opening starts from the live rules.
  return open ? <SettingsDialogContent onClose={onClose} /> : null;
}

function SettingsDialogContent({ onClose }: { onClose: () => void }) {
  const dispatch = useDispatch();
  const current = useSelector(selectConfig);
  const [draft, setDraft] = React.useState<GameConfig>(() =>
    cloneConfig(current),
  );

  const errors = validateConfig(draft);

  const save = () => {
    dispatch(updateConfig({ ...draft, presetId: 'custom' }));
    onClose();
  };

  const newGame = () => {
    onClose();
    Cmd.openModal({
      title: 'Start a new game?',
      description:
        'This clears the current scores and returns to the game setup, where you can pick a different game. This cannot be undone.',
      cancelText: 'Cancel',
      okText: 'Start new game',
      onOk: () => dispatch(resetGame()),
    });
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>Game settings</DialogTitle>
      <DialogContent dividers>
        <Alert severity="info" sx={{ mb: 2 }}>
          Changes apply to the whole game: totals and who is still in are
          recalculated from the scores already entered.
        </Alert>
        <GameConfigForm config={draft} onChange={setDraft} lockEntryMode />
        {errors.length > 0 ? (
          <Alert severity="error" sx={{ mt: 2 }}>
            {errors[0]}
          </Alert>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ justifyContent: 'space-between' }}>
        <Button color="secondary" onClick={newGame}>
          New game…
        </Button>
        <div>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="contained"
            onClick={save}
            disabled={errors.length > 0}
          >
            Save
          </Button>
        </div>
      </DialogActions>
    </Dialog>
  );
}
