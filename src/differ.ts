// Pure diff: compare two parsed envs and classify every key.
//
// Classification:
//   added    — present in B, absent in A
//   removed  — present in A, absent in B
//   changed  — present in both, hash differs
//   same     — present in both, hash equal
//
// We carry forward the (truncated) hashes so formatters can print
// "DATABASE_URL: a1b2c3d4 -> 9f8e7d6c" without the caller having to
// recompute them. Raw values are carried ONLY because the --show-values
// flag may opt back in. Default formatters MUST NOT emit them.

import { hashValue } from './hasher.js';

export interface DiffOptions {
  /** Literal key names to exclude from both sides before comparison. */
  exclude?: Iterable<string>;
  /** Regex to exclude keys by pattern. */
  excludePattern?: RegExp;
}

export interface AddedEntry {
  kind: 'added';
  key: string;
  hashB: string;
  /** Raw value (only use under --show-values). */
  valueB: string;
}

export interface RemovedEntry {
  kind: 'removed';
  key: string;
  hashA: string;
  valueA: string;
}

export interface ChangedEntry {
  kind: 'changed';
  key: string;
  hashA: string;
  hashB: string;
  valueA: string;
  valueB: string;
}

export interface SameEntry {
  kind: 'same';
  key: string;
  hash: string;
}

export type DiffEntry = AddedEntry | RemovedEntry | ChangedEntry | SameEntry;

export interface DiffResult {
  /** Sorted by key. */
  entries: DiffEntry[];
  counts: {
    added: number;
    removed: number;
    changed: number;
    same: number;
    excluded: number;
  };
}

export function diffEnv(
  a: Map<string, string>,
  b: Map<string, string>,
  opts: DiffOptions = {},
): DiffResult {
  const excludeSet = new Set(opts.exclude ?? []);
  const excludePattern = opts.excludePattern;

  const isExcluded = (key: string): boolean => {
    if (excludeSet.has(key)) return true;
    if (excludePattern && excludePattern.test(key)) return true;
    return false;
  };

  const allKeys = new Set<string>();
  for (const k of a.keys()) allKeys.add(k);
  for (const k of b.keys()) allKeys.add(k);

  const sorted = [...allKeys].sort();

  const entries: DiffEntry[] = [];
  const counts = { added: 0, removed: 0, changed: 0, same: 0, excluded: 0 };

  for (const key of sorted) {
    if (isExcluded(key)) {
      counts.excluded++;
      continue;
    }

    const inA = a.has(key);
    const inB = b.has(key);

    if (inA && !inB) {
      const valueA = a.get(key)!;
      entries.push({
        kind: 'removed',
        key,
        hashA: hashValue(valueA),
        valueA,
      });
      counts.removed++;
    } else if (!inA && inB) {
      const valueB = b.get(key)!;
      entries.push({
        kind: 'added',
        key,
        hashB: hashValue(valueB),
        valueB,
      });
      counts.added++;
    } else if (inA && inB) {
      const valueA = a.get(key)!;
      const valueB = b.get(key)!;
      const hashA = hashValue(valueA);
      const hashB = hashValue(valueB);
      if (hashA === hashB) {
        entries.push({ kind: 'same', key, hash: hashA });
        counts.same++;
      } else {
        entries.push({
          kind: 'changed',
          key,
          hashA,
          hashB,
          valueA,
          valueB,
        });
        counts.changed++;
      }
    }
  }

  return { entries, counts };
}

/** True if the diff contains any added/removed/changed entry. */
export function hasDifferences(result: DiffResult): boolean {
  return result.counts.added + result.counts.removed + result.counts.changed > 0;
}
