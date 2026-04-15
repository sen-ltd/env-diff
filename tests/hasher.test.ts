import { describe, expect, it } from 'vitest';
import { HASH_LENGTH, hashValue, sameHash } from '../src/hasher.js';

describe('hashValue', () => {
  it('matches a known SHA-256 vector for "abc"', () => {
    // sha256("abc") = ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad
    expect(hashValue('abc')).toBe('ba7816bf');
  });

  it('matches a known SHA-256 vector for the empty string', () => {
    // sha256("") = e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
    expect(hashValue('')).toBe('e3b0c442');
  });

  it('returns an 8-character hex string', () => {
    const h = hashValue('anything');
    expect(h).toHaveLength(HASH_LENGTH);
    expect(h).toMatch(/^[0-9a-f]{8}$/);
  });

  it('is deterministic', () => {
    expect(hashValue('postgres://localhost/db')).toBe(hashValue('postgres://localhost/db'));
  });

  it('produces different hashes for different inputs', () => {
    expect(hashValue('a')).not.toBe(hashValue('b'));
  });

  it('sameHash returns true for identical strings and false otherwise', () => {
    expect(sameHash('x', 'x')).toBe(true);
    expect(sameHash('x', 'y')).toBe(false);
  });
});
