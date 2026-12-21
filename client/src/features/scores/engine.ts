/**
 * Pure scoring engine. No Redux, no sockets, no React: reducers and selectors
 * are thin wrappers around these functions.
 *
 * Totals, activity, rounds played and the dealer are all derived from the
 * recorded `roundScores` and `claims`, so undo is "drop the round and
 * recompute" rather than subtracting.
 */

export function isEliminated(total: number, cfg: GameConfig): boolean {
  if (!cfg.elimination.enabled) return false;
  return cfg.direction === 'lowestWins'
    ? total >= cfg.elimination.threshold
    : total <= -cfg.elimination.threshold;
}

/** Points a round adds to a player's total. */
export function roundContribution(
  score: RoundScoreType,
  claims: number,
  cfg: GameConfig,
): number {
  if (score.freeOfClaims) {
    return 0;
  }
  if (score.points == null) {
    throw new Error('calculateTotalScore: expected non-null points');
  }
  return score.points + (cfg.claims.enabled ? claims : 0);
}

export function findAction(
  cfg: GameConfig,
  actionId: ActionType | null,
): RoundActionConfig | undefined {
  return actionId == null
    ? undefined
    : cfg.actions.find((action) => action.id === actionId);
}

export function isWinningScore(score: RoundScoreType, cfg: GameConfig) {
  return !!findAction(cfg, score.action)?.isWin;
}

/**
 * Close out `roundIdx` for one player: bank the round's points and, if they
 * are still in, open a fresh entry for the next round.
 */
export function advancePlayer(
  player: PlayerType,
  roundIdx: number,
  claims: number,
  cfg: GameConfig,
): PlayerType {
  let { active, totalScore, lastRoundPlayed } = player;
  if (active) {
    lastRoundPlayed += 1;
    totalScore += roundContribution(player.roundScores[roundIdx], claims, cfg);
    active = !isEliminated(totalScore, cfg);
  }
  return {
    ...player,
    active,
    totalScore,
    lastRoundPlayed,
    roundScores: [
      ...player.roundScores,
      { freeOfClaims: !active, points: 0, action: null },
    ],
  };
}

/** The next seat, clockwise, held by a player who is still in the game. */
export function nextDealerIndex(
  players: PlayerType[],
  current: number,
): number {
  if (!players.some((player) => player.active)) return current;
  let index = current;
  do {
    index = (index + 1) % players.length;
  } while (!players[index].active);
  return index;
}

/**
 * Replay the first `completedRounds` rounds from scratch to derive each
 * player's total, activity and rounds played, plus the dealer. The dealer
 * starts at seat 0 and moves on after every completed round.
 */
export function recompute(
  players: PlayerType[],
  claims: number[],
  completedRounds: number,
  cfg: GameConfig,
): { players: PlayerType[]; currentDealerIndex: number } {
  let replayed = players.map<PlayerType>((player) => ({
    ...player,
    active: true,
    totalScore: cfg.startingScore ?? 0,
    lastRoundPlayed: 0,
  }));
  let dealer = 0;
  for (let round = 0; round < completedRounds; round++) {
    replayed = replayed.map((player) =>
      advancePlayer(player, round, claims[round], cfg),
    );
    dealer = nextDealerIndex(replayed, dealer);
  }
  return {
    players: replayed.map((player, i) => ({
      ...player,
      // Keep the recorded entries (advancePlayer appends fresh ones).
      roundScores: players[i].roundScores,
    })),
    currentDealerIndex: dealer,
  };
}

/** All problems with the scores entered for the current (open) round. */
export function validateRound(state: GameStateType, cfg: GameConfig) {
  const errors: string[] = [];
  const roundIdx = state.claims.length - 1;

  const winners = state.players.filter((player) =>
    isWinningScore(player.roundScores[roundIdx], cfg),
  );
  if (cfg.round.requireSingleWinner) {
    if (winners.length !== 1 || !winners[0].active) {
      // There should be exactly 1 winner and they should be active
      errors.push('There must be exactly one active winner.');
    }
  }

  if (cfg.claims.enabled) {
    const claims = state.claims[roundIdx];
    if (claims < 0 || claims % cfg.claims.step !== 0) {
      errors.push(
        `Claims must be a non-negative multiple of ${cfg.claims.step}.`,
      );
    }
  }

  let pointsSum = 0;
  for (const player of state.players) {
    if (!player.active) continue;
    const score = player.roundScores[roundIdx];
    if (!score.freeOfClaims && score.points != null) pointsSum += score.points;
    if (!score.freeOfClaims && score.points == null) {
      // Each player's score must be non-null if they aren't free of claims
      errors.push(`${player.name} needs a score.`);
      continue;
    }
    const action = findAction(cfg, score.action);
    if (action) {
      if (
        action.fixedPoints != null &&
        !score.freeOfClaims &&
        score.points !== action.fixedPoints
      ) {
        errors.push(`${action.label} must be ${action.fixedPoints} points.`);
      }
      if (action.freeOfClaims && !score.freeOfClaims) {
        errors.push(`${action.label} must be free of claims.`);
      }
    }
    if (score.points != null) {
      if (!cfg.round.allowNegativePoints && score.points < 0) {
        errors.push(`${player.name}: points cannot be negative.`);
      }
      if (
        cfg.round.maxPointsPerEntry != null &&
        score.points > cfg.round.maxPointsPerEntry
      ) {
        errors.push(
          `${player.name}: points cannot exceed ${cfg.round.maxPointsPerEntry}.`,
        );
      }
    }
  }
  if (cfg.round.zeroSum && errors.length === 0 && pointsSum !== 0) {
    errors.push(`Points must add up to zero (currently ${pointsSum}).`);
  }
  return { valid: errors.length === 0, errors };
}

export function numActivePlayers(players: PlayerType[]): number {
  return players.filter((player) => player.active).length;
}

export function hasReachedTarget(total: number, cfg: GameConfig): boolean {
  const target = cfg.targetScore;
  if (!target) return false;
  return target.mode === 'reachOrPass'
    ? total <= target.value
    : total >= target.value;
}

/**
 * The game is over when the scorekeeper ends it, someone reaches the target
 * score, or (with elimination on) only one player is left. In rounds mode
 * totals only change when a round completes, so targets are checked then.
 */
export function isGameOver(state: GameStateType, cfg: GameConfig): boolean {
  if (state.ended) return true;
  if (state.players.some((p) => hasReachedTarget(p.totalScore, cfg))) {
    return true;
  }
  return cfg.elimination.enabled && numActivePlayers(state.players) === 1;
}

/**
 * Sort players in increasing rank order (best first). Active players beat
 * eliminated ones. Among active players the better score wins: lower for
 * 'lowestWins', higher for 'highestWins'. Eliminated players rank by who
 * lasted more rounds, then by score.
 */
export function rankPlayers(
  players: PlayerType[],
  cfg: GameConfig,
): PlayerType[] {
  const better = cfg.direction === 'lowestWins' ? 1 : -1;
  return [...players].sort((player1, player2) => {
    if (player1.active && player2.active) {
      return better * (player1.totalScore - player2.totalScore);
    } else if (player1.active) {
      return -1;
    } else if (player2.active) {
      return 1;
    } else if (player1.lastRoundPlayed !== player2.lastRoundPlayed) {
      // If both are inactive, whoever played more rounds has a higher rank
      return player2.lastRoundPlayed - player1.lastRoundPlayed;
    }
    // Same lastRoundPlayed: rank by score
    return better * (player1.totalScore - player2.totalScore);
  });
}

/** The best-ranked players: everyone tied with first place. */
export function leaders(players: PlayerType[], cfg: GameConfig): PlayerType[] {
  const [best] = rankPlayers(players, cfg);
  if (!best) return [];
  return players.filter(
    (player) =>
      player.active === best.active && player.totalScore === best.totalScore,
  );
}

/** Ledger mode: every total is the starting score plus that player's entries. */
export function ledgerTotals(
  players: PlayerType[],
  ledger: LedgerEntryType[],
  cfg: GameConfig,
): PlayerType[] {
  const totals = new Map<string, number>();
  for (const entry of ledger) {
    totals.set(entry.playerId, (totals.get(entry.playerId) ?? 0) + entry.delta);
  }
  return players.map((player) => ({
    ...player,
    totalScore: (cfg.startingScore ?? 0) + (totals.get(player.id) ?? 0),
  }));
}
