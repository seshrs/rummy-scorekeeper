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
    allowNegativePoints: true,
    // A hand never counts more than 100; the input flags anything higher.
    maxPointsPerEntry: 100,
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

/** One-line summary of the rules, shown above the scores. */
export function describeRules(cfg: GameConfig): string {
  const parts: string[] = [
    cfg.direction === 'lowestWins' ? 'Lowest score wins' : 'Highest score wins',
  ];
  if (cfg.targetScore) {
    parts.push(
      cfg.targetScore.mode === 'reachOrPass'
        ? `Race down to ${cfg.targetScore.value}`
        : `First to ${cfg.targetScore.value}`,
    );
  }
  if (cfg.elimination.enabled) {
    parts.push(`Out at ${cfg.elimination.threshold}`);
  }
  if (cfg.startingScore) {
    parts.push(`Start at ${cfg.startingScore}`);
  }
  return parts.join(' · ');
}

/** Problems that make a config unusable. Empty means it is valid. */
export function validateConfig(cfg: GameConfig): string[] {
  const errors: string[] = [];
  if (!cfg.name.trim()) errors.push('Give the game a name.');
  if (cfg.elimination.enabled && !(cfg.elimination.threshold > 0)) {
    errors.push('The elimination score must be greater than zero.');
  }
  if (cfg.claims.enabled && !(cfg.claims.step > 0)) {
    errors.push('The claims step must be greater than zero.');
  }
  if (cfg.actions.filter((action) => action.isWin).length > 1) {
    errors.push('Only one action can mark the round winner.');
  }
  const ids = new Set(cfg.actions.map((action) => action.id));
  if (ids.size !== cfg.actions.length) {
    errors.push('Action ids must be unique.');
  }
  if (cfg.actions.some((action) => !action.label.trim())) {
    errors.push('Every action needs a label.');
  }
  if (cfg.round.requireSingleWinner && !cfg.actions.some((a) => a.isWin)) {
    errors.push('A round with a single winner needs a "winner" action.');
  }
  if (cfg.round.requireSingleWinner && cfg.entryMode === 'ledger') {
    errors.push('Ledger games have no rounds, so no round winner.');
  }
  if (cfg.round.minPlayers < 1) {
    errors.push('A game needs at least one player.');
  }
  if (
    cfg.round.maxPlayers != null &&
    cfg.round.maxPlayers < cfg.round.minPlayers
  ) {
    errors.push('The maximum players cannot be below the minimum.');
  }
  if (cfg.targetScore) {
    const start = cfg.startingScore ?? 0;
    const t = cfg.targetScore;
    const reached =
      t.mode === 'reachOrPass' ? start <= t.value : start >= t.value;
    if (reached) {
      errors.push('The target score is already reached at the starting score.');
    }
  }
  return errors;
}
