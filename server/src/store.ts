/**
 * Durable storage for rooms that have a roster, game history or password.
 * Plain rooms stay in memory (see rooms.ts); a room only gets a row here
 * once the scorekeeper does something that must outlive a restart.
 */
import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

import { computeStats, GameRow, PlayerResult, RosterPlayer, Stats } from './stats';

const DAY = 24 * 60 * 60 * 1000;
export const RETENTION_MS =
  (Number(process.env.ROOM_RETENTION_DAYS) || 730) * DAY;
/** After this much inactivity anyone may claim a room, wiping its data. */
export const STALE_MS = (Number(process.env.ROOM_STALE_DAYS) || 90) * DAY;
export const MAX_STORED_ROOMS = Number(process.env.MAX_STORED_ROOMS) || 2000;
export const MAX_PLAYERS_PER_ROOM = 100;
export const MAX_GAMES_PER_ROOM = 5000;
export const MAX_NAME_LENGTH = 40;
export const MAX_PRESETS_PER_ROOM = 20;
export const MAX_PRESET_BYTES = 8 * 1024;

const SCHEMA_VERSION = 2;
/** Don't rewrite last_activity more often than this. */
const TOUCH_INTERVAL_MS = 5 * 60e3;

export type RoomMeta = {
  id: string;
  adminHash: string;
  passwordHash: string | null;
  passwordSalt: string | null;
  state: string | null;
  lastActivity: number;
};

export type RoomPreset = { id: number; name: string; config: unknown };

export type GameInput = {
  uid: string;
  gameKey: string;
  gameName: string;
  lowerWins: boolean;
  isTeam: boolean;
  endedAt?: number;
  players: PlayerResult[];
};

export type StoreError =
  | 'invalid'
  | 'duplicate_name'
  | 'too_many_players'
  | 'too_many_presets'
  | 'not_found'
  | 'server_full';

export type Result<T = {}> = ({ ok: true } & T) | { ok: false; error: StoreError };

export function cleanName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const n = name.trim().replace(/\s+/g, ' ');
  return n.length >= 1 && n.length <= MAX_NAME_LENGTH ? n : null;
}

function migrate(db: Database.Database) {
  const version = db.pragma('user_version', { simple: true }) as number;
  if (version > SCHEMA_VERSION) {
    throw new Error(
      `Database schema v${version} is newer than this server (v${SCHEMA_VERSION})`,
    );
  }
  if (version < 1) {
    db.exec(`
      CREATE TABLE rooms (
        id TEXT PRIMARY KEY,
        admin_hash TEXT NOT NULL,
        password_hash TEXT,
        password_salt TEXT,
        state TEXT,
        created_at INTEGER NOT NULL,
        last_activity INTEGER NOT NULL
      );
      CREATE TABLE players (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        archived INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX players_room ON players(room_id);
      CREATE TABLE games (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
        uid TEXT NOT NULL,
        game_key TEXT NOT NULL,
        game_name TEXT NOT NULL,
        lower_wins INTEGER NOT NULL,
        is_team INTEGER NOT NULL,
        ended_at INTEGER NOT NULL,
        players TEXT NOT NULL,
        UNIQUE (room_id, uid)
      );
      CREATE INDEX games_room ON games(room_id, ended_at);
    `);
    db.pragma('user_version = 1');
  }
  if (version < 2) {
    // Named game rules saved by a room's scorekeeper. The config is opaque
    // JSON here: clients validate it before use.
    db.exec(`
      CREATE TABLE presets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        config TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX presets_room ON presets(room_id);
    `);
    db.pragma('user_version = 2');
  }
}

export class Store {
  private db: Database.Database;
  private lastTouch = new Map<string, number>();

  /** `file` may be ':memory:' for tests. */
  constructor(file: string) {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new Database(file);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.db.pragma('foreign_keys = ON');
    this.db.pragma('busy_timeout = 5000');
    migrate(this.db);
  }

  close() {
    this.db.close();
  }

  // ---- rooms ----

  getRoomMeta(id: string): RoomMeta | undefined {
    const r = this.db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as any;
    return r
      ? {
          id: r.id,
          adminHash: r.admin_hash,
          passwordHash: r.password_hash,
          passwordSalt: r.password_salt,
          state: r.state,
          lastActivity: r.last_activity,
        }
      : undefined;
  }

  roomCount(): number {
    return (this.db.prepare('SELECT COUNT(*) c FROM rooms').get() as any).c;
  }

  /** Make the room durable. Fails when the server holds too many rooms. */
  ensureRoom(id: string, adminHash: string, now = Date.now()): boolean {
    if (this.getRoomMeta(id)) return true;
    if (this.roomCount() >= MAX_STORED_ROOMS) {
      this.sweep(now);
      if (this.roomCount() >= MAX_STORED_ROOMS) return false;
    }
    this.db
      .prepare(
        'INSERT INTO rooms (id, admin_hash, created_at, last_activity) VALUES (?, ?, ?, ?)',
      )
      .run(id, adminHash, now, now);
    return true;
  }

  /** Record activity, but not on every call. */
  touch(id: string, now = Date.now(), force = false) {
    const last = this.lastTouch.get(id) ?? 0;
    if (!force && now - last < TOUCH_INTERVAL_MS) return;
    this.lastTouch.set(id, now);
    this.db.prepare('UPDATE rooms SET last_activity = ? WHERE id = ?').run(now, id);
  }

  isStale(id: string, now = Date.now()): boolean {
    const m = this.getRoomMeta(id);
    return !!m && now - m.lastActivity > STALE_MS;
  }

  setAdmin(id: string, adminHash: string) {
    this.db.prepare('UPDATE rooms SET admin_hash = ? WHERE id = ?').run(adminHash, id);
  }

  saveState(id: string, stateJson: string) {
    this.db.prepare('UPDATE rooms SET state = ? WHERE id = ?').run(stateJson, id);
  }

  setPassword(id: string, hash: string | null, salt: string | null) {
    this.db
      .prepare('UPDATE rooms SET password_hash = ?, password_salt = ? WHERE id = ?')
      .run(hash, salt, id);
  }

  deleteRoom(id: string) {
    this.db.prepare('DELETE FROM rooms WHERE id = ?').run(id);
    this.lastTouch.delete(id);
  }

  /** Delete rooms unused for longer than the retention period. */
  sweep(now = Date.now()): string[] {
    const ids = this.db
      .prepare('SELECT id FROM rooms WHERE last_activity < ?')
      .all(now - RETENTION_MS)
      .map((r: any) => r.id as string);
    ids.forEach((id) => this.deleteRoom(id));
    return ids;
  }

  // ---- roster ----

  listPlayers(roomId: string): RosterPlayer[] {
    return this.db
      .prepare('SELECT id, name, archived FROM players WHERE room_id = ? ORDER BY id')
      .all(roomId)
      .map((p: any) => ({ id: p.id, name: p.name, archived: !!p.archived }));
  }

  private nameTaken(roomId: string, name: string, exceptId = -1): boolean {
    return !!this.db
      .prepare(
        'SELECT 1 FROM players WHERE room_id = ? AND archived = 0 AND id != ? AND name = ? COLLATE NOCASE',
      )
      .get(roomId, exceptId, name);
  }

  addPlayer(roomId: string, rawName: unknown, now = Date.now()): Result<{ id: number }> {
    const name = cleanName(rawName);
    if (!name) return { ok: false, error: 'invalid' };
    if (this.nameTaken(roomId, name)) return { ok: false, error: 'duplicate_name' };
    if (this.listPlayers(roomId).length >= MAX_PLAYERS_PER_ROOM) {
      return { ok: false, error: 'too_many_players' };
    }
    const info = this.db
      .prepare('INSERT INTO players (room_id, name, created_at) VALUES (?, ?, ?)')
      .run(roomId, name, now);
    return { ok: true, id: Number(info.lastInsertRowid) };
  }

  renamePlayer(roomId: string, id: unknown, rawName: unknown): Result {
    const name = cleanName(rawName);
    if (!name || !Number.isInteger(id)) return { ok: false, error: 'invalid' };
    if (this.nameTaken(roomId, name, id as number)) {
      return { ok: false, error: 'duplicate_name' };
    }
    const info = this.db
      .prepare('UPDATE players SET name = ? WHERE id = ? AND room_id = ?')
      .run(name, id, roomId);
    return info.changes ? { ok: true } : { ok: false, error: 'not_found' };
  }

  /** Players with history are archived, never deleted, so old games make sense. */
  setPlayerArchived(roomId: string, id: unknown, archived: unknown): Result {
    if (!Number.isInteger(id) || typeof archived !== 'boolean') {
      return { ok: false, error: 'invalid' };
    }
    if (!archived) {
      const p = this.listPlayers(roomId).find((x) => x.id === id);
      if (p && this.nameTaken(roomId, p.name, id as number)) {
        return { ok: false, error: 'duplicate_name' };
      }
    }
    const info = this.db
      .prepare('UPDATE players SET archived = ? WHERE id = ? AND room_id = ?')
      .run(archived ? 1 : 0, id, roomId);
    return info.changes ? { ok: true } : { ok: false, error: 'not_found' };
  }

  // ---- saved games (presets) ----

  listPresets(roomId: string): RoomPreset[] {
    return this.db
      .prepare('SELECT id, name, config FROM presets WHERE room_id = ? ORDER BY name COLLATE NOCASE')
      .all(roomId)
      .map((r: any) => ({ id: r.id, name: r.name, config: JSON.parse(r.config) }));
  }

  /** Save under a name; saving an existing name replaces its settings. */
  savePreset(roomId: string, rawName: unknown, config: unknown, now = Date.now()): Result<{ id: number }> {
    const name = cleanName(rawName);
    const c = config as { version?: unknown; actions?: unknown } | null;
    if (
      !name ||
      !c ||
      typeof c !== 'object' ||
      Array.isArray(c) ||
      c.version !== 1 ||
      !Array.isArray(c.actions) ||
      c.actions.length > 20
    ) {
      return { ok: false, error: 'invalid' };
    }
    const json = JSON.stringify(config);
    if (json.length > MAX_PRESET_BYTES) return { ok: false, error: 'invalid' };
    const existing = this.db
      .prepare('SELECT id FROM presets WHERE room_id = ? AND name = ? COLLATE NOCASE')
      .get(roomId, name) as { id: number } | undefined;
    if (existing) {
      this.db
        .prepare('UPDATE presets SET name = ?, config = ? WHERE id = ?')
        .run(name, json, existing.id);
      return { ok: true, id: existing.id };
    }
    if (this.listPresets(roomId).length >= MAX_PRESETS_PER_ROOM) {
      return { ok: false, error: 'too_many_presets' };
    }
    const info = this.db
      .prepare('INSERT INTO presets (room_id, name, config, created_at) VALUES (?, ?, ?, ?)')
      .run(roomId, name, json, now);
    return { ok: true, id: Number(info.lastInsertRowid) };
  }

  deletePreset(roomId: string, id: unknown): Result {
    if (!Number.isInteger(id)) return { ok: false, error: 'invalid' };
    const info = this.db
      .prepare('DELETE FROM presets WHERE id = ? AND room_id = ?')
      .run(id, roomId);
    return info.changes ? { ok: true } : { ok: false, error: 'not_found' };
  }

  // ---- games ----

  private loadGames(roomId: string): GameRow[] {
    return this.db
      .prepare('SELECT * FROM games WHERE room_id = ? ORDER BY ended_at, id')
      .all(roomId)
      .map((g: any) => ({
        uid: g.uid,
        gameKey: g.game_key,
        gameName: g.game_name,
        lowerWins: !!g.lower_wins,
        isTeam: !!g.is_team,
        endedAt: g.ended_at,
        players: JSON.parse(g.players),
      }));
  }

  /**
   * Record a finished game. Recording the same uid again replaces it, so a
   * game that is resumed and ended again is never counted twice. Returns
   * recorded:false for games with no roster players (nothing to count).
   */
  recordGame(
    roomId: string,
    input: unknown,
    now = Date.now(),
  ): Result<{ recorded: boolean }> {
    const g = input as GameInput;
    if (
      !g ||
      typeof g.uid !== 'string' ||
      g.uid.length < 4 ||
      g.uid.length > 64 ||
      typeof g.gameKey !== 'string' ||
      g.gameKey.length < 1 ||
      g.gameKey.length > 80 ||
      typeof g.gameName !== 'string' ||
      g.gameName.length > 80 ||
      !Array.isArray(g.players) ||
      g.players.length < 1 ||
      g.players.length > 30
    ) {
      return { ok: false, error: 'invalid' };
    }
    const known = new Set(this.listPlayers(roomId).map((p) => p.id));
    const players: PlayerResult[] = [];
    for (const p of g.players) {
      const name = cleanName(p && p.name);
      if (!name || typeof p.score !== 'number' || !Number.isFinite(p.score)) {
        return { ok: false, error: 'invalid' };
      }
      const members = Array.isArray(p.members)
        ? p.members.filter((m) => Number.isInteger(m) && known.has(m)).slice(0, 30)
        : [];
      players.push({
        name,
        rosterId: Number.isInteger(p.rosterId) && known.has(p.rosterId as number)
          ? (p.rosterId as number)
          : null,
        members,
        score: p.score,
        won: !!p.won,
      });
    }
    const countable = players.some((p) => p.rosterId != null || p.members.length);
    this.db.transaction(() => {
      this.db
        .prepare('DELETE FROM games WHERE room_id = ? AND uid = ?')
        .run(roomId, g.uid);
      if (!countable) return;
      this.db
        .prepare(
          `INSERT INTO games (room_id, uid, game_key, game_name, lower_wins, is_team, ended_at, players)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          roomId,
          g.uid,
          g.gameKey,
          g.gameName,
          g.lowerWins ? 1 : 0,
          g.isTeam ? 1 : 0,
          Number.isFinite(g.endedAt) ? g.endedAt : now,
          JSON.stringify(players),
        );
      this.db
        .prepare(
          `DELETE FROM games WHERE room_id = ? AND id NOT IN
             (SELECT id FROM games WHERE room_id = ? ORDER BY ended_at DESC, id DESC LIMIT ?)`,
        )
        .run(roomId, roomId, MAX_GAMES_PER_ROOM);
    })();
    return { ok: true, recorded: countable };
  }

  unrecordGame(roomId: string, uid: unknown): Result {
    if (typeof uid !== 'string') return { ok: false, error: 'invalid' };
    this.db.prepare('DELETE FROM games WHERE room_id = ? AND uid = ?').run(roomId, uid);
    return { ok: true };
  }

  /** Clear history but keep the roster. */
  resetStats(roomId: string) {
    this.db.prepare('DELETE FROM games WHERE room_id = ?').run(roomId);
  }

  stats(roomId: string): Stats {
    return computeStats(this.listPlayers(roomId), this.loadGames(roomId));
  }
}

let singleton: Store | undefined;

export function getStore(): Store {
  if (!singleton) {
    const dir = process.env.DATA_DIR || path.join(__dirname, '../data');
    singleton = new Store(path.join(dir, 'scorekeeper.db'));
  }
  return singleton;
}

/** Close and forget the shared store, e.g. to simulate a server restart. */
export function _resetStoreForTests(): void {
  singleton?.close();
  singleton = undefined;
}
