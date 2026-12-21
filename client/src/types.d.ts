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
  /** Not yet enforced by the engine (Phase 2). */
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
    minPlayers: number;
    maxPlayers?: number;
  };
  /** 'ledger' and teams are reserved for Phase 5; the engine only handles rounds. */
  entryMode: 'rounds' | 'ledger';
  teams: { enabled: false } | { enabled: true; teamSize?: number };
  showDealer: boolean;
};
