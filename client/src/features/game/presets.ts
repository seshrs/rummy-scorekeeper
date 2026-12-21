import { RUMMY_21_CONFIG } from './config';

/**
 * Starting points for new games. Choosing one pre-fills the setup form; any
 * edit turns it into a 'custom' game. Add a preset by adding an entry here.
 */

const BASE: GameConfig = {
  version: 1,
  presetId: 'generic',
  name: 'Score Keeper',
  direction: 'highestWins',
  elimination: { enabled: false },
  claims: { enabled: false },
  actions: [],
  round: {
    requireSingleWinner: false,
    allowNegativePoints: true,
    minPlayers: 1,
  },
  entryMode: 'rounds',
  teams: { enabled: false },
  showDealer: false,
};

const GENERIC: GameConfig = { ...BASE };

// 13-card rummy (points/pool style): no claims. Drop penalties, an 80-point cap
// on a wrong show, and out at 201 are common defaults; all are editable.
const RUMMY_13: GameConfig = {
  ...BASE,
  presetId: 'rummy13',
  name: 'Rummy (13-card)',
  direction: 'lowestWins',
  elimination: { enabled: true, threshold: 201 },
  actions: [
    {
      id: 'win',
      label: 'Win',
      fixedPoints: 0,
      isWin: true,
      freeOfClaims: true,
      lockPoints: true,
    },
    { id: 'drop', label: 'Drop', fixedPoints: 20, lockPoints: true },
    {
      id: 'middleDrop',
      label: 'Middle Drop',
      fixedPoints: 40,
      lockPoints: true,
    },
  ],
  round: {
    requireSingleWinner: true,
    allowNegativePoints: false,
    maxPointsPerEntry: 80,
    minPlayers: 2,
  },
  showDealer: true,
};

const SCRABBLE: GameConfig = {
  ...BASE,
  presetId: 'scrabble',
  name: 'Scrabble',
  entryMode: 'ledger',
  round: { ...BASE.round, minPlayers: 2, maxPlayers: 4 },
  ledger: { turnOrder: true },
};

const CRIBBAGE: GameConfig = {
  ...BASE,
  presetId: 'cribbage',
  name: 'Cribbage',
  entryMode: 'ledger',
  targetScore: { value: 121, mode: 'firstToReach' },
  round: { ...BASE.round, allowNegativePoints: false, minPlayers: 2 },
  ledger: { quickDeltas: [1, 2, 3, 4, 6], turnOrder: true },
};

const DARTS_501: GameConfig = {
  ...BASE,
  presetId: 'darts501',
  name: 'Darts 501',
  direction: 'lowestWins',
  startingScore: 501,
  targetScore: { value: 0, mode: 'reachOrPass' },
  entryMode: 'ledger',
  round: { ...BASE.round, allowNegativePoints: false, minPlayers: 2 },
  ledger: {
    quickDeltas: [26, 41, 45, 60, 100],
    turnOrder: true,
    countdown: true,
  },
};

const RACE: GameConfig = {
  ...BASE,
  presetId: 'race',
  name: 'Race to Score (e.g. Catan)',
  targetScore: { value: 10, mode: 'firstToReach' },
  entryMode: 'ledger',
  round: { ...BASE.round, minPlayers: 2 },
  ledger: { quickDeltas: [1, 2] },
};

const TEAM_CARDS: GameConfig = {
  ...BASE,
  presetId: 'teamCards',
  name: 'Team Card Game (e.g. Spades)',
  targetScore: { value: 500, mode: 'endOfRound' },
  teams: { enabled: true },
  round: { ...BASE.round, minPlayers: 2, maxPlayers: 4 },
};

// A deliberately simple Mahjong: the table agrees on each player's net points
// for the hand, entered as signed numbers that must add up to zero. Variants
// differ too much for the app to calculate hands; see docs/generalization-plan.md.
const MAHJONG: GameConfig = {
  ...BASE,
  presetId: 'mahjong',
  name: 'Mahjong',
  actions: [
    { id: 'win', label: 'Mahjong', isWin: true },
    { id: 'draw', label: 'Draw', fixedPoints: 0, lockPoints: true },
  ],
  round: {
    requireSingleWinner: false,
    allowNegativePoints: true,
    zeroSum: true,
    minPlayers: 4,
    maxPlayers: 4,
  },
};

export type Preset = {
  id: string;
  label: string;
  description: string;
  config: GameConfig;
};

export const PRESETS: Preset[] = [
  {
    id: 'rummy21',
    label: '21-Card Rummy',
    description:
      'Lowest score wins. Out at 500, with claims, scoots and a dealer.',
    config: RUMMY_21_CONFIG,
  },
  {
    id: 'rummy13',
    label: 'Rummy (13-card)',
    description:
      'Lowest score wins. Drops and wrong shows score points; out at 201. No claims.',
    config: RUMMY_13,
  },
  {
    id: 'scrabble',
    label: 'Scrabble',
    description: 'Highest score wins. Add points each turn.',
    config: SCRABBLE,
  },
  {
    id: 'cribbage',
    label: 'Cribbage',
    description: 'First to 121. Quick-add buttons for pegging.',
    config: CRIBBAGE,
  },
  {
    id: 'darts501',
    label: 'Darts 501',
    description: 'Count down from 501 to zero.',
    config: DARTS_501,
  },
  {
    id: 'race',
    label: 'Race to a score (Catan...)',
    description: 'First to the target score wins.',
    config: RACE,
  },
  {
    id: 'teamCards',
    label: 'Team card game (Spades...)',
    description: 'Teams score each round. First to 500.',
    config: TEAM_CARDS,
  },
  {
    id: 'mahjong',
    label: 'Mahjong (simple)',
    description:
      "Enter each player's net points per hand; they must add up to zero.",
    config: MAHJONG,
  },
  {
    id: 'generic',
    label: 'Plain points by round',
    description: 'Everyone enters points every round. Highest score wins.',
    config: GENERIC,
  },
];

export function getPreset(id: string): Preset | undefined {
  return PRESETS.find((preset) => preset.id === id);
}

/** A fresh, editable copy so form edits never touch the shared preset. */
export function cloneConfig(config: GameConfig): GameConfig {
  return JSON.parse(JSON.stringify(config)) as GameConfig;
}
