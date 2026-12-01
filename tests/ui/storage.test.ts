import { describe, expect, test } from 'vitest';
import { migrateKey } from '../../src/ui/storage';

function fakeStorage(init: Record<string, string>): Storage {
  const m = new Map(Object.entries(init));
  return {
    get length() {
      return m.size;
    },
    clear: () => {
      m.clear();
    },
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

describe('migrateKey (D42)', () => {
  test('moves an old value to the new key', () => {
    const s = fakeStorage({ old: 'save' });
    migrateKey(s, 'old', 'new');
    expect(s.getItem('new')).toBe('save');
    expect(s.getItem('old')).toBeNull();
  });

  test('keeps an existing new value and drops the old one', () => {
    const s = fakeStorage({ old: 'stale', new: 'fresh' });
    migrateKey(s, 'old', 'new');
    expect(s.getItem('new')).toBe('fresh');
    expect(s.getItem('old')).toBeNull();
  });

  test('does nothing when neither key exists', () => {
    const s = fakeStorage({});
    migrateKey(s, 'old', 'new');
    expect(s.length).toBe(0);
  });
});
