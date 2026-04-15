// GitHub Actions workflow command formatter.
//
// Emits `::warning::` (for added/removed/changed) annotations that show up
// directly on the PR "Files changed" view and in the workflow summary, plus
// a `::notice::` with the overall summary line.
//
// Reference: https://docs.github.com/en/actions/using-workflows/workflow-commands-for-github-actions
//
// We deliberately use `warning` instead of `error` because env drift between
// files is usually worth surfacing but not always worth failing the build —
// `--fail-on-diff` is the user's opt-in for that. Annotations themselves do
// not change exit code.
//
// Values are NEVER included in annotations regardless of --show-values,
// because workflow command output is captured in logs that often flow to
// third-party observability (Datadog, Loggly, whatever). The annotation
// format's whole point is to be PR-visible, and PR visibility for secrets
// is a hard no.

import type { DiffResult } from '../differ.js';

export interface GithubFormatOptions {
  labelA: string;
  labelB: string;
}

export function formatGithub(result: DiffResult, opts: GithubFormatOptions): string {
  const lines: string[] = [];

  for (const entry of result.entries) {
    switch (entry.kind) {
      case 'added':
        lines.push(
          `::warning title=env-diff::key ${escape(entry.key)} added in ${escape(opts.labelB)} (hash ${entry.hashB})`,
        );
        break;
      case 'removed':
        lines.push(
          `::warning title=env-diff::key ${escape(entry.key)} removed from ${escape(opts.labelB)} (was in ${escape(opts.labelA)}, hash ${entry.hashA})`,
        );
        break;
      case 'changed':
        lines.push(
          `::warning title=env-diff::key ${escape(entry.key)} changed ${entry.hashA} -> ${entry.hashB}`,
        );
        break;
      case 'same':
        // Do not annotate same entries; they are noise.
        break;
    }
  }

  lines.push(
    `::notice title=env-diff summary::+${result.counts.added} added, -${result.counts.removed} removed, ~${result.counts.changed} changed, =${result.counts.same} same, ${result.counts.excluded} excluded`,
  );

  return lines.join('\n') + '\n';
}

// Workflow commands treat `%`, `\r`, and `\n` specially in the message
// portion. See https://github.com/actions/toolkit/issues/193.
function escape(s: string): string {
  return s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}
