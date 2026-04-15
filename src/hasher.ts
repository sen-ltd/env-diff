// Hash a value for "are these two values the same?" comparison without
// leaking the value itself. SHA-256 over UTF-8 bytes, truncated to the first
// 8 hex characters (32 bits).
//
// Why truncate?
//   - A full 64-char hash is noise in the terminal.
//   - 8 hex chars is still 4 billion buckets — for a typical env file with
//     fewer than 100 keys, the birthday-collision probability per pair is
//     astronomically small (≈ n² / 2^33).
//   - The goal is "same or different", not "cryptographically authenticate".
//
// We are NOT using this to prove the original value is secret from the hash
// (8 hex chars of SHA-256 offers zero preimage resistance for short values
// like "true", "false", "8080" — you could rainbow them trivially). The value
// is already secret because the caller never prints it. The hash is just a
// fingerprint so that "DATABASE_URL differs" can be proven without showing
// DATABASE_URL.

import { createHash } from 'node:crypto';

export const HASH_LENGTH = 8;

export function hashValue(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex').slice(0, HASH_LENGTH);
}

/** True when two values are almost certainly the same per our truncated hash. */
export function sameHash(a: string, b: string): boolean {
  return hashValue(a) === hashValue(b);
}
