# Passkeys for the scorekeeper (design note, not implemented)

Status: **deferred**. Decided in conversation on 2026-12-22 after roster,
statistics and room passwords shipped. This note captures the design so it can
be picked up later.

## Why

A room's scorekeeper is identified by a secret token in the browser's
`localStorage`. If that is lost (cleared storage, new phone, another browser)
the scorekeeper loses admin rights to the room, including its roster, stats and
password. The only recoveries today are waiting 90 days for the room to go
stale and claiming it (which wipes everything), or the `yarn room` CLI on the
server.

A passkey lets the scorekeeper prove who they are from any device and take the
room back without losing data.

## What it is (and isn't)

- It is a **scorekeeper identity and recovery** mechanism, not a second room
  password. A passkey belongs to one person; the room password is shared with
  the whole group and stays the way people *join*.
- Signing in with a passkey makes the caller the scorekeeper: the server points
  the room's admin hash at the caller's current token (the same mechanism as
  "Take Over"), so nothing else changes. It also bypasses the room password,
  like the admin token does.
- Optional and per room. Rooms without passkeys behave exactly as today.

## Technology

- `@simplewebauthn/server` (server) and `@simplewebauthn/browser` (client).
- Relying party configuration via environment variables:
  - `WEBAUTHN_RP_ID`: the site's domain. Production: `rummy.sesh.rs`.
  - `WEBAUTHN_ORIGIN`: allowed origin(s), comma separated. Production:
    `https://rummy.sesh.rs`.
  - Defaults for development: RP ID `localhost`, origins
    `http://localhost:3000` and `http://localhost:3001`.
- Passkeys are bound to the RP ID, so a passkey made on localhost does not work
  on the real site and vice versa. That is expected; register one on each.

### Testing locally

Browsers treat `localhost` as a secure context, so WebAuthn works over plain
HTTP there, with no certificate. Test with Chrome DevTools > More tools >
WebAuthn ("virtual authenticator"), or with the Mac's own passkey prompt.
Server logic (challenge handling, counters, storage, rate limits) can be unit
tested without a browser; the full ceremony is checked with the virtual
authenticator.

## Data model (schema version 3)

Migration bumps `PRAGMA user_version` from 2 to 3 (see `migrate()` in
`server/src/store.ts`; version 2 added saved games/presets).

```sql
CREATE TABLE passkeys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,   -- base64url
  public_key BLOB NOT NULL,
  counter INTEGER NOT NULL,
  transports TEXT,                      -- JSON array, optional
  label TEXT NOT NULL,                  -- e.g. "Sesh's iPhone"
  created_at INTEGER NOT NULL,
  last_used INTEGER
);
CREATE INDEX passkeys_room ON passkeys(room_id);
```

Challenges are **not** stored: keep them in memory, keyed by socket id, single
use, expiring after about 5 minutes. They never need to survive a restart.

Deleting a room (retention sweep, stale claim, `yarn room delete`) already
cascades to its passkeys. A stale claim therefore also removes passkeys.

## Flows

All over the existing socket, with acks, like the other room actions.

1. **Register** (scorekeeper only, from Stats > Room settings):
   `passkey:registerOptions` -> browser `startRegistration` ->
   `passkey:registerVerify {response, label}`. Makes the room durable first
   (`ensureRoom`), requires user verification, prefers a discoverable credential,
   and excludes credentials the room already has.
2. **Sign in** (anyone who knows the room, including from the password prompt
   and from a viewer's view): `passkey:authOptions {roomId}` ->
   `startAuthentication` -> `passkey:authVerify {response, token}`. On success
   the server sets the room's admin hash to the caller's token, updates the
   counter and `last_used`, and returns the scorekeeper role and data.
   `authOptions` should return the same shape whether or not the room has
   passkeys (random decoy credentials), so it does not reveal which rooms have
   them.
3. **List / rename / remove** (scorekeeper): `passkey:list`,
   `passkey:remove {id}`. Warn before removing the last one. The list is part
   of `RoomData` (labels and dates only, never keys).

## Security notes

- Verify origin and RP ID on every ceremony; reject a non-increasing signature
  counter when the authenticator reports one (synced passkeys often report 0,
  so only enforce when the stored counter is non-zero).
- Reuse the password rate limiter (`rateLimit.ts`) for `authVerify` failures.
- The sign-in path must not be able to enumerate rooms; keep error responses
  uniform.
- Registration requires being the current scorekeeper, so a viewer who joined
  with the room password cannot add a passkey for themselves.

## Open questions

- **Take Over:** today anyone in the room can take over scoring. When a room has
  passkeys, add an optional "lock the scorekeeper role" setting so Take Over
  requires a passkey (or a confirmation by the current scorekeeper). Leaning
  towards: opt-in toggle next to the password controls.
- **CLI:** add `yarn room clear-passkeys <roomId>` for emergencies.
- **Stale claim:** keep as is (it wipes passkeys with the rest of the room).

## Suggested phases

1. Schema v2 migration, store methods and unit tests; config for RP ID/origins.
2. Socket events (register, sign in, list, remove) with an integration test
   using a fake authenticator or recorded WebAuthn fixtures.
3. Client: register/list/remove under Stats > Room settings; "Sign in with a
   passkey" on the password prompt and in the viewer's Take Over area.
4. Optional lock-the-role toggle, CLI command, README section.
