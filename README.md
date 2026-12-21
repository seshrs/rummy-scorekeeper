# Scorekeeper

A web app to keep track of scores for games like [21-card rummy](https://sesh.rs/beta/21.html), Scrabble, Cribbage, darts, Mahjong and team card games. Pick a preset or customize the rules (scoring direction, target score, elimination, claims, custom round actions, teams). Anyone can open the same room to watch the scores live. The project is deployed at https://rummy.sesh.rs.

## Running Locally

1. Clone the repo.
2. [Install yarn](https://classic.yarnpkg.com/en/docs/install/#mac-stable) if not already available.
3. Run `yarn` in both the `client` and `server` directories to install dependencies.
4. In separate shells, run `yarn start` in the `client` and server directories. Visit the development server at http://localhost:3000.

## Rooms, reconnects and limits

The server keeps the latest game state for each room in memory. The scorekeeper is identified by a secret token stored in the browser's `localStorage`, so reloading or reconnecting reclaims the room. If the server restarts, the scorekeeper's saved state re-seeds the room when they rejoin.

Server settings (environment variables):

- `MAX_ROOMS` (default 500): maximum concurrent rooms; new rooms are refused when full.
- `ROOM_TTL_HOURS` (default 24): rooms idle for longer than this are deleted.

## Development

- Client: `yarn start` (Vite, port 3000, proxies sockets to :3001), `yarn build`, `yarn test`, `yarn lint`, `yarn typecheck`.
- Server: `yarn start`, `yarn test`, `yarn typecheck`. It serves `client/build`.
