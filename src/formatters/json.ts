import type { DiffResult } from '../differ.js';

export interface JsonFormatOptions {
  showValues: boolean;
  labelA: string;
  labelB: string;
}

interface JsonEntryAdded {
  kind: 'added';
  key: string;
  hashB: string;
  valueB?: string;
}
interface JsonEntryRemoved {
  kind: 'removed';
  key: string;
  hashA: string;
  valueA?: string;
}
interface JsonEntryChanged {
  kind: 'changed';
  key: string;
  hashA: string;
  hashB: string;
  valueA?: string;
  valueB?: string;
}
interface JsonEntrySame {
  kind: 'same';
  key: string;
  hash: string;
}

type JsonEntry = JsonEntryAdded | JsonEntryRemoved | JsonEntryChanged | JsonEntrySame;

export function formatJson(result: DiffResult, opts: JsonFormatOptions): string {
  const entries: JsonEntry[] = result.entries.map((e) => {
    switch (e.kind) {
      case 'added': {
        const out: JsonEntryAdded = { kind: 'added', key: e.key, hashB: e.hashB };
        if (opts.showValues) out.valueB = e.valueB;
        return out;
      }
      case 'removed': {
        const out: JsonEntryRemoved = { kind: 'removed', key: e.key, hashA: e.hashA };
        if (opts.showValues) out.valueA = e.valueA;
        return out;
      }
      case 'changed': {
        const out: JsonEntryChanged = {
          kind: 'changed',
          key: e.key,
          hashA: e.hashA,
          hashB: e.hashB,
        };
        if (opts.showValues) {
          out.valueA = e.valueA;
          out.valueB = e.valueB;
        }
        return out;
      }
      case 'same':
        return { kind: 'same', key: e.key, hash: e.hash };
    }
  });

  const doc = {
    labelA: opts.labelA,
    labelB: opts.labelB,
    showValues: opts.showValues,
    counts: result.counts,
    entries,
  };
  return JSON.stringify(doc, null, 2) + '\n';
}
