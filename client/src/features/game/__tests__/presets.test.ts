import { PRESETS, cloneConfig } from '../presets';
import { validateConfig, describeRules } from '../config';

describe('presets', () => {
  test('ids are unique and each matches its config', () => {
    const ids = PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const preset of PRESETS) {
      expect(preset.config.presetId).toBe(preset.id);
    }
  });

  test.each(PRESETS.map((p) => [p.id, p.config] as const))(
    '%s is a valid config',
    (_id, config) => {
      expect(validateConfig(config)).toEqual([]);
      expect(describeRules(config)).not.toBe('');
    },
  );

  test('cloneConfig returns an independent copy', () => {
    const copy = cloneConfig(PRESETS[0].config);
    copy.name = 'Changed';
    expect(PRESETS[0].config.name).toBe('21-Card Rummy');
    expect(Object.isFrozen(copy)).toBe(false);
  });
});

describe('validateConfig', () => {
  const base = cloneConfig(PRESETS.find((p) => p.id === 'generic')!.config);

  test('rejects bad values', () => {
    expect(
      validateConfig({ ...base, elimination: { enabled: true, threshold: 0 } }),
    ).toHaveLength(1);
    expect(
      validateConfig({ ...base, claims: { enabled: true, step: -5 } }),
    ).toHaveLength(1);
    expect(
      validateConfig({
        ...base,
        actions: [
          { id: 'a', label: 'A', isWin: true },
          { id: 'b', label: 'B', isWin: true },
        ],
      }).join(' '),
    ).toMatch(/Only one action/);
    expect(validateConfig({ ...base, name: '  ' })).toHaveLength(1);
  });

  test('a single-winner round needs a winner action', () => {
    const errors = validateConfig({
      ...base,
      round: { ...base.round, requireSingleWinner: true },
    });
    expect(errors.join(' ')).toMatch(/winner/);
  });

  test('rejects a target that is already reached at the start', () => {
    expect(
      validateConfig({
        ...base,
        startingScore: 10,
        targetScore: { value: 10, mode: 'firstToReach' },
      }).join(' '),
    ).toMatch(/already reached/);
  });
});
