import { createSlice, current, PayloadAction } from '@reduxjs/toolkit';
import Chance from 'chance';

import { getConfig, normalizeGameState, RUMMY_21_CONFIG } from './config';
import {
  advancePlayer,
  isGameOver,
  isWinningScore,
  ledgerTotals,
  nextDealerIndex,
  numActivePlayers,
  recompute,
  validateRound,
} from '../scores/engine';

const chance = new Chance();

const initialState: GameStateType = {
  numPlayers: 0,
  players: [],
  claims: [],
  currentDealerIndex: 0,
};

/** Links a game's players (by position) to the room roster. */
export type RosterLink = { rosterId?: number; members?: number[] };

function startGameReducer(
  state: GameStateType,
  names: Array<string>,
  config: GameConfig,
  links: Array<RosterLink> = [],
) {
  state.config = config;
  state.uid = chance.guid();
  state.numPlayers = names.length;
  state.players = names.map<PlayerType>((playerName, index) => ({
    id: chance.guid(),
    name: playerName,
    ...(links[index]?.rosterId != null && { rosterId: links[index].rosterId }),
    ...(links[index]?.members?.length && { members: links[index].members }),
    active: true,
    lastRoundPlayed: 0,
    roundScores: [{ freeOfClaims: false, points: 0, action: null }],
    totalScore: config.startingScore ?? 0,
  }));
  state.claims = [0];
  state.currentDealerIndex = 0;
  delete state.ended;
  if (config.entryMode === 'ledger') {
    // Ledger games have no per-round entries; totals derive from the ledger.
    state.ledger = [];
    state.players.forEach((player) => {
      player.roundScores = [];
    });
  } else {
    delete state.ledger;
  }
}

export const gameSlice = createSlice({
  name: 'players',
  initialState,
  reducers: {
    startGame: (
      state,
      {
        payload,
      }: PayloadAction<{
        names: Array<string>;
        config: GameConfig;
        /** Roster links, parallel to `names`. */
        links?: Array<RosterLink>;
      }>,
    ) => {
      startGameReducer(state, payload.names, payload.config, payload.links);
    },

    /** Start a 21-card Rummy game. Kept for existing callers. */
    setPlayerNames: (state, { payload }: PayloadAction<Array<string>>) => {
      startGameReducer(state, payload, RUMMY_21_CONFIG);
    },

    setClaimsForCurrentRound: (state, { payload }: PayloadAction<number>) => {
      state.claims[state.claims.length - 1] = payload;
    },

    setPlayerScoreForCurrentRound: (
      state,
      { payload }: PayloadAction<PlayerScoreUpdatePayloadType>,
    ) => {
      const playerIndex = state.players.findIndex(
        (player) => player.id === payload.id,
      );
      if (playerIndex < 0) {
        throw new Error(
          'game reducer: setPlayerScoreForCurrentRound: Invalid player ID',
        );
      }
      state.players[playerIndex].roundScores.pop();
      state.players[playerIndex].roundScores.push(payload.score);
    },

    startNextRound: (state) => {
      const cfg = getConfig(state);
      const { players, claims } = current(state);
      const roundIdx = claims.length - 1;

      const advanced = players.map((player) =>
        advancePlayer(player, roundIdx, claims[roundIdx], cfg),
      );
      state.claims.push(0);
      state.players = advanced;
      state.currentDealerIndex = nextDealerIndex(
        advanced,
        state.currentDealerIndex,
      );
    },

    /** Reopen the previous round, discarding the round in progress. */
    deleteLastRound: (state) => {
      if (state.claims.length <= 1) {
        return;
      }
      const cfg = getConfig(state);
      const snapshot = current(state);
      const claims = snapshot.claims.slice(0, -1);
      const players = snapshot.players.map((player) => ({
        ...player,
        roundScores: player.roundScores.slice(0, -1),
      }));

      // The reopened round no longer counts toward anyone's total.
      const replayed = recompute(players, claims, claims.length - 1, cfg);
      state.claims = claims;
      state.players = replayed.players;
      state.currentDealerIndex = replayed.currentDealerIndex;
    },

    /** Ledger mode: record points for a player. */
    addLedgerEntry: {
      reducer: (state, { payload }: PayloadAction<LedgerEntryType>) => {
        const cfg = getConfig(state);
        const playerIndex = state.players.findIndex(
          (player) => player.id === payload.playerId,
        );
        if (playerIndex < 0 || !state.ledger || isGameOver(state, cfg)) {
          return;
        }
        state.ledger.push(payload);
        state.players = ledgerTotals(
          current(state).players,
          current(state).ledger ?? [],
          cfg,
        );
        if (cfg.ledger?.turnOrder) {
          state.currentDealerIndex = (playerIndex + 1) % state.players.length;
        }
      },
      // IDs and timestamps are generated here so the reducer stays pure.
      prepare: (entry: Omit<LedgerEntryType, 'id' | 'at'>) => ({
        payload: { ...entry, id: chance.guid(), at: Date.now() },
      }),
    },

    /** Ledger mode: remove one entry (the last one by default). */
    deleteLedgerEntry: (
      state,
      { payload }: PayloadAction<string | undefined>,
    ) => {
      if (!state.ledger || state.ledger.length === 0) {
        return;
      }
      const cfg = getConfig(state);
      const index =
        payload == null
          ? state.ledger.length - 1
          : state.ledger.findIndex((entry) => entry.id === payload);
      if (index < 0) {
        return;
      }
      const [removed] = state.ledger.splice(index, 1);
      state.players = ledgerTotals(
        current(state).players,
        current(state).ledger ?? [],
        cfg,
      );
      if (cfg.ledger?.turnOrder && index === state.ledger.length) {
        // The last entry was undone: it is that player's turn again.
        const seat = state.players.findIndex((p) => p.id === removed.playerId);
        if (seat >= 0) state.currentDealerIndex = seat;
      }
    },

    /**
     * Change the rules of the game in progress. Totals, who is still in, and
     * the dealer are recomputed from what was already scored. The scoring
     * style (rounds or ledger) cannot change mid-game.
     */
    updateConfig: (state, { payload }: PayloadAction<GameConfig>) => {
      const old = getConfig(state);
      if (state.players.length === 0 || payload.entryMode !== old.entryMode) {
        return;
      }
      state.config = payload;
      const snapshot = current(state);
      if (payload.entryMode === 'ledger') {
        state.players = ledgerTotals(
          snapshot.players,
          snapshot.ledger ?? [],
          payload,
        );
        return;
      }
      const openRound = snapshot.claims.length - 1;
      const replayed = recompute(
        snapshot.players,
        snapshot.claims,
        openRound,
        payload,
      );
      state.players = replayed.players.map((player) => {
        // Players who are newly in or out get a matching blank entry for the
        // round in progress (as startNextRound would have given them).
        const entry = player.roundScores[openRound];
        const autoFree = entry.points === 0 && entry.action == null;
        if (player.active && entry.freeOfClaims && autoFree) {
          return {
            ...player,
            roundScores: player.roundScores.map((s, i) =>
              i === openRound ? { ...s, freeOfClaims: false } : s,
            ),
          };
        }
        if (!player.active && !entry.freeOfClaims && autoFree) {
          return {
            ...player,
            roundScores: player.roundScores.map((s, i) =>
              i === openRound ? { ...s, freeOfClaims: true } : s,
            ),
          };
        }
        return player;
      });
      state.currentDealerIndex = replayed.currentDealerIndex;
    },

    /** End the game by hand (or resume it with `false`). */
    setGameEnded: (state, { payload }: PayloadAction<boolean>) => {
      if (payload) {
        state.ended = true;
      } else {
        delete state.ended;
      }
    },

    resetGame: () => initialState,

    /**
     * Consider using other reducers instead, this is meant for remote updates.
     */
    setGameState: (state, { payload }: PayloadAction<GameStateType>) => {
      const next = normalizeGameState(payload);
      if (!next) {
        console.warn('Ignoring game state with an unsupported config version');
        return;
      }
      state.config = next.config;
      state.numPlayers = next.numPlayers;
      state.players = next.players;
      state.claims = next.claims;
      state.currentDealerIndex = next.currentDealerIndex;
      state.ended = next.ended;
      state.ledger = next.ledger;
    },
  },
});

export const {
  startGame,
  setPlayerNames,
  setClaimsForCurrentRound,
  setPlayerScoreForCurrentRound,
  startNextRound,
  deleteLastRound,
  setGameState,
  resetGame,
  addLedgerEntry,
  deleteLedgerEntry,
  setGameEnded,
  updateConfig,
} = gameSlice.actions;

type RootGame = { game: GameStateType };

// Selectors
export const selectGameHasBegun = ({ game }: RootGame) =>
  game.players.length !== 0;
export const selectConfig = ({ game }: RootGame) => getConfig(game);
export const selectRound = ({ game }: RootGame) => game.claims.length;
export const selectCurrentDealerIndex = ({ game }: RootGame) =>
  game.currentDealerIndex;
export const selectClaims = ({ game }: RootGame) => game.claims;
export const selectPlayers = ({ game }: RootGame) => game.players;
export const selectCurrentRoundClaims = ({ game }: RootGame) =>
  game.claims[game.claims.length - 1];
export const selectNumActivePlayers = ({ game }: RootGame) =>
  numActivePlayers(game.players);
export const selectIsGameOver = ({ game }: RootGame) =>
  isGameOver(game, getConfig(game));
export const selectCurrentRoundOver = ({ game }: RootGame) => {
  const currentRoundIndex = selectRound({ game }) - 1;
  const cfg = getConfig(game);
  return game.players.some((player) =>
    isWinningScore(player.roundScores[currentRoundIndex], cfg),
  );
};
export const selectIsLedger = ({ game }: RootGame) =>
  getConfig(game).entryMode === 'ledger';
export const selectLedger = ({ game }: RootGame) => game.ledger ?? [];
export const selectIsEnded = ({ game }: RootGame) => !!game.ended;
/** Rummy-style rounds: someone must win before the others enter points. */
export const selectUsesWinnerFlow = ({ game }: RootGame) => {
  const cfg = getConfig(game);
  return (
    cfg.entryMode === 'rounds' &&
    cfg.round.requireSingleWinner &&
    cfg.actions.some((action) => action.isWin)
  );
};
/** Whether there is anything for a viewer to look at yet. */
export const selectHasScores = ({ game }: RootGame) =>
  getConfig(game).entryMode === 'ledger'
    ? (game.ledger ?? []).length > 0
    : game.claims.length > 1;
export const selectAreCurrentRoundScoresValid = ({ game }: RootGame) =>
  validateRound(game, getConfig(game)).valid;

/** The "Complete round" button is enabled. */
export const selectCanCompleteRound = (root: RootGame) =>
  !selectIsGameOver(root) &&
  (selectUsesWinnerFlow(root) ? selectCurrentRoundOver(root) : true) &&
  selectAreCurrentRoundScoresValid(root);

export default gameSlice.reducer;
