import Chance from 'chance';

/**
 * Durable per-room data kept in localStorage so a scorekeeper survives reloads,
 * reconnects, and server restarts:
 *  - an admin token (secret identifying the room's scorekeeper)
 *  - the latest game state the scorekeeper published
 */

const chance = new Chance();
const TOKEN_PREFIX = 'rummy:token:';
const STATE_PREFIX = 'rummy:state:';
const PASSWORD_PREFIX = 'rummy:password:';

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage unavailable or full; persistence is best-effort.
  }
}

export function getAdminToken(roomId: string): string {
  const key = TOKEN_PREFIX + roomId;
  let token = read(key);
  if (!token) {
    token = chance.guid() + chance.guid();
    write(key, token);
  }
  return token;
}

/** The room password last accepted on this device, so rejoining is silent. */
export function loadPassword(roomId: string): string | null {
  return read(PASSWORD_PREFIX + roomId);
}

export function savePassword(roomId: string, password: string): void {
  write(PASSWORD_PREFIX + roomId, password);
}

export function clearPassword(roomId: string): void {
  try {
    window.localStorage.removeItem(PASSWORD_PREFIX + roomId);
  } catch {
    // Best-effort, like the rest of persistence.
  }
}

export function saveGameState(roomId: string, state: GameStateType): void {
  write(STATE_PREFIX + roomId, JSON.stringify(state));
}

export function loadGameState(roomId: string): GameStateType | null {
  const raw = read(STATE_PREFIX + roomId);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as GameStateType;
  } catch {
    return null;
  }
}

const LAST_CONFIG_KEY = 'rummy:lastConfig';

/** The most recent game setup, so a custom config survives between games. */
export function saveLastConfig(config: GameConfig): void {
  write(LAST_CONFIG_KEY, JSON.stringify(config));
}

export function loadLastConfig(): GameConfig | null {
  const raw = read(LAST_CONFIG_KEY);
  if (!raw) return null;
  try {
    const config = JSON.parse(raw) as GameConfig;
    return config && config.version === 1 && Array.isArray(config.actions)
      ? config
      : null;
  } catch {
    return null;
  }
}
