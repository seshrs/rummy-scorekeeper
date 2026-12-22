import assert from 'assert';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { AddressInfo } from 'net';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scorekeeper-test-'));
process.env.DATA_DIR = dir;

import { Server } from 'socket.io';
import { io as connect, Socket as Client } from 'socket.io-client';

import handleIncomingConnection from './handleIncomingConnection';
import * as Rooms from './rooms';
import { _resetRateLimitsForTests } from './rateLimit';
import { _resetStoreForTests, getStore, STALE_MS } from './store';

const ADMIN = 'a'.repeat(24);
const OTHER = 'b'.repeat(24);

function boot() {
  Rooms._resetForTests();
  Rooms.setPersistence(getStore());
  const server = http.createServer();
  const io = new Server(server);
  io.on('connection', handleIncomingConnection);
  return new Promise<{ url: string; stop: () => Promise<void> }>((resolve) =>
    server.listen(0, () =>
      resolve({
        url: `http://localhost:${(server.address() as AddressInfo).port}`,
        stop: () => new Promise<void>((r) => io.close(() => r())),
      }),
    ),
  );
}

const clients: Client[] = [];
function client(url: string): Client {
  const c = connect(url, { transports: ['websocket'], forceNew: true });
  clients.push(c);
  return c;
}
const call = (c: Client, event: string, payload?: unknown): Promise<any> => {
  if (process.env.TRACE) console.log('->', event);
  return new Promise((resolve) =>
    payload === undefined ? c.emit(event, resolve) : c.emit(event, payload, resolve),
  );
};
const once = (c: Client, event: string): Promise<any> =>
  new Promise((resolve) => c.once(event, resolve));
const join = (c: Client, token: string, extra: object = {}) =>
  call(c, 'joinRoom', { roomId: 'room1', token, ...extra });

const GAME = (uid: string, aId: number, bId: number) => ({
  uid,
  gameKey: 'rummy21',
  gameName: '21-Card Rummy',
  lowerWins: true,
  isTeam: false,
  players: [
    { name: 'Alice', rosterId: aId, members: [], score: 0, won: true },
    { name: 'Bob', rosterId: bId, members: [], score: 40, won: false },
  ],
});

(async () => {
  let { url, stop } = await boot();

  // Admin sets up a roster and records a game; a viewer sees it live.
  const admin = client(url);
  let r = await join(admin, ADMIN);
  assert(r.ok && r.role === 'scorekeeper');
  assert.strictEqual(r.data.persistent, false, 'a plain room is not stored');

  const viewer = client(url);
  r = await join(viewer, OTHER);
  assert(r.ok && r.role === 'viewer');

  const pushed = once(viewer, 'roomData');
  const alice = await call(admin, 'roster:add', { name: 'Alice' });
  const bob = await call(admin, 'roster:add', { name: 'Bob' });
  assert(alice.ok && bob.ok);
  const live = await pushed;
  assert.strictEqual(live.roster.length >= 1, true);
  assert(!(await call(viewer, 'roster:add', { name: 'Eve' })).ok, 'viewers cannot edit');
  assert.strictEqual((await call(viewer, 'stats:reset')).error, 'not_scorekeeper');

  assert((await call(admin, 'stats:record', GAME('game-0001', alice.id, bob.id))).recorded);
  assert((await call(admin, 'stats:record', GAME('game-0001', alice.id, bob.id))).ok);
  let data = (await call(viewer, 'fetchRoomData')).data;
  assert.strictEqual(data.stats.totalGames, 1);
  assert.strictEqual(data.stats.all[0].name, 'Alice');

  // Saved games reach everyone in the room; only the scorekeeper can change them.
  const house = { version: 1, name: 'House Rummy', actions: [] };
  const presetPushed = once(viewer, 'roomData');
  assert((await call(admin, 'preset:save', { name: 'House Rummy', config: house })).ok);
  assert.strictEqual((await presetPushed).presets[0].name, 'House Rummy');
  assert.strictEqual((await call(viewer, 'preset:save', { name: 'Hax', config: house })).error, 'not_scorekeeper');
  assert.strictEqual((await call(admin, 'preset:save', { name: 'Bad', config: { version: 9 } })).error, 'invalid');

  // Password: set, gate, wrong guesses, throttle, admin bypass.
  assert.strictEqual((await call(admin, 'room:setPassword', { password: 'abc' })).error, 'invalid');
  assert((await call(admin, 'room:setPassword', { password: 'swordfish' })).ok);
  const late = client(url);
  r = await join(late, OTHER);
  assert.strictEqual(r.error, 'password_required');
  assert.strictEqual(r.state, undefined, 'nothing leaks before the password');
  assert.strictEqual((await join(late, OTHER, { password: 'nope-nope' })).error, 'wrong_password');
  r = await join(late, OTHER, { password: 'swordfish' });
  assert(r.ok && r.role === 'viewer');
  _resetRateLimitsForTests();
  for (let i = 0; i < 5; i++) await join(late, OTHER, { password: `wrong-${i}` });
  assert.strictEqual((await join(late, OTHER, { password: 'swordfish' })).error, 'too_many_attempts');
  _resetRateLimitsForTests();
  const adminAgain = client(url);
  assert((await join(adminAgain, ADMIN)).ok, 'admin token skips the password');

  // Changing the password can sign everyone else out.
  const kicked = once(viewer, 'kicked');
  assert((await call(adminAgain, 'room:setPassword', { password: 'new-secret', kickViewers: true })).ok);
  await kicked;
  assert.strictEqual((await join(viewer, OTHER)).error, 'password_required');
  assert((await join(viewer, OTHER, { password: 'new-secret' })).ok);

  // A server restart keeps the roster, history, password and who is admin.
  clients.splice(0).forEach((c) => c.close());
  await stop();
  _resetStoreForTests();
  ({ url, stop } = await boot());
  const restoredViewer = client(url);
  assert.strictEqual((await join(restoredViewer, OTHER)).error, 'password_required');
  r = await join(restoredViewer, OTHER, { password: 'new-secret' });
  assert(r.ok && r.role === 'viewer', 'a viewer cannot grab admin after a restart');
  assert.strictEqual(r.data.stats.totalGames, 1);
  assert.strictEqual(r.data.presets.length, 1, 'saved games survive a restart');
  const restoredAdmin = client(url);
  r = await join(restoredAdmin, ADMIN);
  assert(r.ok && r.role === 'scorekeeper');

  // Removing the password opens the room again.
  assert((await call(restoredAdmin, 'room:setPassword', { password: null })).ok);
  assert((await join(client(url), OTHER)).ok);

  // Stale rooms can be claimed; fresh ones cannot.
  const claimer = client(url);
  r = await join(claimer, 'c'.repeat(24), { claim: true });
  assert(r.ok && r.role === 'viewer' && r.data.stats.totalGames === 1, 'claim ignored while active');
  getStore().touch('room1', Date.now() - STALE_MS - 1000, true);
  restoredAdmin.emit('leaveRoom');
  await new Promise((r) => setTimeout(r, 50));
  Rooms._resetForTests();
  r = await join(claimer, 'c'.repeat(24), { claim: true });
  assert(r.ok && r.role === 'scorekeeper', 'claimer becomes scorekeeper');
  assert.strictEqual(r.data.persistent, false);
  assert.strictEqual(r.data.stats.totalGames, 0, 'old stats are gone');
  assert.strictEqual((await join(client(url), ADMIN)).role, 'viewer', 'old admin lost the room');

  // Garbage never crashes the server.
  const junk = client(url);
  junk.emit('joinRoom', null);
  junk.emit('roster:add', 5, 'not-a-function');
  junk.emit('stats:record');
  assert((await join(junk, 'd'.repeat(24))).ok);

  clients.splice(0).forEach((c) => c.close());
  await stop();
  _resetStoreForTests();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('integration tests passed');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
