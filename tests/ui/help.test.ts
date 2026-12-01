import { describe, expect, test } from 'vitest';
import { MAP_MODES } from '../../src/render/modes';
import { TOOLS } from '../../src/ui/godtools';
import { HELP_KEY, helpSections } from '../../src/ui/help';
import { CHRONICLE_KEY, LABELS, WORLD_KEY } from '../../src/ui/modes';

describe('help overlay (D41)', () => {
  const lines = helpSections().flatMap((s) => s.lines);
  const keyed = (key: string): string[] =>
    lines.filter((l) => l.keys.includes(key.toUpperCase())).map((l) => l.text);

  test('lists every map mode and god tool with its key', () => {
    for (const m of MAP_MODES) {
      const [text] = keyed(LABELS[m].key);
      expect(text).toContain(LABELS[m].label);
    }
    for (const t of TOOLS) expect(keyed(t.key)).toEqual([`${t.label}: ${t.help}`]);
    expect(keyed(WORLD_KEY)).toHaveLength(1);
    expect(keyed(CHRONICLE_KEY)).toHaveLength(1);
    expect(keyed(HELP_KEY)).toHaveLength(1);
  });

  test('no key is bound twice', () => {
    const keys = lines.flatMap((l) => l.keys);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
