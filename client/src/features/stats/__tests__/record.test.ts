import reducer, {
  addLedgerEntry,
  deleteLedgerEntry,
  setGameEnded,
  startGame,
} from '../../game/gameSlice';
import { cloneConfig, getPreset } from '../../game/presets';
import { buildGameRecord, gameKeyOf } from '../record';

const preset = (id: string) => cloneConfig(getPreset(id)!.config);
const init = () => reducer(undefined, { type: '@@init' });
const idOf = (s: GameStateType, name: string) =>
  s.players.find((p) => p.name === name)!.id;

function scrabble() {
  let s = reducer(
    init(),
    startGame({
      names: ['Al', 'Bo', 'Guest'],
      config: preset('scrabble'),
      links: [{ rosterId: 7 }, { rosterId: 9 }, {}],
    }),
  );
  s = reducer(s, addLedgerEntry({ playerId: idOf(s, 'Al'), delta: 120 }));
  s = reducer(s, addLedgerEntry({ playerId: idOf(s, 'Bo'), delta: 90 }));
  return s;
}

describe('buildGameRecord', () => {
  test('nothing to record while the game is in progress', () => {
    expect(buildGameRecord(scrabble())).toBeNull();
  });

  test('games without an id (saved before statistics) are never recorded', () => {
    const s = reducer(scrabble(), setGameEnded(true));
    const { uid, ...legacy } = s;
    expect(uid).toBeTruthy();
    expect(buildGameRecord(legacy as GameStateType)).toBeNull();
  });

  test('an ended game records scores, winners and roster links', () => {
    const s = reducer(scrabble(), setGameEnded(true));
    const record = buildGameRecord(s, 1234)!;
    expect(record.uid).toBe(s.uid);
    expect(record.gameKey).toBe('scrabble');
    expect(record.lowerWins).toBe(false);
    expect(record.endedAt).toBe(1234);
    expect(record.players).toEqual([
      { name: 'Al', rosterId: 7, members: [], score: 120, won: true },
      { name: 'Bo', rosterId: 9, members: [], score: 90, won: false },
      { name: 'Guest', rosterId: null, members: [], score: 0, won: false },
    ]);
  });

  test('ties share the win', () => {
    let s = scrabble();
    s = reducer(s, addLedgerEntry({ playerId: idOf(s, 'Bo'), delta: 30 }));
    const record = buildGameRecord(reducer(s, setGameEnded(true)))!;
    expect(record.players.filter((p) => p.won).map((p) => p.name)).toEqual([
      'Al',
      'Bo',
    ]);
  });

  test('resuming (undo) takes the game out of the finished state', () => {
    let s = reducer(scrabble(), setGameEnded(true));
    expect(buildGameRecord(s)).not.toBeNull();
    s = reducer(s, setGameEnded(false));
    expect(buildGameRecord(s)).toBeNull();
    // and a game that ended by reaching its target is un-ended by undo
    let race = reducer(
      init(),
      startGame({ names: ['A', 'B'], config: preset('cribbage') }),
    );
    race = reducer(
      race,
      addLedgerEntry({ playerId: idOf(race, 'A'), delta: 130 }),
    );
    expect(buildGameRecord(race)).not.toBeNull();
    race = reducer(race, deleteLedgerEntry(race.ledger![0].id!));
    expect(buildGameRecord(race)).toBeNull();
  });

  test('teams record their members; each new game gets its own id', () => {
    const config = preset('teamCards');
    let s = reducer(
      init(),
      startGame({
        names: ['Us', 'Them'],
        config,
        links: [{ members: [1, 2] }, { members: [3] }],
      }),
    );
    s = reducer(s, setGameEnded(true));
    const record = buildGameRecord(s)!;
    expect(record.isTeam).toBe(true);
    expect(record.players.map((p) => p.members)).toEqual([[1, 2], [3]]);
    const next = reducer(s, startGame({ names: ['Us', 'Them'], config }));
    expect(next.uid).not.toBe(s.uid);
  });

  test('custom games are keyed by name, presets by id', () => {
    expect(gameKeyOf(preset('rummy21'))).toBe('rummy21');
    expect(
      gameKeyOf({ ...preset('generic'), presetId: 'custom', name: ' Hearts ' }),
    ).toBe('custom:hearts');
  });
});
