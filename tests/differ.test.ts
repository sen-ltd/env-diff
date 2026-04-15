import { describe, expect, it } from 'vitest';
import { diffEnv, hasDifferences } from '../src/differ.js';

function mk(obj: Record<string, string>): Map<string, string> {
  return new Map(Object.entries(obj));
}

describe('diffEnv', () => {
  it('classifies added, removed, changed, and same', () => {
    const a = mk({ KEEP: 'same', REMOVE: 'gone', CHANGE: 'v1' });
    const b = mk({ KEEP: 'same', CHANGE: 'v2', ADDED: 'new' });
    const r = diffEnv(a, b);

    const kinds = Object.fromEntries(r.entries.map((e) => [e.key, e.kind]));
    expect(kinds).toEqual({
      ADDED: 'added',
      CHANGE: 'changed',
      KEEP: 'same',
      REMOVE: 'removed',
    });
    expect(r.counts).toEqual({
      added: 1,
      removed: 1,
      changed: 1,
      same: 1,
      excluded: 0,
    });
  });

  it('sorts entries by key alphabetically', () => {
    const a = mk({ ZEBRA: '1', ALPHA: '2', MID: '3' });
    const b = mk({ ZEBRA: '1', ALPHA: '2', MID: '3' });
    const r = diffEnv(a, b);
    expect(r.entries.map((e) => e.key)).toEqual(['ALPHA', 'MID', 'ZEBRA']);
  });

  it('excludes literal keys', () => {
    const a = mk({ KEEP: '1', TIMESTAMP: '111' });
    const b = mk({ KEEP: '1', TIMESTAMP: '222' });
    const r = diffEnv(a, b, { exclude: ['TIMESTAMP'] });
    expect(r.counts.changed).toBe(0);
    expect(r.counts.excluded).toBe(1);
    expect(r.entries.map((e) => e.key)).toEqual(['KEEP']);
  });

  it('excludes by pattern', () => {
    const a = mk({ CI_BUILD_ID: 'a', CI_JOB: 'x', APP_KEY: '1' });
    const b = mk({ CI_BUILD_ID: 'b', CI_JOB: 'y', APP_KEY: '1' });
    const r = diffEnv(a, b, { excludePattern: /^CI_/ });
    expect(r.counts.excluded).toBe(2);
    expect(r.counts.same).toBe(1);
    expect(r.counts.changed).toBe(0);
  });

  it('carries hash values for changed entries', () => {
    const a = mk({ X: 'hello' });
    const b = mk({ X: 'world' });
    const r = diffEnv(a, b);
    const e = r.entries[0];
    expect(e.kind).toBe('changed');
    if (e.kind === 'changed') {
      expect(e.hashA).not.toBe(e.hashB);
      expect(e.hashA).toMatch(/^[0-9a-f]{8}$/);
    }
  });

  it('hasDifferences is true only when there are non-same entries', () => {
    expect(
      hasDifferences(diffEnv(mk({ A: '1' }), mk({ A: '1' }))),
    ).toBe(false);
    expect(
      hasDifferences(diffEnv(mk({ A: '1' }), mk({ A: '2' }))),
    ).toBe(true);
    expect(
      hasDifferences(diffEnv(mk({ A: '1' }), mk({}))),
    ).toBe(true);
  });
});
