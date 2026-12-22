/** Must match the server's default ROOM_STALE_DAYS. */
export const STALE_DAYS = 90;

const MESSAGES: Record<string, string> = {
  duplicate_name: 'Someone in this room already has that name.',
  invalid: 'That isn’t valid. Check the name or password and try again.',
  too_many_players: 'This room’s roster is full.',
  too_many_presets:
    'This room already has the maximum number of saved games. Delete one first.',
  not_found: 'That player no longer exists.',
  server_full:
    'The server is storing too many rooms right now. Try again later.',
  not_scorekeeper: 'Only the scorekeeper can do that.',
  timeout: 'The server didn’t respond. Check your connection and try again.',
};

export function errorMessage(code: string): string {
  return MESSAGES[code] ?? 'Something went wrong. Please try again.';
}
