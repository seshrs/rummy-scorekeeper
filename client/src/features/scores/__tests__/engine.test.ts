import reducer, {
  startGame,
  setClaimsForCurrentRound,
  setPlayerScoreForCurrentRound,
  startNextRound,
  deleteLastRound,
} from '../../game/gameSlice';
import { RUMMY_21_CONFIG } from '../../game/config';
import {
  isEliminated,
  isGameOver,
  nextDealerIndex,
  rankPlayers,
  recompute,
  roundContribution,
  validateRound,
} from '../engine';

const cfg = (overrides: Partial<GameConfig> = {}): GameConfig => ({
  ...RUMMY_21_CONFIG,
  ...overrides,
});

const GENERIC: GameConfig = cfg({
  presetId: 'generic',
  direction: 'highestWins',
  elimination: { enabled: false },
  claims: { enabled: false },
  actions: [],
  round: {
    requireSingleWinner: false,
    allowNegativePoints: true,
    minPlayers: 1,
  },
  showDealer: false,
});

const player = (
  overrides: Partial<PlayerType> & { id: string },
): PlayerType => ({
  name: overrides.id,
  active: true,
  lastRoundPlayed: 0,
  roundScores: [],
  totalScore: 0,
  ...overrides,
});

describe('isEliminated', () => {
  test('lowestWins: out at the threshold, not before', () => {
    expect(isEliminated(499, RUMMY_21_CONFIG)).toBe(false);
    expect(isEliminated(500, RUMMY_21_CONFIG)).toBe(true);
    expect(isEliminated(900, RUMMY_21_CONFIG)).toBe(true);
    expect(isEliminated(-900, RUMMY_21_CONFIG)).toBe(false);
  });

  test('highestWins: out at -threshold', () => {
    const c = cfg({
      direction: 'highestWins',
      elimination: { enabled: true, threshold: 100 },
    });
    expect(isEliminated(-99, c)).toBe(false);
    expect(isEliminated(-100, c)).toBe(true);
    expect(isEliminated(500, c)).toBe(false);
  });

  test('never when elimination is off', () => {
    expect(isEliminated(1e9, GENERIC)).toBe(false);
  });
});

describe('roundContribution', () => {
  const score = (s: Partial<RoundScoreType>): RoundScoreType => ({
    freeOfClaims: false,
    points: 0,
    action: null,
    ...s,
  });

  test('adds claims when enabled, ignores them when disabled', () => {
    expect(roundContribution(score({ points: 7 }), 20, RUMMY_21_CONFIG)).toBe(
      27,
    );
    expect(roundContribution(score({ points: 7 }), 20, GENERIC)).toBe(7);
  });

  test('free of claims contributes nothing', () => {
    expect(
      roundContribution(
        score({ freeOfClaims: true, points: null }),
        20,
        RUMMY_21_CONFIG,
      ),
    ).toBe(0);
  });

  test('negative points are allowed to subtract', () => {
    expect(roundContribution(score({ points: -12 }), 0, GENERIC)).toBe(-12);
  });

  test('null points on a non-free player throws', () => {
    expect(() =>
      roundContribution(score({ points: null }), 0, RUMMY_21_CONFIG),
    ).toThrow();
  });
});

describe('rankPlayers', () => {
  const a = player({ id: 'a', totalScore: 10 });
  const b = player({ id: 'b', totalScore: 50 });
  const c = player({ id: 'c', totalScore: 30 });

  test('lowestWins puts the smallest total first', () => {
    expect(rankPlayers([b, c, a], RUMMY_21_CONFIG)).toEqual([a, c, b]);
  });

  test('highestWins puts the largest total first', () => {
    expect(rankPlayers([a, c, b], GENERIC)).toEqual([b, c, a]);
  });

  test('eliminated players rank below active ones, by rounds played then score', () => {
    const out1 = player({
      id: 'o1',
      active: false,
      lastRoundPlayed: 3,
      totalScore: 600,
    });
    const out2 = player({
      id: 'o2',
      active: false,
      lastRoundPlayed: 5,
      totalScore: 700,
    });
    const out3 = player({
      id: 'o3',
      active: false,
      lastRoundPlayed: 5,
      totalScore: 510,
    });
    expect(rankPlayers([out1, out2, out3, b], RUMMY_21_CONFIG)).toEqual([
      b,
      out3,
      out2,
      out1,
    ]);
  });

  test('does not mutate its input', () => {
    const input = [b, a];
    rankPlayers(input, RUMMY_21_CONFIG);
    expect(input).toEqual([b, a]);
  });
});

describe('nextDealerIndex', () => {
  const players = [
    player({ id: 'a' }),
    player({ id: 'b', active: false }),
    player({ id: 'c' }),
  ];
  test('skips eliminated players and wraps around', () => {
    expect(nextDealerIndex(players, 0)).toBe(2);
    expect(nextDealerIndex(players, 2)).toBe(0);
  });
  test('stays put when nobody is active', () => {
    expect(
      nextDealerIndex(
        players.map((p) => ({ ...p, active: false })),
        1,
      ),
    ).toBe(1);
  });
});

describe('isGameOver', () => {
  const state = (...actives: boolean[]): GameStateType => ({
    numPlayers: actives.length,
    players: actives.map((active, i) => player({ id: String(i), active })),
    claims: [0],
    currentDealerIndex: 0,
  });
  test('with elimination: when exactly one player remains', () => {
    expect(isGameOver(state(true, false, false), RUMMY_21_CONFIG)).toBe(true);
    expect(isGameOver(state(true, true, false), RUMMY_21_CONFIG)).toBe(false);
  });
  test('without elimination: never', () => {
    expect(isGameOver(state(true), GENERIC)).toBe(false);
  });
});

describe('validateRound with other rule sets', () => {
  const open = (config: GameConfig, scores: Array<Partial<RoundScoreType>>) => {
    const state: GameStateType = {
      config,
      numPlayers: scores.length,
      claims: [0],
      currentDealerIndex: 0,
      players: scores.map((s, i) =>
        player({
          id: String(i),
          roundScores: [{ freeOfClaims: false, points: 0, action: null, ...s }],
        }),
      ),
    };
    return validateRound(state, config);
  };

  test('generic: no winner and no claims are required', () => {
    expect(open(GENERIC, [{ points: 12 }, { points: -3 }]).valid).toBe(true);
  });

  test('generic: still needs points for every player', () => {
    expect(open(GENERIC, [{ points: 12 }, { points: null }]).valid).toBe(false);
  });

  test('negative points and maximum points are enforced when configured', () => {
    const strict = cfg({
      ...GENERIC,
      round: {
        requireSingleWinner: false,
        allowNegativePoints: false,
        maxPointsPerEntry: 50,
        minPlayers: 1,
      },
    });
    expect(open(strict, [{ points: 50 }, { points: 0 }]).valid).toBe(true);
    expect(open(strict, [{ points: 51 }]).valid).toBe(false);
    expect(open(strict, [{ points: -1 }]).valid).toBe(false);
  });

  test('custom actions: fixed points are enforced', () => {
    const custom = cfg({
      ...GENERIC,
      actions: [{ id: 'bonus', label: 'Bonus', fixedPoints: 25 }],
    });
    expect(open(custom, [{ action: 'bonus', points: 25 }]).valid).toBe(true);
    expect(open(custom, [{ action: 'bonus', points: 24 }]).valid).toBe(false);
  });

  test('reports human-readable errors', () => {
    const { valid, errors } = open(RUMMY_21_CONFIG, [{ points: 5 }]);
    expect(valid).toBe(false);
    expect(errors.join(' ')).toMatch(/winner/);
  });
});

describe('a non-Rummy game through the reducer', () => {
  test('highest wins, no claims, no elimination, starting score', () => {
    const config = cfg({ ...GENERIC, startingScore: 100 });
    let s = reducer(undefined, { type: '@@init' });
    s = reducer(s, startGame({ names: ['A', 'B'], config }));
    expect(s.players.map((p) => p.totalScore)).toEqual([100, 100]);

    const [a, b] = s.players;
    s = reducer(
      s,
      setPlayerScoreForCurrentRound({
        id: a.id,
        score: { freeOfClaims: false, points: 40, action: null },
      }),
    );
    s = reducer(
      s,
      setPlayerScoreForCurrentRound({
        id: b.id,
        score: { freeOfClaims: false, points: -15, action: null },
      }),
    );
    // Claims must not leak into a game that has them disabled.
    s = reducer(s, setClaimsForCurrentRound(999));
    s = reducer(s, startNextRound());
    expect(s.players.map((p) => p.totalScore)).toEqual([140, 85]);
    expect(s.players.every((p) => p.active)).toBe(true);

    s = reducer(s, deleteLastRound());
    expect(s.players.map((p) => p.totalScore)).toEqual([100, 100]);
  });
});

describe('recompute matches incremental play (randomized, seeded)', () => {
  // Small deterministic PRNG so failures are reproducible.
  const prng = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const sanitize = (state: GameStateType) => ({
    ...state,
    players: state.players.map((p) => ({ ...p, id: '' })),
  });

  for (let seed = 1; seed <= 25; seed++) {
    test(`seed ${seed}: starting a round then undoing it restores the state`, () => {
      const rand = prng(seed);
      const names = ['A', 'B', 'C', 'D'].slice(0, 2 + Math.floor(rand() * 3));
      let s = reducer(undefined, { type: '@@init' });
      s = reducer(s, startGame({ names, config: RUMMY_21_CONFIG }));

      for (let round = 0; round < 12; round++) {
        s = reducer(s, setClaimsForCurrentRound(10 * Math.floor(rand() * 4)));
        for (const p of s.players) {
          if (!p.active) continue;
          const roll = rand();
          const score: RoundScoreType =
            roll < 0.2
              ? { freeOfClaims: true, points: 0, action: 'win' }
              : roll < 0.3
                ? { freeOfClaims: false, points: 30, action: 'scoot' }
                : roll < 0.4
                  ? { freeOfClaims: false, points: 60, action: 'middleScoot' }
                  : roll < 0.45
                    ? { freeOfClaims: true, points: null, action: null }
                    : {
                        freeOfClaims: false,
                        points: Math.floor(rand() * 160),
                        action: null,
                      };
          s = reducer(s, setPlayerScoreForCurrentRound({ id: p.id, score }));
        }
        const before = sanitize(JSON.parse(JSON.stringify(s)));
        const after = reducer(s, startNextRound());

        // Undo restores exactly the previous state...
        expect(sanitize(reducer(after, deleteLastRound()))).toEqual(before);

        // ...and replaying the recorded rounds reproduces the totals,
        // activity, rounds played and dealer that incremental play built.
        const replayed = recompute(
          after.players,
          after.claims,
          after.claims.length - 1,
          RUMMY_21_CONFIG,
        );
        expect(replayed.players).toEqual(after.players);
        expect(replayed.currentDealerIndex).toBe(after.currentDealerIndex);

        s = after;
        if (s.players.filter((p) => p.active).length <= 1) break;
      }
    });
  }
});
