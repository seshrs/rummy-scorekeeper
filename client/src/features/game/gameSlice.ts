import { createSlice, current, PayloadAction } from '@reduxjs/toolkit';
import Chance from 'chance';

import { getConfig, normalizeGameState, RUMMY_21_CONFIG } from './config';
import {
  advancePlayer,
  isGameOver,
  isWinningScore,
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

function startGameReducer(
  state: GameStateType,
  names: Array<string>,
  config: GameConfig,
) {
  state.config = config;
  state.numPlayers = names.length;
  state.players = names.map<PlayerType>((playerName) => ({
    id: chance.guid(),
    name: playerName,
    active: true,
    lastRoundPlayed: 0,
    roundScores: [{ freeOfClaims: false, points: 0, action: null }],
    totalScore: config.startingScore ?? 0,
  }));
  state.claims = [0];
  state.currentDealerIndex = 0;
}

export const gameSlice = createSlice({
  name: 'players',
  initialState,
  reducers: {
    startGame: (
      state,
      { payload }: PayloadAction<{ names: Array<string>; config: GameConfig }>,
    ) => {
      startGameReducer(state, payload.names, payload.config);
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
export const selectAreCurrentRoundScoresValid = ({ game }: RootGame) =>
  validateRound(game, getConfig(game)).valid;

export default gameSlice.reducer;
