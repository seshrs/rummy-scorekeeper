import {
  getConfig,
  normalizeGameState,
  RUMMY_21_CONFIG,
  SUPPORTED_CONFIG_VERSION,
} from '../config';

describe('RUMMY_21_CONFIG', () => {
  test('matches the original hard-coded rules', () => {
    expect(RUMMY_21_CONFIG).toEqual({
      version: 1,
      presetId: 'rummy21',
      name: '21-Card Rummy',
      direction: 'lowestWins',
      elimination: { enabled: true, threshold: 500 },
      claims: { enabled: true, step: 10 },
      actions: [
        {
          id: 'win',
          label: 'Win',
          fixedPoints: 0,
          isWin: true,
          freeOfClaims: true,
          lockPoints: true,
        },
        { id: 'scoot', label: 'Scoot', fixedPoints: 30, lockPoints: true },
        {
          id: 'middleScoot',
          label: 'Middle Scoot',
          fixedPoints: 60,
          lockPoints: true,
        },
      ],
      round: {
        requireSingleWinner: true,
        allowNegativePoints: true,
        maxPointsPerEntry: 100,
        minPlayers: 2,
      },
      entryMode: 'rounds',
      teams: { enabled: false },
      showDealer: true,
    });
  });

  test('is frozen', () => {
    expect(Object.isFrozen(RUMMY_21_CONFIG)).toBe(true);
  });
});

describe('getConfig / normalizeGameState', () => {
  const legacy: GameStateType = {
    numPlayers: 0,
    players: [],
    claims: [],
    currentDealerIndex: 0,
  };

  test('configless (older) games are Rummy', () => {
    expect(getConfig(legacy)).toBe(RUMMY_21_CONFIG);
    expect(normalizeGameState(legacy)).toEqual({
      ...legacy,
      config: RUMMY_21_CONFIG,
    });
  });

  test('keeps an explicit config and does not mutate its input', () => {
    const config = { ...RUMMY_21_CONFIG, name: 'House rules' };
    const input = { ...legacy, config };
    expect(normalizeGameState(input)?.config).toBe(config);
    expect(legacy).not.toHaveProperty('config');
  });

  test('rejects configs newer than this client understands', () => {
    const future = {
      ...legacy,
      config: { ...RUMMY_21_CONFIG, version: SUPPORTED_CONFIG_VERSION + 1 },
    } as unknown as GameStateType;
    expect(normalizeGameState(future)).toBeNull();
  });
});
