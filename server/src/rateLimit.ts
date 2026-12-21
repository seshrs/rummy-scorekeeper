/**
 * Throttles password guesses. A client is limited per room and across all
 * rooms, so neither a targeted nor a scattershot guesser gets many tries.
 */

type Entry = { failures: number; first: number; lockedUntil: number };

const PER_ROOM = { max: 5, windowMs: 10 * 60e3, lockMs: 5 * 60e3 };
const GLOBAL = { max: 20, windowMs: 10 * 60e3, lockMs: 10 * 60e3 };

const entries = new Map<string, Entry>();

function get(key: string, now: number, windowMs: number): Entry {
  let e = entries.get(key);
  if (!e || (now - e.first > windowMs && e.lockedUntil <= now)) {
    e = { failures: 0, first: now, lockedUntil: 0 };
    entries.set(key, e);
  }
  return e;
}

/** Seconds the client must wait, or 0 when it may try. */
export function retryAfter(ip: string, roomId: string, now = Date.now()): number {
  const until = Math.max(
    entries.get(`r|${roomId}|${ip}`)?.lockedUntil ?? 0,
    entries.get(`g|${ip}`)?.lockedUntil ?? 0,
  );
  return until > now ? Math.ceil((until - now) / 1000) : 0;
}

export function recordFailure(ip: string, roomId: string, now = Date.now()): void {
  for (const [key, cfg] of [
    [`r|${roomId}|${ip}`, PER_ROOM],
    [`g|${ip}`, GLOBAL],
  ] as const) {
    const e = get(key, now, cfg.windowMs);
    e.failures += 1;
    if (e.failures >= cfg.max) {
      e.lockedUntil = now + cfg.lockMs;
      e.failures = 0;
      e.first = now;
    }
  }
}

export function recordSuccess(ip: string, roomId: string): void {
  entries.delete(`r|${roomId}|${ip}`);
}

/** Drop stale entries so the map cannot grow without bound. */
export function sweepRateLimits(now = Date.now()): void {
  entries.forEach((e, key) => {
    if (e.lockedUntil <= now && now - e.first > 10 * 60e3) entries.delete(key);
  });
}

export function _resetRateLimitsForTests(): void {
  entries.clear();
}
