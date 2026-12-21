/**
 * GOLDEN MASTER for the 21-card Rummy reducer and selectors.
 *
 * These tests pin the behavior of `gameSlice` exactly as it was before the
 * scorekeeper was generalized (see docs/generalization-plan.md). After the
 * refactor, the "golden game" snapshot and the explicit assertions must pass
 * unchanged, which is the guarantee that existing Rummy behavior is preserved.
 *
 * The final describe block changed deliberately in Phase 1 task 6 (dealer after
 * an undo that revives a player); everything else is unchanged from Phase 0.
 */
import reducer, {
  setPlayerNames,
  setClaimsForCurrentRound,
  setPlayerScoreForCurrentRound,
  startNextRound,
  deleteLastRound,
  selectRound,
  selectCurrentDealerIndex,
  selectNumActivePlayers,
  selectIsGameOver,
  selectCurrentRoundOver,
  selectAreCurrentRoundScoresValid,
  selectGameHasBegun,
} from '../gameSlice';

type Game = GameStateType;
type Action = Parameters<typeof reducer>[1];

const MAX_SCORE = 500;

const init = (): Game => reducer(undefined, { type: '@@init' } as Action);

/** Scripted game driver. Player ids are random, so we address players by name. */
class Driver {
  state: Game = init();

  dispatch(action: Action) {
    this.state = reducer(this.state, action);
  }

  begin(names: string[]) {
    this.dispatch(setPlayerNames(names));
  }

  idOf(name: string) {
    const player = this.state.players.find((p) => p.name === name);
    if (!player) throw new Error(`no player ${name}`);
    return player.id;
  }

  score(name: string, score: Partial<RoundScoreType>) {
    this.dispatch(
      setPlayerScoreForCurrentRound({
        id: this.idOf(name),
        score: { freeOfClaims: false, points: 0, action: null, ...score },
      }),
    );
  }

  // The payloads below mirror what GameInputPlayerCard dispatches.
  win(name: string) {
    this.score(name, { action: 'win', points: 0, freeOfClaims: true });
  }
  scoot(name: string) {
    this.score(name, { action: 'scoot', points: 30 });
  }
  middleScoot(name: string) {
    this.score(name, { action: 'middleScoot', points: 60 });
  }
  points(name: string, points: number | null) {
    this.score(name, { points });
  }
  freeOfClaims(name: string) {
    this.score(name, { freeOfClaims: true, points: null });
  }

  claims(claims: number) {
    this.dispatch(setClaimsForCurrentRound(claims));
  }
  next() {
    this.dispatch(startNextRound());
  }
  undo() {
    this.dispatch(deleteLastRound());
  }

  player(name: string) {
    return this.state.players.find((p) => p.name === name) as PlayerType;
  }
  total(name: string) {
    return this.player(name).totalScore;
  }
  dealerName() {
    return this.state.players[selectCurrentDealerIndex({ game: this.state })]
      .name;
  }

  /** Stable, id-free summary of the full state and all selectors. */
  summary() {
    const game = { game: this.state };
    return {
      round: selectRound(game),
      dealer: selectCurrentDealerIndex(game),
      claims: this.state.claims,
      activePlayers: selectNumActivePlayers(game),
      gameOver: selectIsGameOver(game),
      roundOver: selectCurrentRoundOver(game),
      scoresValid: selectAreCurrentRoundScoresValid(game),
      players: this.state.players.map((p) => ({
        name: p.name,
        total: p.totalScore,
        active: p.active,
        lastRoundPlayed: p.lastRoundPlayed,
        roundScores: p.roundScores,
      })),
    };
  }
}

/** Deep copy, so later reducer calls cannot alias a saved state. */
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** Strip random ids so two states can be compared by content. */
const withoutIds = (state: Game) => ({
  ...state,
  players: state.players.map((p) => ({ ...p, id: '' })),
});

describe('gameSlice golden master: 21-card Rummy', () => {
  test('initial state', () => {
    const state = init();
    expect(state).toEqual({
      numPlayers: 0,
      players: [],
      claims: [],
      currentDealerIndex: 0,
    });
    expect(selectGameHasBegun({ game: state })).toBe(false);
  });

  test('setPlayerNames starts round 1 with everyone active at zero', () => {
    const g = new Driver();
    g.begin(['A', 'B', 'C']);
    expect(selectGameHasBegun({ game: g.state })).toBe(true);
    expect(g.state.numPlayers).toBe(3);
    expect(g.state.claims).toEqual([0]);
    expect(g.state.currentDealerIndex).toBe(0);
    expect(new Set(g.state.players.map((p) => p.id)).size).toBe(3);
    for (const p of g.state.players) {
      expect(p).toMatchObject({
        active: true,
        lastRoundPlayed: 0,
        totalScore: 0,
        roundScores: [{ freeOfClaims: false, points: 0, action: null }],
      });
    }
  });

  test('golden game: claims, scoots, free-of-claims, undo, eliminations, game over', () => {
    const g = new Driver();
    const steps: Record<string, unknown> = {};
    const snap = (label: string) => {
      steps[label] = g.summary();
    };

    g.begin(['A', 'B', 'C', 'D']);
    snap('00 begin');

    // Round 1: no claims. A wins, B 40, C scoots, D 25.
    g.win('A');
    g.points('B', 40);
    g.scoot('C');
    g.points('D', 25);
    snap('01 round 1 scored');
    expect(selectAreCurrentRoundScoresValid({ game: g.state })).toBe(true);
    g.next();
    snap('02 round 2 begins');
    expect([g.total('A'), g.total('B'), g.total('C'), g.total('D')]).toEqual([
      0, 40, 30, 25,
    ]);
    expect(g.dealerName()).toBe('B');

    // Round 2: claims of 20. B wins, A 15, C middle-scoots, D free of claims.
    g.claims(20);
    g.win('B');
    g.points('A', 15);
    g.middleScoot('C');
    g.freeOfClaims('D');
    snap('03 round 2 scored');
    const beforeRound2Ends = clone(g.state);
    g.next();
    snap('04 round 3 begins');
    // Claims are added for every non-free player, including scooters.
    expect([g.total('A'), g.total('B'), g.total('C'), g.total('D')]).toEqual([
      35, 40, 110, 25,
    ]);

    // Undo: starting a round and deleting it restores the previous state.
    g.undo();
    snap('05 after undo');
    expect(withoutIds(g.state)).toEqual(withoutIds(beforeRound2Ends));
    g.next();
    snap('06 round 3 begins again');

    // Rounds 3..: A always wins; everyone else takes 100 points and growing
    // claims until only A is left.
    let round = 3;
    while (!selectIsGameOver({ game: g.state }) && round < 30) {
      g.claims(10 * round);
      g.win('A');
      for (const p of g.state.players) {
        if (p.name !== 'A' && p.active) g.points(p.name, 100);
      }
      snap(`${String(round * 2 + 1).padStart(2, '0')} round ${round} scored`);
      g.next();
      snap(
        `${String(round * 2 + 2).padStart(2, '0')} round ${round + 1} begins`,
      );
      round += 1;
    }

    expect(selectIsGameOver({ game: g.state })).toBe(true);
    expect(selectNumActivePlayers({ game: g.state })).toBe(1);
    expect(g.player('A').active).toBe(true);
    expect(g.total('A')).toBe(35);
    for (const name of ['B', 'C', 'D']) {
      expect(g.player(name).active).toBe(false);
      expect(g.total(name)).toBeGreaterThanOrEqual(MAX_SCORE);
    }
    // The dealer is never an eliminated player.
    expect(g.player(g.dealerName()).active).toBe(true);

    expect(steps).toMatchSnapshot();
  });

  test('elimination happens at exactly MAX_SCORE (500), not before', () => {
    const g = new Driver();
    g.begin(['A', 'B', 'C']);
    g.win('A');
    g.points('B', 10);
    g.points('C', 499);
    g.next();
    expect(g.player('C')).toMatchObject({ totalScore: 499, active: true });

    g.win('A');
    g.points('B', 10);
    g.points('C', 1);
    g.next();
    expect(g.player('C')).toMatchObject({ totalScore: 500, active: false });
    // Eliminated players are marked free of claims in later rounds.
    const roundScores = g.player('C').roundScores;
    expect(roundScores[roundScores.length - 1].freeOfClaims).toBe(true);
    // Their lastRoundPlayed stops advancing.
    expect(g.player('C').lastRoundPlayed).toBe(2);
    expect(g.player('A').lastRoundPlayed).toBe(2);
  });

  test('claims apply to everyone except the winner and free-of-claims players', () => {
    const g = new Driver();
    g.begin(['A', 'B', 'C']);
    g.claims(30);
    g.win('A');
    g.points('B', 0);
    g.freeOfClaims('C');
    g.next();
    expect(g.total('A')).toBe(0);
    expect(g.total('B')).toBe(30);
    expect(g.total('C')).toBe(0);
  });

  test('calculating totals throws when a non-free player has null points', () => {
    const g = new Driver();
    g.begin(['A', 'B']);
    g.win('A');
    g.points('B', null);
    expect(() => g.next()).toThrow('expected non-null points');
  });

  test('unknown player id throws', () => {
    const g = new Driver();
    g.begin(['A', 'B']);
    expect(() =>
      reducer(
        g.state,
        setPlayerScoreForCurrentRound({
          id: 'nope',
          score: { freeOfClaims: false, points: 1, action: null },
        }),
      ),
    ).toThrow('Invalid player ID');
  });

  describe('selectAreCurrentRoundScoresValid', () => {
    const fresh = () => {
      const g = new Driver();
      g.begin(['A', 'B', 'C']);
      return g;
    };
    const valid = (g: Driver) =>
      selectAreCurrentRoundScoresValid({ game: g.state });

    test('invalid until there is exactly one winner', () => {
      const g = fresh();
      expect(valid(g)).toBe(false);
      g.win('A');
      expect(valid(g)).toBe(true);
      g.win('B');
      expect(valid(g)).toBe(false);
    });

    test('claims must be a non-negative multiple of 10', () => {
      const g = fresh();
      g.win('A');
      for (const [claims, ok] of [
        [0, true],
        [10, true],
        [20, true],
        [5, false],
        [15, false],
        [-10, false],
      ] as Array<[number, boolean]>) {
        g.claims(claims);
        expect(valid(g)).toBe(ok);
      }
    });

    test('active non-free players need non-null points', () => {
      const g = fresh();
      g.win('A');
      g.points('B', null);
      expect(valid(g)).toBe(false);
      g.points('B', 12);
      expect(valid(g)).toBe(true);
      g.freeOfClaims('C');
      expect(valid(g)).toBe(true);
    });

    test('scoot must be 30 points and middle scoot 60', () => {
      const g = fresh();
      g.win('A');
      g.score('B', { action: 'scoot', points: 31 });
      expect(valid(g)).toBe(false);
      g.score('B', { action: 'scoot', points: 30 });
      expect(valid(g)).toBe(true);
      g.score('C', { action: 'middleScoot', points: 30 });
      expect(valid(g)).toBe(false);
      g.score('C', { action: 'middleScoot', points: 60 });
      expect(valid(g)).toBe(true);
    });

    test('a winner must be marked free of claims', () => {
      const g = fresh();
      g.score('A', { action: 'win', points: 0, freeOfClaims: false });
      expect(valid(g)).toBe(false);
    });

    test('an eliminated player cannot be the winner', () => {
      const g = fresh();
      g.win('A');
      g.points('B', 500);
      g.points('C', 1);
      g.next();
      expect(g.player('B').active).toBe(false);
      g.win('B');
      expect(valid(g)).toBe(false);
    });
  });

  test('selectCurrentRoundOver is true once someone has won', () => {
    const g = new Driver();
    g.begin(['A', 'B']);
    expect(selectCurrentRoundOver({ game: g.state })).toBe(false);
    g.win('B');
    expect(selectCurrentRoundOver({ game: g.state })).toBe(true);
  });

  test('dealer rotates one seat per round and skips eliminated players', () => {
    const g = new Driver();
    g.begin(['A', 'B', 'C', 'D']);
    const dealers = [g.dealerName()];
    // B is eliminated at the end of round 1; the others are not.
    g.win('A');
    g.points('B', 500);
    g.points('C', 5);
    g.points('D', 5);
    g.next();
    dealers.push(g.dealerName());
    for (let i = 0; i < 4; i++) {
      g.win('A');
      g.points('C', 5);
      g.points('D', 5);
      g.next();
      dealers.push(g.dealerName());
    }
    // Round 2 dealer would be B, who is out, so C deals instead.
    expect(dealers).toEqual(['A', 'C', 'D', 'A', 'C', 'D']);
  });

  test('undo of a plain round restores totals, scores, and the dealer', () => {
    const g = new Driver();
    g.begin(['A', 'B', 'C']);
    g.claims(10);
    g.win('A');
    g.points('B', 25);
    g.scoot('C');
    const before = clone(g.state);
    g.next();
    expect(g.dealerName()).toBe('B');
    g.undo();
    expect(withoutIds(g.state)).toEqual(withoutIds(before));
    expect(selectRound({ game: g.state })).toBe(1);
  });

  describe('undo that revives an eliminated player', () => {
    /**
     * Rounds: R1 dealer A, R2 dealer B, R3 dealer C. C is eliminated when
     * round 3 ends and the deal passes to A. Undoing round 3's end revives C
     * and the dealer returns to C (index 2).
     *
     * Before Phase 1 task 6 this was a bug: `deleteLastRound` walked the
     * dealer backwards before recomputing who was active, so it landed on B
     * (index 1). Undo now replays the game, which fixes it; this is the one
     * deliberate change to the golden master.
     */
    test('rewinds the dealer to the seat that dealt the undone round', () => {
      const g = new Driver();
      g.begin(['A', 'B', 'C']);
      g.win('A');
      g.points('B', 10);
      g.points('C', 400);
      g.next();
      g.win('B');
      g.points('A', 10);
      g.points('C', 99);
      g.next();
      expect(g.total('C')).toBe(499);
      expect(g.dealerName()).toBe('C');

      g.win('A');
      g.points('B', 5);
      g.points('C', 1);
      g.next();
      expect(g.player('C')).toMatchObject({ totalScore: 500, active: false });
      expect(g.dealerName()).toBe('A');

      g.undo();
      // Totals and the revived player are correct...
      expect(g.player('C')).toMatchObject({ totalScore: 499, active: true });
      expect(selectRound({ game: g.state })).toBe(3);
      // ...and the dealer is C (index 2) again.
      expect(selectCurrentDealerIndex({ game: g.state })).toBe(2);
    });
  });
});
