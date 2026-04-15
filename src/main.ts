#!/usr/bin/env node
// env-diff CLI entry point. All IO is injectable so tests drive the same
// code path as `node dist/main.js a.env b.env`.

import { readFileSync } from 'node:fs';
import { parseEnv } from './parser.js';
import { diffEnv, hasDifferences } from './differ.js';
import { formatText } from './formatters/text.js';
import { formatJson } from './formatters/json.js';
import { formatGithub } from './formatters/github.js';

export interface RunIO {
  argv: string[];
  env: NodeJS.ProcessEnv;
  stdout: NodeJS.WritableStream;
  stderr: NodeJS.WritableStream;
  readFile?: (path: string) => string;
}

type Format = 'text' | 'json' | 'github';

interface ParsedArgs {
  fileA: string | null;
  fileB: string | null;
  format: Format;
  showValues: boolean;
  exclude: string[];
  excludePattern: RegExp | null;
  failOnDiff: boolean;
  includeSame: boolean;
  help: boolean;
  version: boolean;
}

const VERSION = '0.1.0';

const HELP = `env-diff ${VERSION} — compare two .env files without leaking values.

Usage:
  env-diff <a.env> <b.env> [options]

Output:
  --format text|json|github       default: text
  --include-same                  also list keys that are identical on both sides
  --show-values                   DANGEROUS: print actual values (opt-in, warns)

Filtering:
  --exclude KEY1,KEY2             ignore these exact keys
  --exclude-pattern REGEX         ignore keys matching this regex

Exit:
  --fail-on-diff                  exit 1 if any diff found (default: exit 0)

Exit codes:
  0 success (no diff, or --fail-on-diff not set)
  1 differences found and --fail-on-diff was set
  2 bad command-line arguments, IO error, or parser error

How "changed" is decided:
  Values are hashed with SHA-256 truncated to 8 hex characters. If the two
  truncated hashes differ, the value differs. If they match, the values are
  (with astronomically high probability) the same. The raw values are never
  printed unless --show-values is passed, at which point a loud warning is
  emitted to stderr first.

Github Actions:
  --format github emits ::warning:: annotations (visible on the PR "Files
  changed" view) for each added/removed/changed key, plus a ::notice::
  summary. Values are NEVER included in annotations regardless of flags.

Examples:
  env-diff .env.staging .env.prod
  env-diff a.env b.env --format json --fail-on-diff
  env-diff a.env b.env --exclude TIMESTAMP,BUILD_ID
  env-diff a.env b.env --exclude-pattern '^CI_'
`;

function parseArgs(
  argv: string[],
): { ok: true; args: ParsedArgs } | { ok: false; error: string } {
  const a: ParsedArgs = {
    fileA: null,
    fileB: null,
    format: 'text',
    showValues: false,
    exclude: [],
    excludePattern: null,
    failOnDiff: false,
    includeSame: false,
    help: false,
    version: false,
  };

  const positional: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      a.help = true;
    } else if (arg === '-V' || arg === '--version') {
      a.version = true;
    } else if (arg === '--format') {
      const v = argv[++i];
      if (v !== 'text' && v !== 'json' && v !== 'github') {
        return { ok: false, error: `--format must be text|json|github, got: ${v}` };
      }
      a.format = v;
    } else if (arg === '--show-values') {
      a.showValues = true;
    } else if (arg === '--fail-on-diff') {
      a.failOnDiff = true;
    } else if (arg === '--include-same') {
      a.includeSame = true;
    } else if (arg === '--exclude') {
      const v = argv[++i];
      if (!v) return { ok: false, error: '--exclude requires KEY[,KEY...]' };
      a.exclude = v.split(',').map((s) => s.trim()).filter((s) => s !== '');
      if (a.exclude.length === 0) {
        return { ok: false, error: '--exclude requires at least one key name' };
      }
    } else if (arg === '--exclude-pattern') {
      const v = argv[++i];
      if (!v) return { ok: false, error: '--exclude-pattern requires a regex' };
      try {
        a.excludePattern = new RegExp(v);
      } catch (err) {
        return {
          ok: false,
          error: `--exclude-pattern is not a valid regex: ${(err as Error).message}`,
        };
      }
    } else if (arg.startsWith('--')) {
      return { ok: false, error: `unknown flag: ${arg}` };
    } else {
      positional.push(arg);
    }
  }

  if (!a.help && !a.version) {
    if (positional.length !== 2) {
      return {
        ok: false,
        error: `expected 2 positional arguments (fileA fileB), got ${positional.length}`,
      };
    }
    a.fileA = positional[0];
    a.fileB = positional[1];
  }

  return { ok: true, args: a };
}

export async function run(io: RunIO): Promise<number> {
  const parsed = parseArgs(io.argv);
  if (!parsed.ok) {
    io.stderr.write(`error: ${parsed.error}\n`);
    io.stderr.write(`run with --help for usage\n`);
    return 2;
  }
  const args = parsed.args;

  if (args.help) {
    io.stdout.write(HELP);
    return 0;
  }
  if (args.version) {
    io.stdout.write(`${VERSION}\n`);
    return 0;
  }

  const reader = io.readFile ?? ((p: string) => readFileSync(p, 'utf8'));

  let textA: string;
  let textB: string;
  try {
    textA = reader(args.fileA!);
    textB = reader(args.fileB!);
  } catch (err) {
    io.stderr.write(`error: ${(err as Error).message}\n`);
    return 2;
  }

  const parseA = parseEnv(textA);
  const parseB = parseEnv(textB);

  if (parseA.malformedLines.length > 0) {
    io.stderr.write(
      `warning: ${args.fileA}: ${parseA.malformedLines.length} malformed line(s) skipped: ${parseA.malformedLines.join(',')}\n`,
    );
  }
  if (parseB.malformedLines.length > 0) {
    io.stderr.write(
      `warning: ${args.fileB}: ${parseB.malformedLines.length} malformed line(s) skipped: ${parseB.malformedLines.join(',')}\n`,
    );
  }

  if (args.showValues) {
    // Loud warning, always to stderr, regardless of format. We want this
    // to show up in CI logs for review.
    io.stderr.write(
      'WARNING: --show-values is enabled. Actual .env values will be printed. ' +
        'Make sure the output is not being captured to a place secrets should not live.\n',
    );
  }

  const diff = diffEnv(parseA.entries, parseB.entries, {
    exclude: args.exclude,
    excludePattern: args.excludePattern ?? undefined,
  });

  let out: string;
  if (args.format === 'json') {
    out = formatJson(diff, {
      showValues: args.showValues,
      labelA: args.fileA!,
      labelB: args.fileB!,
    });
  } else if (args.format === 'github') {
    out = formatGithub(diff, {
      labelA: args.fileA!,
      labelB: args.fileB!,
    });
  } else {
    out = formatText(diff, {
      showValues: args.showValues,
      labelA: args.fileA!,
      labelB: args.fileB!,
      includeSame: args.includeSame,
    });
  }
  io.stdout.write(out);

  if (args.failOnDiff && hasDifferences(diff)) {
    return 1;
  }
  return 0;
}

// Only run when executed directly (not when imported by tests).
const isMain =
  import.meta.url === `file://${process.argv[1]}` ||
  process.argv[1]?.endsWith('/dist/main.js') ||
  process.argv[1]?.endsWith('\\dist\\main.js');

if (isMain) {
  run({
    argv: process.argv.slice(2),
    env: process.env,
    stdout: process.stdout,
    stderr: process.stderr,
  }).then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      process.stderr.write(`fatal: ${(err as Error).message}\n`);
      process.exitCode = 1;
    },
  );
}
