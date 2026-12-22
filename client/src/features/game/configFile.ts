import { SUPPORTED_CONFIG_VERSION, validateConfig } from './config';

/**
 * Game rules saved in a room or shared as a file come from outside, so they
 * are rebuilt field by field: unknown keys are dropped and every value is
 * checked before the app uses it.
 */

export const CONFIG_FILE_FORMAT = 'scorekeeper-game';
export const MAX_CONFIG_FILE_BYTES = 32 * 1024;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj =>
  v != null && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, max = 1e6): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max
    ? v
    : undefined;
const int = (v: unknown, min: number, max: number): number | undefined => {
  const n = num(v, max);
  return n !== undefined && Number.isInteger(n) && n >= min ? n : undefined;
};
const str = (v: unknown, max: number): string | undefined =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= max
    ? v.trim()
    : undefined;

export type ParseResult =
  { ok: true; config: GameConfig } | { ok: false; errors: string[] };

/** Rebuild a GameConfig from untrusted data, or explain what is wrong. */
export function parseGameConfig(raw: unknown): ParseResult {
  const fail = (...errors: string[]): ParseResult => ({ ok: false, errors });
  if (!isObj(raw)) return fail('This is not a game settings file.');
  if (raw.version !== SUPPORTED_CONFIG_VERSION) {
    return fail(
      'These settings are from a different version of Scorekeeper and cannot be used.',
    );
  }
  const name = str(raw.name, 60);
  if (!name) return fail('The game needs a name.');
  if (raw.direction !== 'lowestWins' && raw.direction !== 'highestWins') {
    return fail('The scoring direction is missing or invalid.');
  }
  if (raw.entryMode !== 'rounds' && raw.entryMode !== 'ledger') {
    return fail('The scoring style is missing or invalid.');
  }

  const config: GameConfig = {
    version: 1,
    presetId: 'custom',
    name,
    direction: raw.direction,
    elimination: { enabled: false },
    claims: { enabled: false },
    actions: [],
    round: {
      requireSingleWinner: false,
      allowNegativePoints: true,
      minPlayers: 1,
    },
    entryMode: raw.entryMode,
    teams: { enabled: false },
    showDealer: raw.showDealer === true,
  };

  const start = num(raw.startingScore);
  if (start !== undefined) config.startingScore = start;

  if (isObj(raw.targetScore)) {
    const value = num(raw.targetScore.value);
    const mode = raw.targetScore.mode;
    if (
      value !== undefined &&
      (mode === 'firstToReach' ||
        mode === 'endOfRound' ||
        mode === 'reachOrPass')
    ) {
      config.targetScore = { value, mode };
    }
  }

  if (isObj(raw.elimination) && raw.elimination.enabled === true) {
    const threshold = num(raw.elimination.threshold);
    if (threshold === undefined)
      return fail('The elimination score is invalid.');
    config.elimination = { enabled: true, threshold };
  }

  if (isObj(raw.claims) && raw.claims.enabled === true) {
    const step = num(raw.claims.step);
    if (step === undefined) return fail('The claims step is invalid.');
    const label = str(raw.claims.label, 40);
    config.claims = { enabled: true, step, ...(label && { label }) };
  }

  if (!Array.isArray(raw.actions) || raw.actions.length > 20) {
    return fail('The round actions are missing or there are too many.');
  }
  for (const a of raw.actions) {
    const id = isObj(a) ? str(a.id, 40) : undefined;
    const label = isObj(a) ? str(a.label, 40) : undefined;
    if (!isObj(a) || !id || !label) return fail('A round action is invalid.');
    const fixed = num(a.fixedPoints);
    config.actions.push({
      id,
      label,
      ...(fixed !== undefined && { fixedPoints: fixed }),
      ...(a.isWin === true && { isWin: true }),
      ...(a.freeOfClaims === true && { freeOfClaims: true }),
      ...(a.lockPoints === true && { lockPoints: true }),
    });
  }

  if (!isObj(raw.round)) return fail('The round rules are missing.');
  const minPlayers = int(raw.round.minPlayers, 1, 50);
  if (minPlayers === undefined) return fail('The minimum players is invalid.');
  config.round = {
    requireSingleWinner: raw.round.requireSingleWinner === true,
    allowNegativePoints: raw.round.allowNegativePoints !== false,
    minPlayers,
  };
  const maxPoints = num(raw.round.maxPointsPerEntry);
  if (maxPoints !== undefined && maxPoints > 0) {
    config.round.maxPointsPerEntry = maxPoints;
  }
  if (raw.round.zeroSum === true) config.round.zeroSum = true;
  const maxPlayers = int(raw.round.maxPlayers, 1, 50);
  if (maxPlayers !== undefined) config.round.maxPlayers = maxPlayers;

  if (isObj(raw.ledger)) {
    const quick = Array.isArray(raw.ledger.quickDeltas)
      ? raw.ledger.quickDeltas
          .map((d) => num(d))
          .filter((d): d is number => d !== undefined)
          .slice(0, 12)
      : undefined;
    config.ledger = {
      ...(quick && quick.length && { quickDeltas: quick }),
      ...(raw.ledger.turnOrder === true && { turnOrder: true }),
      ...(raw.ledger.countdown === true && { countdown: true }),
    };
  }

  if (isObj(raw.teams) && raw.teams.enabled === true) {
    config.teams = { enabled: true };
  }

  const errors = validateConfig(config);
  return errors.length ? fail(...errors) : { ok: true, config };
}

/** The text of a settings file for this game. */
export function serializeConfigFile(config: GameConfig): string {
  return JSON.stringify(
    {
      format: CONFIG_FILE_FORMAT,
      version: 1,
      config: { ...config, presetId: 'custom' },
    },
    null,
    2,
  );
}

/** Read a settings file (our wrapper, or a bare config). */
export function parseConfigFile(text: string): ParseResult {
  if (text.length > MAX_CONFIG_FILE_BYTES) {
    return {
      ok: false,
      errors: ['That file is too large to be game settings.'],
    };
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['That file is not valid JSON.'] };
  }
  const raw =
    isObj(data) && data.format === CONFIG_FILE_FORMAT ? data.config : data;
  return parseGameConfig(raw);
}

export function configFileName(config: GameConfig): string {
  const slug = config.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'game'}.scorekeeper.json`;
}
