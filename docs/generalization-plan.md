# Plan: generalizing the scorekeeper beyond 21-card Rummy

Status: draft. No code changed. Scope: client state, scoring, UI, and the game-state sync payload. Server work (room store, admin token, TTL, cap) is owned separately. See "Server contract" for the only parts we need from it.

## 1. Current behavior (what must be preserved)

- `gameSlice.ts` hard-codes `MAX_SCORE = 500`. A player is eliminated (`active=false`) when `totalScore >= 500`.
- Per round, each player has `{freeOfClaims, points, action: 'win'|'scoot'|'middleScoot'|null}`.
- One round-wide `claims[round]` value, a multiple of 10, is added to every player who is not `freeOfClaims`. That includes scooters, so claims add on top of scoot points.
- `win` means 0 points and `freeOfClaims=true`. Exactly one active winner is required per round.
- `scoot` is fixed at 30 points and `middleScoot` at 60. Other players enter 0..100 points, or tick "free of claims".
- Eliminated players get `freeOfClaims=true` rows on later rounds, so they accrue nothing.
- The dealer rotates to the next active player. The game is over when one active player remains. Lowest score wins.
- `sortPlayers`: active before inactive. Active players sort by ascending score. Inactive players sort by more rounds played first, then ascending score.

Existing quirks to fix or keep, to decide explicitly in Phase 1:
- `deleteLastRound` broadcasts `currentDealerIndex: 0` instead of the real index. This is a bug and should be fixed.
- `deleteLastRound` un-rotates the dealer over players based on *post-undo* `active`, which is subtly wrong when undo revives a player.
- `selectIsGameOver` is `activePlayers === 1`, so it is never true in a 1-player or no-elimination game. It must become config-driven.
- The `Points` input flags >100 as an error but the validator does not enforce it.

## 2. Proposed types (`client/src/types.d.ts` or a new `features/game/config.ts`)

```ts
type ScoringDirection = 'lowestWins' | 'highestWins';

/** A per-round button/action a player can take (Win, Scoot, Mahjong, Went out...). */
type RoundActionConfig = {
  id: string;                       // stable key stored in RoundScoreType.action
  label: string;
  /** Points auto-filled when chosen. Omit => user enters points (or none, see below). */
  fixedPoints?: number;
  /** Marks this player as the round's winner. At most one action may set this. */
  isWin?: boolean;
  /** Player takes no claim penalty / is "free" this round (Rummy win). */
  freeOfClaims?: boolean;
  /** Player's points input is hidden once chosen (Rummy scoot). Implied by fixedPoints. */
  lockPoints?: boolean;
};

type ClaimsConfig =
  | { enabled: false }
  | { enabled: true; step: number; label?: string }; // Rummy: step 10

type EliminationConfig =
  | { enabled: false }
  | { enabled: true; threshold: number };  // 'lowestWins': out when total >= threshold
                                           // 'highestWins': out when total <= -threshold (rare; see 7)

type GameConfig = {
  version: 1;                       // entryMode/teams/startingScore default to rounds/off/0 when absent
  presetId: 'rummy21' | 'mahjong' | 'scrabble' | 'cribbage' | 'darts' | 'generic' | 'custom';
  name: string;                     // header shown on scoreboard
  direction: ScoringDirection;
  /** Score everyone starts with (handicap, or 501 for darts). Default 0. */
  startingScore?: number;
  /** Optional score that ends the game. Distinct from elimination. */
  targetScore?: {
    value: number;                  // use 0 with mode 'reachOrPass' for countdown games
    mode: 'firstToReach' | 'endOfRound' | 'reachOrPass';
  };
  /** 'rounds': everyone scores each round (Rummy). 'ledger': running per-turn entries (see 7a). */
  entryMode: 'rounds' | 'ledger';
  /** Players are grouped into teams and totals roll up per team (see 7a). */
  teams: { enabled: false } | { enabled: true; teamSize?: number };
  elimination: EliminationConfig;
  claims: ClaimsConfig;
  /** Per-round player actions. [] => plain points entry only. */
  actions: RoundActionConfig[];
  round: {
    requireSingleWinner: boolean;   // Rummy: true. Scrabble/generic: false.
    allowNegativePoints: boolean;   // Scrabble end-game deductions, Mahjong payouts
    maxPointsPerEntry?: number;     // Rummy: 100 (soft validation)
    minPlayers: number;             // Rummy 2; Mahjong 4 (see 7); generic 1
    maxPlayers?: number;
  };
  showDealer: boolean;              // Rummy true; generic false; Mahjong "East" wind seat
  /** Shown only in UI; not used by scoring. */
  rulesUrl?: string;
};
```

`RoundScoreType.action` becomes `string | null` (an `actions[].id`). The existing ids `'win' | 'scoot' | 'middleScoot'` are kept verbatim in the Rummy preset, so stored data and the socket payload stay compatible.

`GameStateType` gains `config: GameConfig` and drops no existing fields:

```ts
type GameStateType = {
  config: GameConfig;
  numPlayers: number;
  players: PlayerType[];
  claims: number[];          // stays; all zeros / unused when claims.disabled
  currentDealerIndex: number;
};
```

Keeping `claims` as a parallel array avoids touching the protocol and `Scoreboard` layout. It is simply hidden when `claims.enabled === false`. The alternative is moving claims into a per-round record. That is cleaner but breaks the wire format, so defer it.

## 3. Pure scoring module

New file `features/scores/engine.ts`. It has no Redux, no sockets, no React. Reducers and selectors become thin wrappers. This is the main refactor and the main source of test confidence.

```ts
export function isEliminated(total: number, cfg: GameConfig): boolean
export function roundContribution(score: RoundScoreType, claims: number, cfg: GameConfig): number
export function applyRound(player: PlayerType, roundIdx: number, claims: number, cfg: GameConfig): PlayerType
export function revertRound(player, roundIdx, claims, cfg): PlayerType      // replaces the inline undo math
export function validateRound(state: GameStateType): { valid: boolean; errors: string[] }
export function isGameOver(state: GameStateType): boolean
export function rankPlayers(players: PlayerType[], cfg: GameConfig): PlayerType[]  // generalized sortPlayers
export function winners(state: GameStateType): PlayerType[]                        // handles ties
export function nextDealerIndex(state, direction: 1 | -1): number
```

Design notes:
- **Undo.** Prefer recomputing totals from `roundScores` and `claims` over incrementally subtracting. The current subtract-on-undo logic is where the Rummy bugs live (revival, dealer index). `recomputeTotals(state)` is O(players x rounds), which is trivial. It makes `deleteLastRound` = pop the round, then recompute totals, `active`, `lastRoundPlayed`, and dealer.
- **Dealer.** The dealer is a pure function of the active-set history, which is hard to recompute. Simplest correct option: store `dealerHistory: number[]` in game state. It is optional with a migration default (see 6). Alternative: keep the current approach and fix it with a test.
- **`rankPlayers`.** The existing `sortPlayers` signature is preserved by `sortPlayers(players, cfg = RUMMY_21)`, which calls `rankPlayers`. The existing tests then pass unchanged. For `highestWins`, flip the active comparator only. The inactive-player order still uses rounds played first. Equal scores share rank (the Leaderboard `isLeader` already does this).
- **Game over.** Evaluate in this order:
  1. `targetScore` reached, per `mode`.
  2. If elimination is enabled, one active player remains (current behavior).
  3. Otherwise never; the scorekeeper ends it manually via an "End game" button.

  `firstToReach` ends the game mid-round. `endOfRound` waits for "Complete round", then picks the best score. Ties at the target continue play (Scrabble house rule); this is configurable later.
- **Points validation.** The generic path is `points != null` for every active, non-free player. `maxPointsPerEntry` and `allowNegativePoints` are soft errors shown in the UI, enforced in `validateRound`.

### Test strategy
1. Keep `ScoreUtils.test.ts` untouched and passing. It exercises `sortPlayers` with the default config.
2. **Golden-master test for Rummy.** Before refactoring, write a test that drives the *current* reducer through a scripted multi-round game with scoots, claims, an elimination, and an undo, and snapshots state after each step. Commit it as Phase 0. After the refactor it must pass unchanged. This is the main guarantee that existing behavior is preserved exactly.
3. Engine unit tests per preset: Rummy (claims on scooters, free-of-claims, elimination at exactly 500, undo reviving a player), Scrabble (highest wins, no elimination, target optional), Mahjong, generic with negatives.
4. Property test (fast-check, optional): for any sequence of rounds, `apply` then `deleteLastRound` returns the previous state, and `recomputeTotals` equals the incremental total.
5. Reducer tests use `gameSlice.reducer` directly with a mocked `Remote` module (reducers currently call `Remote.*` as a side effect inside reducers, which is impure; see 4).

## 4. State, reducers, and sync

- `setPlayerNames` becomes `startGame({ names, config })`. The old action is kept as a thin alias that uses `RUMMY_21`, so nothing breaks mid-migration.
- Reducers read `state.config`. `MAX_SCORE` is deleted. `calculateTotalScore` and the validators move to `engine.ts`.
- `setClaimsForCurrentRound` is a no-op or guarded when `config.claims.enabled` is false.
- **Sync model (already shipped, commit 9cfea2d).** The scorekeeper publishes the **full game state** via `setGameState` after every change, from a store subscriber in `app/Socket/sync.ts`. The server stores the latest state per room and relays it. The per-round events (`setPlayerScoreForCurrentRound`, `startNextRound`, `setClaimsForCurrentRound`) and the `Remote.*` calls inside reducers no longer exist, so the old "listener middleware" task is obsolete. `config` rides along inside the state and needs no protocol change.
- **Mid-game config editing** (e.g. change the elimination threshold): out of scope for v1. If wanted later, add a `setConfig` action that recomputes totals and active flags using `recomputeTotals`; the subscriber broadcasts it automatically.
- **Server contract.** The server already treats state as an opaque JSON object capped at 100 KB (`server/src/rooms.ts`). Ledger-mode history can grow, so check the cap for long games (or trim history to the last N entries). The server never evaluates scores.

## 5. UI changes

### Setup screen (`begin_game/BeginGame.tsx`)
- Add a **preset picker** (MUI `ToggleButtonGroup` or `Select`): 21-Card Rummy, Mahjong, Scrabble, Generic points, Custom. Default stays Rummy, so the first-time flow is unchanged.
- A collapsible **"Game settings"** panel (`GameConfigForm.tsx`) pre-filled from the preset. Fields:
  - Name.
  - Direction (lowest / highest wins).
  - Target score (optional, with mode).
  - Elimination toggle and threshold.
  - Claims toggle and step.
  - "Round needs a single winner".
  - Allow negative points.
  - Show dealer.
  - **Actions editor**: a list of `{label, fixedPoints?, isWin?, freeOfClaims?}` rows with add/remove. Only shown for Custom, or after the user taps "Edit", so presets stay simple.
- `onBeginGame(names, config)`. The title "Rummy Scorekeeper" becomes `config.name`.
- Validate the config in a pure `validateConfig(cfg)`: at most one `isWin` action; thresholds > 0; claims step > 0; `minPlayers` met. Reuse it for tests.
- Persist the last-used config in `localStorage` (the existing `Storage` util uses `sessionStorage`; add a small `localStorage` variant) so a custom setup survives refreshes between games.

### Round input (`game/GameInputPlayerCard.tsx`, `GameRoundInput.tsx`)
- Replace the three hard-coded buttons with `config.actions.map(...)`. The `stateStrings` map is derived from `actions[].label`.
- Points input:
  - Shown when the player's chosen action is not `lockPoints`.
  - `min` depends on `allowNegativePoints`.
  - The hard-coded `> 100` error becomes `maxPointsPerEntry`.
- The claims field and the "Free of claims" checkbox render only when `claims.enabled`. `step` and `error` come from config.
- With `requireSingleWinner=false` and no `isWin` action (Scrabble/generic), "Complete round" is enabled as soon as `validateRound` passes. It does not wait for a winner. Today the button is hidden until someone wins (`selectCurrentRoundOver`). That selector becomes `selectCanCompleteRound`.
- Generic mode gets a keyboard-friendly layout: Tab/Enter moves between point inputs, with numeric `inputMode`. On phones this matters more than anything else for Scrabble.
- Card styling for "win" and "scoot" keys off action flags, not literal ids.

### Scoreboard / leaderboard
- `Scoreboard.tsx`: hide the Claims column when disabled. The per-cell display of action labels comes from config. Add a header showing preset name and target or threshold ("First to 500", "Out at 500").
- `Leaderboard.tsx`: use `rankPlayers(players, config)`. `isLeader` becomes "tied for best under direction". Winner highlight uses `isGameOver`. Show the gap to target or threshold as a subtle subtitle (optional).
- Game-over UX for no-elimination games: an "End game" button on the scorekeeper view, setting `ended: true` in game state. Add that field as optional.
- `GameScores.tsx` and the `ViewerView` need no structural changes. They read from selectors.
- `rules.html`: keep the Rummy rules. Add a link per preset or a short `rulesUrl`. Low priority.

## 6. Backward compatibility and migration

In-flight games can exist in three places: a scorekeeper's Redux state (not persisted today), the server's stored `gameState` (soon persisted per room), and a viewer joining mid-game.

- **Version tolerance.** `setGameState` and any server-side hydration go through `normalizeGameState(raw)`:
  - If `raw.config` is missing, inject `RUMMY_21_CONFIG`. A pre-config game *is* a Rummy game, so this is lossless.
  - Fill `ended: false` and `dealerHistory` defaults if absent.
  - Unknown `config.version` greater than the client's: show a "please refresh" banner and do not apply.
- **Old client, new server state.** Old clients ignore the extra `config` field, but their `MAX_SCORE` logic would run on a custom game. Mitigation: bump a protocol/`clientVersion` in the join handshake, or accept this for a hobby app and just rely on the service worker to refresh. Decision needed (see Open Questions). Rummy-preset games remain fully compatible either way.
- **Rolling deploy.** Server and client are separate deploys. Ship the client first (reads configless and configful state), then enable the picker.
- **Rummy preset equals the old hard-coded behavior.** A golden-master test (3.2) pins this. The preset is a frozen constant (`presets.ts`) and covered by a test that deep-equals the expected values, so nobody tweaks it by accident.
- **Action ids** `win`, `scoot`, `middleScoot` are retained, so historical `roundScores` render unchanged.

## 7. Mahjong: caveats and decisions

Mahjong has many incompatible scoring systems. The app cannot be correct for "Mahjong" in general, so the preset should be explicit about which variant it is.

- **Hong Kong / Cantonese / Taiwanese / Japanese Riichi / Chinese Official (MCR) / American (NMJL).** They use different units: fan (doubling), han/fu, flat tile points, or card hands with fixed values.
- **Zero-sum payments.** In most variants a hand transfers points between players: the winner receives from the others, and dealer or East pays or receives double. Any "each player gets N points" model is wrong. We would need a **transfer-style round**: the scorekeeper enters per-player deltas that sum to zero, and validation enforces that sum. This is a different round-entry shape from "each player enters their points".
- **Seat winds and dealer rotation.** The dealer (East) stays on a win or draw (renchan / "dealer repeat") and rotates only when someone else wins. The wind round (East, South, West, North) and honba counters also matter. Our `nextDealerIndex` today always rotates.
- **Fixed number of players** (usually 4). `minPlayers` and `maxPlayers` must be set, and the elimination model usually does not apply. A game is typically one or two wind rounds (hanchan).
- **Draws** (exhaustive draw) need a "no winner" round that is still valid.
- **Recommended v1 scope.** Ship a *simple* Mahjong preset:
  - Highest wins, 4 players, no elimination.
  - Per-player signed points per round, with an optional "must sum to zero" validator (`round.zeroSum: boolean`, a small addition to `GameConfig`).
  - Actions: `Mahjong (winner)`, `Draw` (no points).
  - Optional dealer tracking with "dealer repeats on win".
  - Starting score per player (e.g. 25000 for Riichi, 0 for HK) as `startingScore` in config.
- **Defer:** automatic fan/han-fu calculators, honba, riichi sticks, seat wind rotation tables, American card hands.

### To decide with you
1. Which Mahjong variant(s) do you actually play? That decides the preset (and whether zero-sum is needed in v1).
2. Do you want the app to *calculate* hand scores, or just record the points the table agrees on? I recommend the latter.
3. Do you need starting scores and payment-transfer entry, or is "enter each player's round points" enough?

## 7a. Ledger mode and teams

Other games fall into a few scoring models, so these two features cover far more than extra presets. Both are in scope for v1 of generalization.

**Ledger mode (`entryMode: 'ledger'`).** Scrabble, Catan, Cribbage, Yahtzee, darts, Farkle and poker chips have no rounds: a player adds (or subtracts) points on their turn.
- State: `ledger: Array<{ id: string; playerId: string; delta: number; note?: string; at: number }>`. Player totals are derived by summing (plus `startingScore`), so undo is "pop the last entry" and there is no running total to drift out of sync.
- UI: the scoreboard is a list of players with totals. Tapping a player opens a numeric entry with quick +/- buttons (config `quickDeltas?: number[]`, e.g. `[1, 5, 10]`). A history list shows the entries with undo and delete. Turn order is optional: highlight whose turn it is and advance on each entry (`config.turnOrder: boolean`).
- Engine: `ledgerTotals(state)`, `isGameOver` using `targetScore` (including `reachOrPass` for countdowns), and `rankPlayers` as before. Rounds, claims, actions and dealer are hidden or unused in this mode. `claims` and `roundScores` stay empty so the existing types still hold.
- Poker/chips reuse this with a zero-sum check (the same flag as Mahjong). "Who owes whom" settlement is out of scope.

**Teams (`teams.enabled`).** Spades, Bridge, Euchre, Canasta, partnership Hearts and 2v2 Mahjong.
- State: `teams: Array<{ id: string; name: string; playerIds: string[] }>`. A team is the scoring unit: its total is the sum of its members' entries. Individual players remain for the dealer and turn rotation.
- Setup: assign players to teams. `teamSize` presets the split (2v2, 3v3).
- Engine: ranking, target and elimination operate on teams when enabled. This is easiest if `engine.ts` works on a list of "scorers" (a player, or a team) from the start. **Do this in Phase 1** even though the UI comes later, since retrofitting it is costly.
- UI: Scoreboard and Leaderboard group by team. Round input is one entry per team.

**Backlog (not in v1):**
- Bid-versus-actual games (Oh Hell, Wizard, Spades): two inputs per round and a per-game formula.
- Phase 10: a per-player phase field.
- Poker settlement ("who owes whom").
- Local history of finished games, and a share-final-scores link.
- User-defined presets shared by link or JSON.
- Tile bags, hand calculators and timers are deliberately excluded: they only make sense if the game is played on the site.

## 8. Presets (initial values)

| Preset | direction | elimination | target | claims | actions | single winner | dealer |
|---|---|---|---|---|---|---|---|
| 21-card Rummy | lowest | >=500 | none | step 10 | win (0, free, isWin), scoot (30), middleScoot (60) | yes | yes |
| Scrabble | highest | none | optional, off | off | none | no | no |
| Generic | selectable | optional | optional | off | none | no | optional |
| Mahjong (simple) | highest | none | none | off | win, draw | no | optional |
| Cribbage | highest | none | 121, firstToReach | off | none | no | optional; ledger mode, quick +1/+2/+5 |
| Darts 501 | lowest (countdown) | none | 0, reachOrPass; start 501 | off | none | no | no; ledger mode |
| Custom | any | any | any | any | editable | any | any |

Cribbage, Darts and Catan-style games are ledger-mode presets and need Phase 5. All other rows work in rounds mode.

## 9. Phased task list

Sizes: S <= half a day, M ~ 1 day, L = 2+ days.

**Phase 0: safety net (before any behavior change)**
1. ~~Golden-master test driving the current reducer through a full Rummy game, including undo. (M)~~ Done: `client/src/features/game/__tests__/gameSlice.golden.test.ts`. The snapshot and explicit assertions must pass unchanged after the refactor; the `known quirks` test (undo rewinds the dealer to the wrong seat after reviving an eliminated player) is expected to change in task 6.
2. ~~Vite/React 18/MUI/RTK 2 upgrade~~ Done (commit 9cfea2d).

**Phase 1: engine and config, no visible change**
~~3. Add `GameConfig` types (including `entryMode`, `teams`, `startingScore`, `reachOrPass`), `RUMMY_21_CONFIG`, and `normalizeGameState`. (S)~~ Done. `features/game/config.ts`; `GameStateType.config` is optional so configless states stay valid (absent means Rummy).
~~4. Extract `engine.ts` with the pure functions, operating on "scorers" (player or team) so teams drop in later. Rewire the reducers and selectors. `MAX_SCORE` is removed. (L)~~ Done. `features/scores/engine.ts` works on players; the scorer/team abstraction is deferred to Phase 5 (nothing blocks it). `targetScore` and manual end-of-game are not enforced yet (Phase 2 task 10).
~~5. Generalize `sortPlayers` to `rankPlayers(players, cfg)` with a backward-compatible default. (S)~~ Done. `rankPlayers` flips both the active comparator and the final score tie-break for `highestWins`.
~~6. Replace incremental undo with `recomputeTotals`. Fix the dealer and broadcast-index bugs. (M)~~ Done. Undo replays the recorded rounds, which also fixes the dealer; no `dealerHistory` field was needed. Undo in round 1 is now a no-op (it used to throw). The broadcast-index bug was already gone with the full-state sync.
~~7. Engine unit tests for Rummy edge cases and the other directions. All tests, including the golden master, green. (M)~~ Done. `engine.test.ts`, `config.test.ts`, including a seeded randomized undo/replay check.

**Phase 2: config-driven UI (Rummy still the only option)**
~~8. Actions, claims, and points limits driven by config in `GameInputPlayerCard` and `GameRoundInput`. (M)~~ Done. `GameInputPlayerCard`/`GameRoundInput` read the config; two entry styles (winner-first like Rummy, and points-only).
~~9. Scoreboard and Leaderboard use config (hidden Claims column, direction-aware leader). (M)~~ Done. Claims column hides; rules summary under the title.
~~10. `selectCanCompleteRound`, `isGameOver` (target and elimination), and an "End game" action with the `ended` flag. (M)~~ Done. Target scores, `ended` flag, End game / Resume game.

**Phase 3: setup screen and presets**
~~11. `presets.ts`, `validateConfig`, and tests. (S)~~ Done. `features/game/presets.ts` plus `validateConfig` / `describeRules` in `config.ts`.
~~12. Preset picker and `GameConfigForm`. `onBeginGame(names, config)`. Persist the last config. (L)~~ Done. Last-used config persists in localStorage.
~~13. Custom actions editor. (M)~~ Done. Inside the settings form.

**Phase 4: sync and compatibility**
14. Confirm with the server engineer that `config` passes through opaque. Add a cross-version viewer test (config-less state in, normalized state out). (S)
~~15. Check the server's 100 KB state cap against long ledger games; trim history if needed. (S)~~ Done. Raised to 256 KB.

**Phase 5: ledger mode and teams**
- L1. Ledger state, `ledgerTotals`, and engine support for `startingScore` and `reachOrPass`, with tests. (M)
- L2. Ledger UI: player list, quick-delta entry, history with undo, optional turn highlight. (L)
- L3. Teams: state and engine are done in Phase 1; add setup assignment and grouped Scoreboard and Leaderboard. (M)
- L4. Setup screen options for entry mode, teams and starting score. (S)

**Phase 6: game-specific presets**
16. Scrabble (ledger), Generic, Cribbage and Darts presets, plus UX polish for number entry on phones. (M)
17. Mahjong simple preset with `zeroSum` and `startingScore` (after the decisions in section 7). (M-L)
18. README and `rules.html`: per-preset rules and docs. (S)

## 10. Open questions

1. **Mahjong variant** and whether you want zero-sum transfer entry (section 7).
2. **Mid-game config changes** (e.g. fix a wrong threshold): needed in v1, or is start-a-new-game fine?
3. **Old-client behavior** with new configs: add a protocol version check, or accept that a stale tab on a custom game may mis-score?
4. **Persistence of game history**: should finished games be saved (localStorage or server) so a stats or "play again with same players and config" feature is possible?
5. **Ties at the target score**: continue to the next round, or declare co-winners? Make it a config option?
6. **Scrabble extras**: final-rack deductions as a dedicated action, or just negative points? (A tile bag is out of scope.)
7. **Ledger turn order**: should entries auto-advance whose turn it is, or leave turn tracking off by default?
8. **Naming and branding**: the repo and title say "Rummy Scorekeeper". Rename is cosmetic and can happen last. Do you want that?
9. **Should the preset list be extensible by users** (save and share custom presets by link/JSON), or is local persistence enough?


## Status (implemented)

Phases 0-6 are implemented. Deviations from the plan above:
- **Teams** are modelled as players (a team is the scoring unit), so the engine needed no changes. Team members are not tracked; teams are just named units, and the setup wording changes to "Team".
- **Ledger mode** keeps stored `totalScore`s in sync with the ledger by recomputing from entries on every change; turn order reuses `currentDealerIndex`.
- **Mahjong** is the simple preset only: signed per-player points that must add up to zero, plus a Draw action. The dealer does not repeat on a win (dealer display is off). Variants and hand calculators are out of scope.
- **Not done:** protocol/version handshake for stale tabs (a tab from before this release must be refreshed), mid-game config editing, bid-versus-actual games, history of finished games.
