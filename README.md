# Scorekeeper

A web app to keep track of scores for games like [21-card rummy](https://sesh.rs/beta/21.html), Scrabble, Cribbage, darts, Mahjong and team card games. Pick a preset or customize the rules (scoring direction, target score, elimination, claims, custom round actions, teams). Anyone can open the same room to watch the scores live. The project is deployed at https://rummy.sesh.rs.

## Running Locally

Uses **Node 26** (`.nvmrc`; run `nvm use`). The `engines` field in each `package.json` enforces it.

1. Clone the repo.
2. [Install yarn](https://classic.yarnpkg.com/en/docs/install/#mac-stable) if not already available.
3. Run `yarn` in both the `client` and `server` directories to install dependencies.
4. In separate shells, run `yarn start` in the `client` and server directories. Visit the development server at http://localhost:3000.

## Rooms, reconnects and limits

The server keeps the latest game state for each room in memory. The scorekeeper is identified by a secret token stored in the browser's `localStorage`, so reloading or reconnecting reclaims the room. If the server restarts, the scorekeeper's saved state re-seeds the room when they rejoin.

Server settings (environment variables):

- `MAX_ROOMS` (default 500): maximum concurrent rooms; new rooms are refused when full.
- `ROOM_TTL_HOURS` (default 24): rooms idle for longer than this are deleted.

## Roster, statistics and room passwords

A room becomes **durable** once the scorekeeper adds a player to its roster, finishes a game with roster players, or sets a password. Durable rooms are stored in SQLite on the server and survive restarts; plain rooms stay in memory as described above.

- **Roster and stats:** results are recorded once when a game ends (resuming or undoing takes the result back). Statistics are computed on the server and shown to everyone in the room on the Stats tab. The scorekeeper manages the roster, can reset statistics, and can set a password there.
- **Password:** optional. It gates joining (nothing is sent to someone who hasn't entered it); holding the scorekeeper's token skips it. Passwords are stored as salted scrypt hashes, and guesses are rate limited per client and room. Changing the password can sign everyone else out.
- **Cleanup:** a durable room unused by its scorekeeper for `ROOM_RETENTION_DAYS` (730) is deleted. After `ROOM_STALE_DAYS` (90) of scorekeeper inactivity anyone can *claim* the room, which erases its roster, statistics and password. Viewers don't count as activity.
- **Anyone in a room can take over scoring** (the existing "Take Over" button), which also gives them the roster, reset and password controls. A password limits who can get in to do that.

Settings (environment variables):

- `DATA_DIR` (default `server/data`): where `scorekeeper.db` lives. Put it outside the app folder so deploys can't remove it.
- `ROOM_RETENTION_DAYS` (730), `ROOM_STALE_DAYS` (90), `MAX_STORED_ROOMS` (2000).
- `STATIC_PREFIX` (default `/`): URL path the client files are served under, e.g. `/static`. Build the client with the same value as `VITE_BASE` (e.g. `VITE_BASE=/static/ yarn build`), or the page will request its scripts from the wrong place.
- `TRUST_PROXY=1`: read the client IP from `X-Forwarded-For` (set this behind Nginx, or the rate limit sees only the proxy's address).

- **Saved games:** the scorekeeper can save the current game rules to the room (Advanced settings > Save to this room). They then appear under "Saved in this room" in the game picker for everyone setting up a game there, and their results are grouped together in the stats. Rules can also be exported to, and imported from, a `.scorekeeper.json` file to share between rooms.

Limits per room: 100 roster players, 20 saved games, 5,000 recorded games (oldest are dropped).

### Deploying with PM2

- Run **a single instance in fork mode** (PM2's default; don't use cluster mode). Live game state is held in process memory, so several instances would split rooms.
- `better-sqlite3` is a native module. It normally installs a prebuilt binary; if it has to compile, install `build-essential` and `python3` first.
- **Run the compiled server, not `ts-node`.** `ts-node` keeps the TypeScript compiler in memory (about 430 MB in total); the compiled server uses about 80 MB. After each pull run `yarn install && yarn build` in `server` (this writes `server/dist`, which is not committed; the build takes under a second and peaks at roughly 300 MB), and in `client` run `yarn build`.
- Create the data directory once and give the PM2 user ownership, e.g. `sudo mkdir -p /var/lib/scorekeeper && sudo chown $USER /var/lib/scorekeeper`, then start with `DATA_DIR=/var/lib/scorekeeper TRUST_PROXY=1 NODE_ENV=production pm2 start dist/index.js --name scorekeeper` (from `server`), and `pm2 save` plus `pm2 startup` so it returns after a reboot. To switch an existing process that runs `src/index.ts`: `pm2 delete scorekeeper`, start it again as above, then `pm2 save`.
- Serve over HTTPS (e.g. Nginx in front): passwords travel over the socket.
- Back up with `sqlite3 "$DATA_DIR/scorekeeper.db" ".backup '/path/to/backup.db'"` (safe while the server runs), or snapshot the droplet.
- The schema is versioned (`PRAGMA user_version`); an older server refuses to open a newer database rather than corrupting it.
- Admin commands, run on the server: `yarn room list`, `yarn room clear-password <roomId>`, `yarn room delete <roomId>`.

## Development

- Client: `yarn start` (Vite, port 3000, proxies sockets to :3001), `yarn build`, `yarn test`, `yarn lint`, `yarn typecheck`.
- Server: `yarn start`, `yarn test`, `yarn typecheck`. It serves `client/build`.
