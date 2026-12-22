import React from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';

import { roomAction } from '../../app/Socket/emitters';
import Cmd from '../../utils/Cmd';
import { downloadTextFile } from '../../utils/download';
import {
  configFileName,
  parseConfigFile,
  serializeConfigFile,
} from '../game/configFile';
import { errorMessage } from '../stats/messages';

type Props = {
  config: GameConfig;
  /** The saved game these settings came from, if any. */
  savedPreset: RoomPreset | undefined;
  /** Called with settings read from a file. */
  onImport: (config: GameConfig) => void;
  /** Called after the settings were saved to the room. */
  onSaved: (presetId: number) => void;
  onDeleted: () => void;
};

/** Save the current rules to the room, or move them in and out of files. */
export default function ConfigSharing(props: Props) {
  const { config, savedPreset } = props;
  const [saveOpen, setSaveOpen] = React.useState(false);
  const [messages, setMessages] = React.useState<string[]>([]);
  const fileInput = React.useRef<HTMLInputElement>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const result = parseConfigFile(await file.text());
    if (result.ok) {
      setMessages([]);
      props.onImport(result.config);
    } else {
      setMessages(result.errors);
    }
  };

  const remove = () =>
    savedPreset &&
    Cmd.openModal({
      title: `Delete “${savedPreset.name}”?`,
      description:
        'It will no longer be offered in this room. Past results stay in the statistics.',
      cancelText: 'Cancel',
      okText: 'Delete',
      onOk: async () => {
        const result = await roomAction('preset:delete', {
          id: savedPreset.id,
        });
        if (result.ok) props.onDeleted();
        else setMessages([errorMessage(result.error)]);
      },
    });

  return (
    <>
      {messages.length ? (
        <Alert severity="error" sx={{ mt: 2 }} onClose={() => setMessages([])}>
          {messages.map((m) => (
            <div key={m}>{m}</div>
          ))}
        </Alert>
      ) : null}
      <Stack
        direction="row"
        spacing={1}
        flexWrap="wrap"
        useFlexGap
        sx={{ mt: 2 }}
      >
        <Button variant="outlined" onClick={() => setSaveOpen(true)}>
          {savedPreset ? 'Update saved game' : 'Save to this room'}
        </Button>
        {savedPreset ? (
          <Button variant="outlined" color="secondary" onClick={remove}>
            Delete saved game
          </Button>
        ) : null}
        <Button
          variant="outlined"
          onClick={() =>
            downloadTextFile(
              configFileName(config),
              serializeConfigFile(config),
            )
          }
        >
          Export to file
        </Button>
        <Button variant="outlined" onClick={() => fileInput.current?.click()}>
          Import from file
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          hidden
          data-testid="import-settings"
          onChange={(e) => {
            onFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </Stack>
      <SaveDialog
        open={saveOpen}
        initialName={savedPreset?.name ?? config.name}
        config={config}
        onClose={() => setSaveOpen(false)}
        onSaved={(id) => {
          setSaveOpen(false);
          props.onSaved(id);
        }}
      />
    </>
  );
}

function SaveDialog(props: {
  open: boolean;
  initialName: string;
  config: GameConfig;
  onClose: () => void;
  onSaved: (id: number) => void;
}) {
  // Mounted only while open, so it starts from the current name each time.
  return props.open ? <SaveDialogContent {...props} /> : null;
}

function SaveDialogContent({
  initialName,
  config,
  onClose,
  onSaved,
}: Omit<Parameters<typeof SaveDialog>[0], 'open'>) {
  const [name, setName] = React.useState(initialName);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const save = async () => {
    setBusy(true);
    const result = await roomAction('preset:save', {
      name,
      config: { ...config, presetId: 'custom' },
    });
    setBusy(false);
    if (result.ok) onSaved(result.id as number);
    else setError(errorMessage(result.error));
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() && !busy) save();
        }}
      >
        <DialogTitle>Save to this room</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Everyone in this room will be able to pick it when setting up a
            game. Saving under an existing name replaces it.
          </DialogContentText>
          {error ? (
            <Alert severity="error" sx={{ mt: 1 }}>
              {error}
            </Alert>
          ) : null}
          <TextField
            label="Name"
            fullWidth
            margin="normal"
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            inputProps={{ maxLength: 40 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            variant="contained"
            disabled={!name.trim() || busy}
          >
            Save
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
