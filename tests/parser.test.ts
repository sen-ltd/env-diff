import { describe, expect, it } from 'vitest';
import { parseEnv } from '../src/parser.js';

describe('parseEnv', () => {
  it('parses simple KEY=value pairs', () => {
    const r = parseEnv('FOO=bar\nBAZ=qux\n');
    expect(r.entries.get('FOO')).toBe('bar');
    expect(r.entries.get('BAZ')).toBe('qux');
    expect(r.malformedLines).toEqual([]);
  });

  it('ignores comments and blank lines', () => {
    const r = parseEnv('# a comment\n\nFOO=bar\n  # indented comment\nBAZ=qux\n');
    expect(r.entries.size).toBe(2);
    expect(r.malformedLines).toEqual([]);
  });

  it('strips an export prefix', () => {
    const r = parseEnv('export FOO=bar\n');
    expect(r.entries.get('FOO')).toBe('bar');
  });

  it('parses double-quoted values with escape sequences', () => {
    const r = parseEnv('MSG="line1\\nline2"\nQ="a \\"b\\" c"\n');
    expect(r.entries.get('MSG')).toBe('line1\nline2');
    expect(r.entries.get('Q')).toBe('a "b" c');
  });

  it('parses single-quoted values literally', () => {
    const r = parseEnv("RAW='a b $NOT_INTERPOLATED'\n");
    expect(r.entries.get('RAW')).toBe('a b $NOT_INTERPOLATED');
  });

  it('strips trailing inline comments from unquoted values', () => {
    const r = parseEnv('FOO=bar # trailing\nBAZ=qux  #tight\n');
    expect(r.entries.get('FOO')).toBe('bar');
    expect(r.entries.get('BAZ')).toBe('qux');
  });

  it('does not treat a # inside a value as a comment when no space before it', () => {
    const r = parseEnv('HASHY=abc#def\n');
    expect(r.entries.get('HASHY')).toBe('abc#def');
  });

  it('handles values with equals signs in them', () => {
    const r = parseEnv('TOKEN=a=b=c\n');
    expect(r.entries.get('TOKEN')).toBe('a=b=c');
  });

  it('returns malformed line numbers for unparseable lines', () => {
    const r = parseEnv('FOO=bar\nno_equals_here\nBAZ=qux\n1STARTSDIGIT=x\n');
    expect(r.entries.get('FOO')).toBe('bar');
    expect(r.entries.get('BAZ')).toBe('qux');
    expect(r.malformedLines).toEqual([2, 4]);
  });

  it('handles empty values', () => {
    const r = parseEnv('EMPTY=\nSTILL_EMPTY=""\n');
    expect(r.entries.get('EMPTY')).toBe('');
    expect(r.entries.get('STILL_EMPTY')).toBe('');
  });

  it('normalizes CRLF line endings', () => {
    const r = parseEnv('FOO=bar\r\nBAZ=qux\r\n');
    expect(r.entries.get('FOO')).toBe('bar');
    expect(r.entries.get('BAZ')).toBe('qux');
  });
});
