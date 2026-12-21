import { resetGame } from '../game/gameSlice';
import Cmd from '../../utils/Cmd';

/** Ask before clearing the scores and returning to the game setup screen. */
export function confirmNewGame(
  dispatch: (action: ReturnType<typeof resetGame>) => void,
) {
  Cmd.openModal({
    title: 'Change game type or restart?',
    description:
      'This clears the current scores and returns to the game setup, where you can pick a different game or start the same one again. This cannot be undone.',
    cancelText: 'Cancel',
    okText: 'Clear scores and restart',
    onOk: () => dispatch(resetGame()),
  });
}
