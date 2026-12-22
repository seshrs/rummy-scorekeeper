import assert from 'assert';

import { hashPassword, verifyPassword, hashToken } from './password';
import {
  _resetRateLimitsForTests,
  recordFailure,
  recordSuccess,
  retryAfter,
} from './rateLimit';
import { computeStats } from './stats';
import { RETENTION_MS, STALE_MS, Store } from './store';

const game = (uid: string, players: any[], extra: any = {}) => ({
  uid,
  gameKey: 'rummy21',
  gameName: '21-Card Rummy',
  lowerWins: true,
  isTeam: false,
  players,
  ...extra,
});
const res = (name: string, rosterId: number | null, score: number, won: boolean, members: number[] = []) => ({
  name,
  rosterId,
  members,
  score,
  won,
});

(async () => {
  // ---- roster ----
  const s = new Store(':memory:');
  assert(s.ensureRoom('r', hashToken('t'.repeat(20))));
  const a = s.addPlayer('r', '  Alice ') as any;
  const b = s.addPlayer('r', 'Bob') as any;
  const c = s.addPlayer('r', 'Cara') as any;
  assert(a.ok && b.ok && c.ok);
  assert.deepStrictEqual(s.addPlayer('r', 'alice'), { ok: false, error: 'duplicate_name' });
  assert.deepStrictEqual(s.addPlayer('r', '   '), { ok: false, error: 'invalid' });
  assert.deepStrictEqual(s.addPlayer('r', 'x'.repeat(41)), { ok: false, error: 'invalid' });
  assert(s.renamePlayer('r', b.id, 'Robert').ok);
  assert.deepStrictEqual(s.renamePlayer('r', b.id, 'ALICE'), { ok: false, error: 'duplicate_name' });
  assert.strictEqual(s.listPlayers('r')[0].name, 'Alice');
  // other rooms cannot touch this roster
  assert(s.ensureRoom('other', hashToken('u'.repeat(20))));
  assert.deepStrictEqual(s.renamePlayer('other', a.id, 'Hax'), { ok: false, error: 'not_found' });

  // ---- recording is idempotent ----
  const g1 = game('game-1', [res('Alice', a.id, 10, true), res('Robert', b.id, 50, false), res('Guest', null, 70, false)]);
  assert.deepStrictEqual(s.recordGame('r', g1), { ok: true, recorded: true });
  assert(s.recordGame('r', g1).ok);
  assert.strictEqual(s.stats('r').totalGames, 1);
  // ended again with a different winner (resume + continue): replaced, not doubled
  assert(s.recordGame('r', game('game-1', [res('Alice', a.id, 90, false), res('Robert', b.id, 30, true)])).ok);
  let st = s.stats('r');
  assert.strictEqual(st.totalGames, 1);
  assert.strictEqual(st.byKey.rummy21.find((p) => p.name === 'Robert')!.wins, 1);
  assert.strictEqual(st.byKey.rummy21.find((p) => p.name === 'Alice')!.wins, 0);
  // resumed and not ended: removed
  s.unrecordGame('r', 'game-1');
  assert.strictEqual(s.stats('r').totalGames, 0);

  // guests only: nothing to count
  assert.deepStrictEqual(s.recordGame('r', game('g-guest', [res('G1', null, 1, true)])), { ok: true, recorded: false });
  // junk is rejected
  assert(!s.recordGame('r', { uid: 'x' }).ok);
  assert(!s.recordGame('r', game('g-bad', [res('A', a.id, NaN, true)])).ok);
  // unknown roster ids are treated as guests
  assert.strictEqual((s.recordGame('r', game('g-fake', [res('Z', 999, 1, true)])) as any).recorded, false);

  // ---- stats ----
  s.recordGame('r', game('game-2', [res('Alice', a.id, 0, true), res('Robert', b.id, 40, false), res('Cara', c.id, 80, false)], { endedAt: 2000 }));
  s.recordGame('r', game('game-3', [res('Alice', a.id, 30, false), res('Robert', b.id, 0, true)], { endedAt: 3000 }));
  s.recordGame('r', {
    uid: 'game-4',
    gameKey: 'scrabble',
    gameName: 'Scrabble',
    lowerWins: false,
    isTeam: false,
    endedAt: 4000,
    players: [res('Alice', a.id, 300, true), res('Cara', c.id, 250, false)],
  });
  st = s.stats('r');
  assert.strictEqual(st.totalGames, 3);
  const rummy = st.byKey.rummy21;
  const alice = rummy.find((p) => p.name === 'Alice')!;
  assert.strictEqual(alice.games, 2);
  assert.strictEqual(alice.wins, 1);
  assert.strictEqual(alice.winRate, 0.5);
  assert.strictEqual(alice.avgScore, 15);
  assert.strictEqual(alice.bestScore, 0, 'lowest is best when lower wins');
  assert.strictEqual(alice.expectedWins, Math.round((1 / 3 + 1 / 2) * 100) / 100);
  const scrabble = st.byKey.scrabble.find((p) => p.name === 'Alice')!;
  assert.strictEqual(scrabble.bestScore, 300, 'highest is best when higher wins');
  const all = st.all.find((p) => p.name === 'Alice')!;
  assert.strictEqual(all.games, 3);
  assert.strictEqual(all.wins, 2);
  assert.strictEqual(all.avgScore, null, 'no averages across different games');
  assert.deepStrictEqual(st.games.map((g) => g.key), ['rummy21', 'scrabble']);
  assert.strictEqual(st.recent[0].uid, 'game-4');

  // archived players keep their history; reset keeps the roster
  assert(s.setPlayerArchived('r', c.id, true).ok);
  assert(s.stats('r').all.some((p) => p.name === 'Cara' && p.archived));
  assert(s.addPlayer('r', 'Cara').ok, 'archived names can be reused');
  assert.deepStrictEqual(s.setPlayerArchived('r', c.id, false), { ok: false, error: 'duplicate_name' });
  s.resetStats('r');
  assert.strictEqual(s.stats('r').totalGames, 0);
  assert.strictEqual(s.listPlayers('r').length, 4);

  // ---- teams: credit members, separately from individual games ----
  const team = computeStats(
    [{ id: 1, name: 'A', archived: false }, { id: 2, name: 'B', archived: false }, { id: 3, name: 'C', archived: false }],
    [{
      uid: 'team-1', gameKey: 'spades', gameName: 'Spades', lowerWins: false, isTeam: true, endedAt: 1,
      players: [res('Team 1', null, 500, true, [1, 2]), res('Team 2', null, 300, false, [3])],
    }],
  );
  const byName = (n: string) => team.all.find((p) => p.name === n)!;
  assert.deepStrictEqual([byName('A').teamGames, byName('A').teamWins, byName('A').games], [1, 1, 0]);
  assert.deepStrictEqual([byName('C').teamGames, byName('C').teamWins], [1, 0]);

  // ---- saved games ----
  const cfg = { version: 1, name: 'House Rummy', actions: [{ id: 'win' }] };
  const p1 = s.savePreset('r', ' House Rules ', cfg) as any;
  assert(p1.ok);
  assert.deepStrictEqual(s.listPresets('r').map((p) => p.name), ['House Rules']);
  assert.deepStrictEqual(s.listPresets('r')[0].config, cfg);
  const p2 = s.savePreset('r', 'house rules', { ...cfg, name: 'Changed' }) as any;
  assert.strictEqual(p2.id, p1.id, 'same name replaces, keeping its id');
  assert.strictEqual((s.listPresets('r')[0].config as any).name, 'Changed');
  assert.strictEqual(s.listPresets('other').length, 0, 'presets are per room');
  assert(!s.savePreset('r', '', cfg).ok);
  assert(!s.savePreset('r', 'x', { version: 2, actions: [] }).ok);
  assert(!s.savePreset('r', 'x', 'nope').ok);
  assert(!s.savePreset('r', 'x', { version: 1, actions: new Array(21).fill({}) }).ok);
  assert(!s.savePreset('r', 'x', { ...cfg, junk: 'y'.repeat(9000) }).ok, 'size cap');
  for (let i = 0; i < 19; i++) assert(s.savePreset('r', `P${i}`, cfg).ok);
  assert.deepStrictEqual(s.savePreset('r', 'one too many', cfg), { ok: false, error: 'too_many_presets' });
  assert(s.savePreset('r', 'P3', cfg).ok, 'replacing is allowed when full');
  assert.deepStrictEqual(s.deletePreset('other', p1.id), { ok: false, error: 'not_found' });
  assert(s.deletePreset('r', p1.id).ok);
  assert.strictEqual(s.listPresets('r').length, 19);

  // ---- room lifecycle: password, retention, staleness ----
  const now = 1_000_000_000_000;
  const s2 = new Store(':memory:');
  s2.ensureRoom('old', hashToken('o'.repeat(20)), now);
  s2.ensureRoom('new', hashToken('n'.repeat(20)), now);
  s2.addPlayer('old', 'Ann');
  s2.touch('new', now + RETENTION_MS, true);
  assert(!s2.isStale('new', now + RETENTION_MS + STALE_MS - 1));
  assert(s2.isStale('new', now + RETENTION_MS + STALE_MS + 1));
  assert.deepStrictEqual(s2.sweep(now + RETENTION_MS + 1), ['old']);
  assert(!s2.getRoomMeta('old') && s2.getRoomMeta('new'));
  assert.strictEqual(s2.listPlayers('old').length, 0, 'players go with the room');

  // ---- passwords ----
  const h = await hashPassword('hunter22');
  assert(await verifyPassword('hunter22', h.hash, h.salt));
  assert(!(await verifyPassword('hunter23', h.hash, h.salt)));
  assert(!(await verifyPassword(undefined, h.hash, h.salt)));
  assert(!(await verifyPassword('abc', h.hash, h.salt)), 'too short never matches');
  assert.notStrictEqual(h.hash, (await hashPassword('hunter22')).hash, 'salted');

  // ---- guess throttling ----
  _resetRateLimitsForTests();
  const t0 = 5_000_000;
  for (let i = 0; i < 4; i++) recordFailure('1.1.1.1', 'r', t0);
  assert.strictEqual(retryAfter('1.1.1.1', 'r', t0), 0);
  recordFailure('1.1.1.1', 'r', t0);
  assert(retryAfter('1.1.1.1', 'r', t0) > 0);
  assert.strictEqual(retryAfter('2.2.2.2', 'r', t0), 0, 'other clients unaffected');
  assert.strictEqual(retryAfter('1.1.1.1', 'r', t0 + 6 * 60e3), 0, 'lock expires');
  // scattershot across many rooms hits the global limit
  _resetRateLimitsForTests();
  for (let i = 0; i < 20; i++) recordFailure('3.3.3.3', `room${i}`, t0);
  assert(retryAfter('3.3.3.3', 'fresh-room', t0) > 0);
  recordSuccess('3.3.3.3', 'room1');

  console.log('store tests passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
