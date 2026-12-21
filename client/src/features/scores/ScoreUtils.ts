import { RUMMY_21_CONFIG } from '../game/config';
import { rankPlayers } from './engine';

/**
 * Sort the players in increasing rank order. (Players with fewer points and
 * who has played longer have a smaller rank.) Without a config, the rules of
 * 21-card Rummy apply.
 *
 * @param players List of players in the game
 * @param cfg Rules of the game
 */
export function sortPlayers(
  players: Array<PlayerType>,
  cfg: GameConfig = RUMMY_21_CONFIG,
) {
  return rankPlayers(players, cfg);
}
