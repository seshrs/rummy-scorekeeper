import reducer, {
  startGame,
  addLedgerEntry,
  deleteLedgerEntry,
  setGameEnded,
  setGameState,
  setPlayerScoreForCurrentRound,
  setClaimsForCurrentRound,
  updateConfig,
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

describe('changing the rules mid-game (updateConfig)', () => {
  const play = (
    s: GameStateType,
    scores: Record<string, number>,
    winner: string,
  ) => {
    for (const [name, points] of Object.entries(scores)) {
      s = reducer(
        s,
        setPlayerScoreForCurrentRound({
          id: idOf(s, name),
          score:
            name === winner
              ? { freeOfClaims: true, points: 0, action: 'win' }
              : { freeOfClaims: false, points, action: null },
        }),
      );
    }
    return reducer(s, startNextRound());
  };

  test('lowering then raising the elimination score recomputes who is in', () => {
    let s = start(RUMMY_21_CONFIG, ['A', 'B', 'C']);
    s = play(s, { A: 0, B: 90, C: 40 }, 'A');
    expect(s.players.every((p) => p.active)).toBe(true);

    s = reducer(
      s,
      updateConfig({
        ...RUMMY_21_CONFIG,
        elimination: { enabled: true, threshold: 50 },
      }),
    );
    expect(s.players.map((p) => p.active)).toEqual([true, false, true]);
    // The blank entry for the round in progress matches their new status.
    expect(s.players[1].roundScores[1].freeOfClaims).toBe(true);

    s = reducer(s, updateConfig(RUMMY_21_CONFIG));
    expect(s.players.map((p) => p.active)).toEqual([true, true, true]);
    expect(s.players[1].roundScores[1].freeOfClaims).toBe(false);
    expect(totals(s)).toEqual([0, 90, 40]);
  });

  test('turning claims off changes totals retroactively', () => {
    let s = start(RUMMY_21_CONFIG, ['A', 'B']);
    s = reducer(s, setClaimsForCurrentRound(20));
    s = play(s, { A: 0, B: 10 }, 'A');
    expect(totals(s)).toEqual([0, 30]);
    s = reducer(
      s,
      updateConfig({ ...RUMMY_21_CONFIG, claims: { enabled: false } }),
    );
    expect(totals(s)).toEqual([0, 10]);
  });

  test('ledger totals follow a new starting score', () => {
    let s = start(preset('scrabble'), ['A', 'B']);
    s = add(s, 'A', 10);
    s = reducer(s, updateConfig({ ...preset('scrabble'), startingScore: 50 }));
    expect(totals(s)).toEqual([60, 50]);
  });

  test('the scoring style cannot change once the game started', () => {
    let s = start(preset('scrabble'), ['A', 'B']);
    const before = s.config;
    s = reducer(s, updateConfig(preset('generic')));
    expect(s.config).toBe(before);
  });

  test('is ignored before a game has started', () => {
    const s = reducer(init(), updateConfig(preset('scrabble')));
    expect(s.config).toBeUndefined();
  });
});

describe('Rummy points limit and the 13-card preset', () => {
  test('21-card Rummy flags more than 100 points for a hand', () => {
    let s = start(RUMMY_21_CONFIG, ['A', 'B']);
    const set = (name: string, score: Partial<RoundScoreType>) => {
      s = reducer(
        s,
        setPlayerScoreForCurrentRound({
          id: idOf(s, name),
          score: { freeOfClaims: false, points: 0, action: null, ...score },
        }),
      );
    };
    set('A', { action: 'win', freeOfClaims: true });
    set('B', { points: 100 });
    expect(validateRound(s, s.config!).valid).toBe(true);
    set('B', { points: 101 });
    const result = validateRound(s, s.config!);
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toMatch(/100/);
  });

  test('13-card rummy has no claims, drops score fixed points, out at 201', () => {
    let s = start(preset('rummy13'), ['A', 'B', 'C']);
    expect(selectUsesWinnerFlow(game(s))).toBe(true);
    const cfgActions = s.config!.actions.map((a) => [a.id, a.fixedPoints]);
    expect(cfgActions).toEqual([
      ['win', 0],
      ['drop', 20],
      ['middleDrop', 40],
    ]);
    const set = (name: string, score: RoundScoreType) => {
      s = reducer(
        s,
        setPlayerScoreForCurrentRound({ id: idOf(s, name), score }),
      );
    };
    set('A', { freeOfClaims: true, points: 0, action: 'win' });
    set('B', { freeOfClaims: false, points: 20, action: 'drop' });
    set('C', { freeOfClaims: false, points: 80, action: null });
    expect(selectCanCompleteRound(game(s))).toBe(true);
    s = reducer(s, setClaimsForCurrentRound(50)); // ignored: claims are off
    s = reducer(s, startNextRound());
    expect(totals(s)).toEqual([0, 20, 80]);
  });
});
