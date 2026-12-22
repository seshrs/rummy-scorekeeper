import { RUMMY_21_CONFIG } from '../config';
import {
  configFileName,
  parseConfigFile,
  parseGameConfig,
  serializeConfigFile,
} from '../configFile';
import { cloneConfig, PRESETS } from '../presets';

describe('settings files', () => {
  test.each(PRESETS.map((p) => [p.id, p.config] as const))(
    'the %s preset survives a save and load unchanged (apart from its id)',
    (id, config) => {
      const result = parseConfigFile(serializeConfigFile(config));
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.config).toEqual({ ...config, presetId: 'custom' });
      }
    },
  );

  test('a bare config (no wrapper) is accepted', () => {
    const result = parseConfigFile(JSON.stringify(RUMMY_21_CONFIG));
    expect(result.ok).toBe(true);
  });

  test('unknown fields are dropped', () => {
    const dirty = {
      ...cloneConfig(RUMMY_21_CONFIG),
      evil: '<script>',
      round: { ...RUMMY_21_CONFIG.round, extra: 1 },
      actions: [{ ...RUMMY_21_CONFIG.actions[0], onclick: 'x' }],
    };
    const result = parseGameConfig(dirty);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(JSON.stringify(result.config)).not.toMatch(/evil|extra|onclick/);
    }
  });

  test.each([
    ['not json', 'nope'],
    ['an array', '[]'],
    ['a newer version', JSON.stringify({ ...RUMMY_21_CONFIG, version: 2 })],
    ['no name', JSON.stringify({ ...RUMMY_21_CONFIG, name: '  ' })],
    ['a bad direction', JSON.stringify({ ...RUMMY_21_CONFIG, direction: 'x' })],
    [
      'too many actions',
      JSON.stringify({
        ...RUMMY_21_CONFIG,
        actions: new Array(21).fill({ id: 'a', label: 'A' }),
      }),
    ],
    [
      'an action without a label',
      JSON.stringify({ ...RUMMY_21_CONFIG, actions: [{ id: 'a' }] }),
    ],
    [
      'no round rules',
      JSON.stringify({ ...RUMMY_21_CONFIG, round: undefined }),
    ],
    ['a huge file', ' '.repeat(40 * 1024)],
  ])('rejects %s', (_label, text) => {
    expect(parseConfigFile(text).ok).toBe(false);
  });

  test('rules that contradict themselves are rejected with a reason', () => {
    const result = parseGameConfig({
      ...cloneConfig(RUMMY_21_CONFIG),
      actions: [],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(' ')).toMatch(/winner/i);
  });

  test('file names are tidy', () => {
    expect(
      configFileName({ ...RUMMY_21_CONFIG, name: "Grandma's Rummy!" }),
    ).toBe('grandma-s-rummy.scorekeeper.json');
    expect(configFileName({ ...RUMMY_21_CONFIG, name: '???' })).toBe(
      'game.scorekeeper.json',
    );
  });
});
