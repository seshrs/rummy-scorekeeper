import reducer, {
  startGame,
  addLedgerEntry,
  deleteLedgerEntry,
  setGameEnded,
  setGameState,
  setPlayerScoreForCurrentRound,
  startNextRound,
  deleteLastRound,
  selectIsGameOver,
  selectCanCompleteRound,
  selectHasScores,
  selectUsesWinnerFlow,
} from '../gameSlice';
import { getPreset, cloneConfig } from '../presets';
import { leaders, validateRound } from '../../scores/engine';
import { RUMMY_21_CONFIG } from '../config';

const preset = (id: string) => cloneConfig(getPreset(id)!.config);
const init = () => reducer(undefined, { type: '@@init' });
const game = (s: GameStateType) => ({ game: s });

function start(config: GameConfig, names = ['A', 'B', 'C']) {
  return reducer(init(), startGame({ names, config }));
}
const idOf = (s: GameStateType, name: string) =>
  s.players.find((p) => p.name === name)!.id;
const add = (s: GameStateType, name: string, delta: number) =>
  reducer(s, addLedgerEntry({ playerId: idOf(s, name), delta }));
const totals = (s: GameStateType) => s.players.map((p) => p.totalScore);

describe('ledger mode', () => {
  test('starts with an empty ledger and no round scores', () => {
    const s = start(preset('scrabble'));
    expect(s.ledger).toEqual([]);
    expect(s.players.every((p) => p.roundScores.length === 0)).toBe(true);
    expect(selectHasScores(game(s))).toBe(false);
  });

  test('totals are derived from entries; undo and delete recompute', () => {
    let s = start(preset('scrabble'));
    s = add(s, 'A', 12);
    s = add(s, 'B', 30);
    s = add(s, 'A', 8);
    expect(totals(s)).toEqual([20, 30, 0]);
    expect(selectHasScores(game(s))).toBe(true);

    s = reducer(s, deleteLedgerEntry(undefined)); // undo last
    expect(totals(s)).toEqual([12, 30, 0]);

    const firstId = s.ledger![0].id;
    s = reducer(s, deleteLedgerEntry(firstId)); // delete from the middle
    expect(totals(s)).toEqual([0, 30, 0]);
  });

  test('entries have unique ids and timestamps', () => {
    let s = start(preset('scrabble'));
    s = add(s, 'A', 1);
    s = add(s, 'A', 1);
    expect(new Set(s.ledger!.map((e) => e.id)).size).toBe(2);
    expect(s.ledger![0].at).toBeGreaterThan(0);
  });

  test('turn order advances after each entry and returns on undo', () => {
    let s = start(preset('scrabble'));
    expect(s.currentDealerIndex).toBe(0);
    s = add(s, 'A', 5);
    expect(s.currentDealerIndex).toBe(1);
    s = add(s, 'B', 5);
    s = add(s, 'C', 5);
    expect(s.currentDealerIndex).toBe(0); // wraps
    s = reducer(s, deleteLedgerEntry(undefined));
    expect(s.currentDealerIndex).toBe(2); // C's turn again
  });

  test('turn order stays put when turnOrder is off', () => {
    let s = start(preset('race'));
    s = add(s, 'B', 1);
    expect(s.currentDealerIndex).toBe(0);
  });

  test('first to the target score ends the game and blocks more entries', () => {
    let s = start(preset('cribbage'), ['A', 'B']);
    s = add(s, 'A', 120);
    expect(selectIsGameOver(game(s))).toBe(false);
    s = add(s, 'B', 50);
    s = add(s, 'A', 1);
    expect(selectIsGameOver(game(s))).toBe(true);
    expect(leaders(s.players, s.config!).map((p) => p.name)).toEqual(['A']);

    const before = totals(s);
    s = add(s, 'B', 5);
    expect(totals(s)).toEqual(before);

    // Undoing the winning entry reopens the game.
    s = reducer(s, deleteLedgerEntry(undefined));
    expect(selectIsGameOver(game(s))).toBe(false);
  });

  test('countdown games start high and finish at or below the target', () => {
    let s = start(preset('darts501'), ['A', 'B']);
    expect(totals(s)).toEqual([501, 501]);
    s = add(s, 'A', -100);
    expect(totals(s)).toEqual([401, 501]);
    s = add(s, 'A', -401);
    expect(selectIsGameOver(game(s))).toBe(true);
    expect(leaders(s.players, s.config!).map((p) => p.name)).toEqual(['A']);
  });

  test('a new game clears the previous ledger and end flag', () => {
    let s = start(preset('scrabble'));
    s = add(s, 'A', 3);
    s = reducer(s, setGameEnded(true));
    s = reducer(s, startGame({ names: ['X', 'Y'], config: RUMMY_21_CONFIG }));
    expect(s.ledger).toBeUndefined();
    expect(s.ended).toBeUndefined();
  });

  test('ledger state survives the remote setGameState round trip', () => {
    let s = start(preset('scrabble'));
    s = add(s, 'A', 3);
    const remote = reducer(init(), setGameState(JSON.parse(JSON.stringify(s))));
    expect(remote.ledger).toEqual(s.ledger);
    expect(remote.config).toEqual(s.config);
  });
});

describe('ending a game by hand', () => {
  test('End game and resume', () => {
    let s = start(preset('scrabble'));
    expect(selectIsGameOver(game(s))).toBe(false);
    s = reducer(s, setGameEnded(true));
    expect(selectIsGameOver(game(s))).toBe(true);
    s = reducer(s, setGameEnded(false));
    expect(selectIsGameOver(game(s))).toBe(false);
  });
});

describe('rounds mode without a winner (generic / team cards)', () => {
  const enter = (s: GameStateType, name: string, points: number | null) =>
    reducer(
      s,
      setPlayerScoreForCurrentRound({
        id: idOf(s, name),
        score: { freeOfClaims: false, points, action: null },
      }),
    );

  test('uses the points-only flow and can complete once scores are valid', () => {
    let s = start(preset('generic'), ['A', 'B']);
    expect(selectUsesWinnerFlow(game(s))).toBe(false);
    s = enter(s, 'A', 10);
    s = enter(s, 'B', null);
    expect(selectCanCompleteRound(game(s))).toBe(false);
    s = enter(s, 'B', -4);
    expect(selectCanCompleteRound(game(s))).toBe(true);
    s = reducer(s, startNextRound());
    expect(totals(s)).toEqual([10, -4]);
  });

  test('a target score ends the game when the round completes', () => {
    let s = start(preset('teamCards'), ['Us', 'Them']);
    s = enter(s, 'Us', 480);
    s = enter(s, 'Them', 300);
    s = reducer(s, startNextRound());
    expect(selectIsGameOver(game(s))).toBe(false);
    s = enter(s, 'Us', 25);
    s = enter(s, 'Them', 190);
    s = reducer(s, startNextRound());
    expect(selectIsGameOver(game(s))).toBe(true);
    expect(leaders(s.players, s.config!).map((p) => p.name)).toEqual(['Us']);

    s = reducer(s, deleteLastRound());
    expect(selectIsGameOver(game(s))).toBe(false);
  });

  test('starting scores apply and survive undo', () => {
    const config = { ...preset('generic'), startingScore: 25000 };
    let s = start(config, ['A', 'B']);
    s = enter(s, 'A', 1000);
    s = enter(s, 'B', -1000);
    s = reducer(s, startNextRound());
    expect(totals(s)).toEqual([26000, 24000]);
    s = reducer(s, deleteLastRound());
    expect(totals(s)).toEqual([25000, 25000]);
  });
});

describe('Mahjong preset (zero-sum)', () => {
  test('points must add up to zero', () => {
    let s = start(preset('mahjong'), ['E', 'S', 'W', 'N']);
    const enter = (name: string, points: number) => {
      s = reducer(
        s,
        setPlayerScoreForCurrentRound({
          id: idOf(s, name),
          score: { freeOfClaims: false, points, action: null },
        }),
      );
    };
    enter('E', 30);
    enter('S', -10);
    enter('W', -10);
    enter('N', -5);
    const bad = validateRound(s, s.config!);
    expect(bad.valid).toBe(false);
    expect(bad.errors.join(' ')).toMatch(/zero/);

    enter('N', -10);
    expect(validateRound(s, s.config!).valid).toBe(true);
    expect(selectCanCompleteRound(game(s))).toBe(true);
  });

  test('a draw is an action with zero points', () => {
    const cfg = preset('mahjong');
    expect(cfg.actions.find((a) => a.id === 'draw')?.fixedPoints).toBe(0);
  });
});
