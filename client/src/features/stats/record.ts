import { getConfig } from '../game/config';
import { isGameOver, leaders } from '../scores/engine';

/** A finished game, in the shape the server stores for room statistics. */
export type GameRecord = {
  uid: string;
  gameKey: string;
  gameName: string;
  lowerWins: boolean;
  isTeam: boolean;
  endedAt: number;
  players: Array<{
    name: string;
    rosterId: number | null;
    members: number[];
    score: number;
    won: boolean;
  }>;
};

/** Statistics are kept per game type: a preset, or a custom game by name. */
export function gameKeyOf(cfg: GameConfig): string {
  return cfg.presetId === 'custom'
    ? `custom:${cfg.name.trim().toLowerCase()}`
    : cfg.presetId;
}

/**
 * The result to record for this game, or null while it is still in progress
 * (or has no id, as for games saved before statistics existed).
 */
export function buildGameRecord(
  game: GameStateType,
  now: number = Date.now(),
): GameRecord | null {
  if (!game.uid || game.players.length === 0) return null;
  const cfg = getConfig(game);
  if (!isGameOver(game, cfg)) return null;

  const winners = new Set(leaders(game.players, cfg).map((p) => p.id));
  return {
    uid: game.uid,
    gameKey: gameKeyOf(cfg),
    gameName: cfg.name,
    lowerWins: cfg.direction === 'lowestWins',
    isTeam: cfg.teams.enabled,
    endedAt: now,
    players: game.players.map((p) => ({
      name: p.name,
      rosterId: p.rosterId ?? null,
      members: p.members ?? [],
      score: p.totalScore,
      won: winners.has(p.id),
    })),
  };
}
