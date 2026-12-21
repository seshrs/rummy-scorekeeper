/** Pure statistics over recorded games. No database access. */

export type GameRow = {
  uid: string;
  gameKey: string;
  gameName: string;
  lowerWins: boolean;
  isTeam: boolean;
  endedAt: number;
  players: PlayerResult[];
};

export type PlayerResult = {
  name: string;
  /** Roster player, or null for a guest. */
  rosterId: number | null;
  /** Roster players that make up a team (team games only). */
  members: number[];
  score: number;
  won: boolean;
};

export type RosterPlayer = { id: number; name: string; archived: boolean };

export type PlayerStat = {
  playerId: number;
  name: string;
  archived: boolean;
  games: number;
  wins: number;
  winRate: number;
  /** Sum of 1/players over games played: what an average player would win. */
  expectedWins: number;
  avgScore: number | null;
  bestScore: number | null;
  teamGames: number;
  teamWins: number;
};

export type RecentGame = {
  uid: string;
  gameKey: string;
  gameName: string;
  endedAt: number;
  players: { name: string; score: number; won: boolean }[];
};

export type Stats = {
  totalGames: number;
  games: { key: string; name: string; count: number }[];
  /** Stats for every game type together (no score averages). */
  all: PlayerStat[];
  byKey: Record<string, PlayerStat[]>;
  recent: RecentGame[];
};

const RECENT_LIMIT = 20;

function blank(p: RosterPlayer): PlayerStat & { _scores: number[] } {
  return {
    playerId: p.id,
    name: p.name,
    archived: p.archived,
    games: 0,
    wins: 0,
    winRate: 0,
    expectedWins: 0,
    avgScore: null,
    bestScore: null,
    teamGames: 0,
    teamWins: 0,
    _scores: [],
  };
}

function summarize(
  roster: RosterPlayer[],
  games: GameRow[],
  withScores: boolean,
): PlayerStat[] {
  const byId = new Map<number, ReturnType<typeof blank>>();
  roster.forEach((p) => byId.set(p.id, blank(p)));
  const lowerWins = games.length > 0 && games.every((g) => g.lowerWins);
  const higherWins = games.length > 0 && games.every((g) => !g.lowerWins);

  for (const g of games) {
    for (const r of g.players) {
      if (g.isTeam) {
        for (const id of r.members) {
          const s = byId.get(id);
          if (!s) continue;
          s.teamGames += 1;
          if (r.won) s.teamWins += 1;
        }
      } else if (r.rosterId != null) {
        const s = byId.get(r.rosterId);
        if (!s) continue;
        s.games += 1;
        if (r.won) s.wins += 1;
        s.expectedWins += 1 / g.players.length;
        s._scores.push(r.score);
      }
    }
  }

  return Array.from(byId.values())
    .filter((s) => s.games > 0 || s.teamGames > 0)
    .map(({ _scores, ...s }) => {
      const out: PlayerStat = {
        ...s,
        winRate: s.games ? s.wins / s.games : 0,
        expectedWins: Math.round(s.expectedWins * 100) / 100,
      };
      if (withScores && _scores.length) {
        out.avgScore =
          Math.round((_scores.reduce((a, b) => a + b, 0) / _scores.length) * 10) / 10;
        if (lowerWins) out.bestScore = Math.min(..._scores);
        else if (higherWins) out.bestScore = Math.max(..._scores);
      }
      return out;
    })
    .sort(
      (a, b) =>
        b.wins - a.wins ||
        b.winRate - a.winRate ||
        b.teamWins - a.teamWins ||
        a.name.localeCompare(b.name),
    );
}

export function computeStats(roster: RosterPlayer[], games: GameRow[]): Stats {
  const keys = new Map<string, { name: string; rows: GameRow[]; last: number }>();
  for (const g of games) {
    const k = keys.get(g.gameKey) || { name: g.gameName, rows: [], last: 0 };
    k.rows.push(g);
    if (g.endedAt >= k.last) {
      k.last = g.endedAt;
      k.name = g.gameName;
    }
    keys.set(g.gameKey, k);
  }
  const byKey: Record<string, PlayerStat[]> = {};
  keys.forEach((v, key) => {
    byKey[key] = summarize(roster, v.rows, true);
  });
  return {
    totalGames: games.length,
    games: Array.from(keys.entries())
      .map(([key, v]) => ({ key, name: v.name, count: v.rows.length }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    all: summarize(roster, games, false),
    byKey,
    recent: games
      .slice()
      .sort((a, b) => b.endedAt - a.endedAt)
      .slice(0, RECENT_LIMIT)
      .map((g) => ({
        uid: g.uid,
        gameKey: g.gameKey,
        gameName: g.gameName,
        endedAt: g.endedAt,
        players: g.players.map((p) => ({ name: p.name, score: p.score, won: p.won })),
      })),
  };
}
