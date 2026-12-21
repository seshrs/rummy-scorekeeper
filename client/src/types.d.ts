declare type PlayerType = {
  id: string;
  name: string;
  active: boolean;
  lastRoundPlayed: number;
  roundScores: Array<RoundScoreType>;
  totalScore: number;
};

declare type RoundScoreType = {
  freeOfClaims: boolean;
  points: number | null;
  action: ActionType | null;
};

/** An `actions[].id` from the game's `GameConfig` (Rummy: win, scoot, middleScoot). */
declare type ActionType = string;

declare type PlayerScoreUpdatePayloadType = {
  id: string;
  score: RoundScoreType;
};

type GameStateType = {
  /** Absent in games that predate configurable rules: those are 21-card Rummy. */
  config?: GameConfig;
  /** The scorekeeper ended the game manually. */
  ended?: boolean;
  /** Ledger-mode entries (see GameConfig.entryMode). Totals derive from these. */
  ledger?: Array<LedgerEntryType>;
  numPlayers: number;
  players: Array<PlayerType>;
  claims: Array<number>;
  currentDealerIndex: number;
};

declare type ServerResponseStatus =
  'ready' | 'pending' | 'error' | 'uninitialized';

declare type ClientRole = 'scorekeeper' | 'viewer';

declare type ModalPropsType = {
  title: string;
  description: string;
  cancelText: string;
  okText: string;
  onOk: () => void;
};

/*****************************/
/*  Game configuration       */
/*  (docs/generalization-plan.md) */
/*****************************/

declare type ScoringDirection = 'lowestWins' | 'highestWins';

/** A per-round button/action a player can take (Win, Scoot, Mahjong...). */
declare type RoundActionConfig = {
  /** Stable key stored in `RoundScoreType.action`. */
  id: string;
  label: string;
  /** Points auto-filled when chosen. Omit => the user enters points. */
  fixedPoints?: number;
  /** Marks this player as the round's winner. */
  isWin?: boolean;
  /** The player takes no claim penalty this round (Rummy win). */
  freeOfClaims?: boolean;
  /** The points input is hidden once chosen. */
  lockPoints?: boolean;
};

declare type ClaimsConfig =
  { enabled: false } | { enabled: true; step: number; label?: string };

declare type EliminationConfig =
  | { enabled: false }
  // 'lowestWins': out when total >= threshold.
  // 'highestWins': out when total <= -threshold.
  | { enabled: true; threshold: number };

declare type GameConfig = {
  /** Schema version; clients ignore configs newer than they understand. */
  version: 1;
  presetId: string;
  name: string;
  direction: ScoringDirection;
  /** Score everyone starts with. Default 0. */
  startingScore?: number;
  /**
   * Ends the game when any player reaches it. 'firstToReach' and 'endOfRound'
   * mean total >= value (rounds are checked when a round completes);
   * 'reachOrPass' means total <= value (countdown games such as darts).
   */
  targetScore?: {
    value: number;
    mode: 'firstToReach' | 'endOfRound' | 'reachOrPass';
  };
  elimination: EliminationConfig;
  claims: ClaimsConfig;
  /** Per-round actions. An empty list means plain points entry. */
  actions: RoundActionConfig[];
  round: {
    requireSingleWinner: boolean;
    allowNegativePoints: boolean;
    maxPointsPerEntry?: number;
    /** Every round's points must add up to zero (e.g. Mahjong payments). */
    zeroSum?: boolean;
    minPlayers: number;
    maxPlayers?: number;
  };
  /**
   * 'rounds': everyone scores each round. 'ledger': running per-turn entries
   * with no rounds (Scrabble, Cribbage, darts...).
   */
  entryMode: 'rounds' | 'ledger';
  ledger?: {
    /** One-tap amounts shown on each player's card. */
    quickDeltas?: number[];
    /** Highlight whose turn it is and advance after each entry. */
    turnOrder?: boolean;
    /** Entries are subtracted from the total (countdown games). */
    countdown?: boolean;
  };
  /**
   * Each scoring unit ("player") is a team. The engine does not care: teams
   * are modelled as players, this only changes the wording in the UI.
   */
  teams: { enabled: false } | { enabled: true };
  showDealer: boolean;
};

declare type LedgerEntryType = {
  id: string;
  playerId: string;
  /** Signed effect on the player's total. */
  delta: number;
  note?: string;
  /** Epoch milliseconds. */
  at: number;
};
