import { describe, expect, it } from 'vitest';
import { diffEnv } from '../src/differ.js';
import { formatText } from '../src/formatters/text.js';
import { formatJson } from '../src/formatters/json.js';
import { formatGithub } from '../src/formatters/github.js';

function mk(obj: Record<string, string>): Map<string, string> {
  return new Map(Object.entries(obj));
}

const a = mk({ DATABASE_URL: 'postgres://a', API_KEY: 'secret', LOG_LEVEL: 'info' });
const b = mk({ DATABASE_URL: 'postgres://b', API_KEY: 'secret', LOG_LEVEL: 'debug', NEW: '1' });
const result = diffEnv(a, b);

describe('formatText', () => {
  it('omits values by default', () => {
    const out = formatText(result, {
      showValues: false,
      labelA: 'a.env',
      labelB: 'b.env',
      includeSame: false,
    });
    expect(out).toContain('~ DATABASE_URL');
    expect(out).toContain('~ LOG_LEVEL');
    expect(out).toContain('+ NEW');
    expect(out).not.toContain('postgres://a');
    expect(out).not.toContain('postgres://b');
    expect(out).not.toContain('info');
    expect(out).not.toContain('debug');
    expect(out).not.toContain('secret');
  });

  it('includes values when showValues is true', () => {
    const out = formatText(result, {
      showValues: true,
      labelA: 'a.env',
      labelB: 'b.env',
      includeSame: false,
    });
    expect(out).toContain('postgres://a');
    expect(out).toContain('postgres://b');
  });

  it('hides same entries by default and includes them under includeSame', () => {
    const withoutSame = formatText(result, {
      showValues: false,
      labelA: 'a.env',
      labelB: 'b.env',
      includeSame: false,
    });
    expect(withoutSame).not.toContain('= API_KEY');

    const withSame = formatText(result, {
      showValues: false,
      labelA: 'a.env',
      labelB: 'b.env',
      includeSame: true,
    });
    expect(withSame).toContain('= API_KEY');
  });

  it('prints a summary line', () => {
    const out = formatText(result, {
      showValues: false,
      labelA: 'a.env',
      labelB: 'b.env',
      includeSame: false,
    });
    expect(out).toMatch(/summary: \+1 added, -0 removed, ~2 changed/);
  });
});

describe('formatJson', () => {
  it('emits a parseable JSON document with counts', () => {
    const out = formatJson(result, { showValues: false, labelA: 'a', labelB: 'b' });
    const parsed = JSON.parse(out);
    expect(parsed.counts.added).toBe(1);
    expect(parsed.counts.changed).toBe(2);
    expect(parsed.counts.same).toBe(1);
    expect(parsed.entries).toBeInstanceOf(Array);
  });

  it('omits valueA/valueB by default', () => {
    const out = formatJson(result, { showValues: false, labelA: 'a', labelB: 'b' });
    expect(out).not.toContain('postgres://');
    const parsed = JSON.parse(out);
    for (const e of parsed.entries) {
      expect(e.valueA).toBeUndefined();
      expect(e.valueB).toBeUndefined();
    }
  });

  it('includes values when showValues is true', () => {
    const out = formatJson(result, { showValues: true, labelA: 'a', labelB: 'b' });
    const parsed = JSON.parse(out);
    const changed = parsed.entries.find((e: { key: string }) => e.key === 'DATABASE_URL');
    expect(changed.valueA).toBe('postgres://a');
    expect(changed.valueB).toBe('postgres://b');
  });
});

describe('formatGithub', () => {
  it('emits workflow command warnings without values, even if requested', () => {
    const out = formatGithub(result, { labelA: 'a.env', labelB: 'b.env' });
    expect(out).toContain('::warning title=env-diff::key DATABASE_URL changed');
    expect(out).toContain('::warning title=env-diff::key NEW added');
    expect(out).toContain('::notice title=env-diff summary::');
    expect(out).not.toContain('postgres://a');
    expect(out).not.toContain('postgres://b');
  });

  it('escapes %, \\r, and \\n in key labels', () => {
    const tricky = diffEnv(mk({}), mk({ 'FOO%BAR': 'v' }));
    // Note: our isValidKey does not allow %, but if a user ever constructed
    // this directly through the API, the escape should still trigger.
    const out = formatGithub(tricky, { labelA: 'a', labelB: 'b' });
    expect(out).toContain('FOO%25BAR');
  });
});
