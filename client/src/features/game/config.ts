/**
 * Game configuration: the rules that used to be hard-coded for 21-card Rummy.
 * Pure data and helpers; no Redux, no sockets, no React.
 */

/** Highest `GameConfig.version` this client understands. */
export const SUPPORTED_CONFIG_VERSION = 1;

/**
 * 21-card Rummy exactly as the app behaved before rules were configurable.
 * Pinned by config.test.ts and the golden-master reducer test; do not tweak.
 */
export const RUMMY_21_CONFIG: GameConfig = Object.freeze({
  version: 1,
  presetId: 'rummy21',
  name: '21-Card Rummy',
  direction: 'lowestWins',
  elimination: { enabled: true, threshold: 500 },
  claims: { enabled: true, step: 10 },
  actions: [
    {
      id: 'win',
      label: 'Win',
      fixedPoints: 0,
      isWin: true,
      freeOfClaims: true,
      lockPoints: true,
    },
    { id: 'scoot', label: 'Scoot', fixedPoints: 30, lockPoints: true },
    {
      id: 'middleScoot',
      label: 'Middle Scoot',
      fixedPoints: 60,
      lockPoints: true,
    },
  ],
  round: {
    requireSingleWinner: true,
    // The original game never limited points per entry.
    allowNegativePoints: true,
    minPlayers: 2,
  },
  entryMode: 'rounds',
  teams: { enabled: false },
  showDealer: true,
} as GameConfig);

/** The rules in force for a game; configless (older) games are Rummy. */
export function getConfig(state: { config?: GameConfig }): GameConfig {
  return state.config ?? RUMMY_21_CONFIG;
}

/**
 * Prepare a game state that came from outside (server, localStorage, an older
 * client) for use. Returns null if its config is newer than we understand.
 */
export function normalizeGameState(raw: GameStateType): GameStateType | null {
  if (raw.config && raw.config.version > SUPPORTED_CONFIG_VERSION) {
    return null;
  }
  return { ...raw, config: raw.config ?? RUMMY_21_CONFIG };
}
