import assert from 'assert';
import * as R from './rooms';

const T1 = 'a'.repeat(20);
const T2 = 'b'.repeat(20);

// create -> admin; other token -> viewer with server state
let r = R.join('x', T1, 's1', { n: 1 });
assert(r.ok && r.role === 'scorekeeper');
r = R.join('x', T2, 's2');
assert(r.ok && r.role === 'viewer' && (r.room.state as any).n === 1);

// admin disconnects, reconnects on a new socket and reclaims admin + state
R.releaseSocket('x', 's1');
assert(!R.isAdmin('x', 's1'));
r = R.join('x', T1, 's3');
assert(r.ok && r.role === 'scorekeeper' && (r.room.state as any).n === 1);
assert(R.setState('x', 's3', { n: 2 }));
assert(!R.setState('x', 's2', { n: 3 }), 'viewer cannot write');

// takeover
const t = R.takeOver('x', T2, 's2');
assert(t.ok && t.displaced === 's3');
assert(!R.setState('x', 's3', { n: 4 }));

// validation
assert(!R.join('', T1, 's').ok);
assert(!R.join('y', 'short', 's').ok);
assert(!R.join('z'.repeat(100), T1, 's').ok);

// TTL
const now = Date.now();
assert.deepStrictEqual(R.sweep(now + R.ROOM_TTL_MS + 1), ['x']);
assert.strictEqual(R.roomCount(), 0);

// cap
for (let i = 0; i < R.MAX_ROOMS; i++) assert(R.join('r' + i, T1, 's').ok);
const full = R.join('extra', T1, 's');
assert(!full.ok && full.error === 'server_full');
// expired rooms free capacity
assert(R.join('extra', T1, 's', undefined, now + R.ROOM_TTL_MS + 5).ok);

console.log('rooms tests passed');
