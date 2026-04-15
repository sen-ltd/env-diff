import type { DiffResult } from '../differ.js';

export interface TextFormatOptions {
  /** When true, actual values are printed. DEFAULT OFF. */
  showValues: boolean;
  /** Label for the "A" file (left side). */
  labelA: string;
  /** Label for the "B" file (right side). */
  labelB: string;
  /** Include `same` entries in the output. Off by default. */
  includeSame: boolean;
}

export function formatText(result: DiffResult, opts: TextFormatOptions): string {
  const lines: string[] = [];
  lines.push(`env-diff ${opts.labelA} ${opts.labelB}`);
  lines.push('');

  for (const entry of result.entries) {
    switch (entry.kind) {
      case 'added':
        if (opts.showValues) {
          lines.push(`+ ${entry.key}  (${entry.hashB})  ${entry.valueB}`);
        } else {
          lines.push(`+ ${entry.key}  (${entry.hashB})`);
        }
        break;
      case 'removed':
        if (opts.showValues) {
          lines.push(`- ${entry.key}  (${entry.hashA})  ${entry.valueA}`);
        } else {
          lines.push(`- ${entry.key}  (${entry.hashA})`);
        }
        break;
      case 'changed':
        if (opts.showValues) {
          lines.push(
            `~ ${entry.key}  (${entry.hashA} -> ${entry.hashB})  ${entry.valueA} -> ${entry.valueB}`,
          );
        } else {
          lines.push(`~ ${entry.key}  (${entry.hashA} -> ${entry.hashB})`);
        }
        break;
      case 'same':
        if (opts.includeSame) {
          lines.push(`= ${entry.key}  (${entry.hash})`);
        }
        break;
    }
  }

  lines.push('');
  lines.push(
    `summary: +${result.counts.added} added, -${result.counts.removed} removed, ~${result.counts.changed} changed, =${result.counts.same} same, ${result.counts.excluded} excluded`,
  );
  return lines.join('\n') + '\n';
}
