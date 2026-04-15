import { describe, expect, it } from 'vitest';
import { run, type RunIO } from '../src/main.js';

class MemStream {
  chunks: string[] = [];
  write(chunk: string | Uint8Array): boolean {
    this.chunks.push(typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk));
    return true;
  }
  get output(): string {
    return this.chunks.join('');
  }
}

function makeIO(
  argv: string[],
  files: Record<string, string> = {},
): { io: RunIO; stdout: MemStream; stderr: MemStream } {
  const stdout = new MemStream();
  const stderr = new MemStream();
  const io: RunIO = {
    argv,
    env: {},
    stdout: stdout as unknown as NodeJS.WritableStream,
    stderr: stderr as unknown as NodeJS.WritableStream,
    readFile: (path: string) => {
      if (!(path in files)) {
        throw new Error(`ENOENT: ${path}`);
      }
      return files[path];
    },
  };
  return { io, stdout, stderr };
}

const A = 'DATABASE_URL=postgres://a\nAPI_KEY=same\nLOG_LEVEL=info\n';
const B = 'DATABASE_URL=postgres://b\nAPI_KEY=same\nLOG_LEVEL=debug\nNEW=1\n';

describe('run', () => {
  it('prints help with --help and exits 0', async () => {
    const { io, stdout } = makeIO(['--help']);
    const code = await run(io);
    expect(code).toBe(0);
    expect(stdout.output).toContain('env-diff');
    expect(stdout.output).toContain('Usage:');
  });

  it('prints version with --version', async () => {
    const { io, stdout } = makeIO(['--version']);
    const code = await run(io);
    expect(code).toBe(0);
    expect(stdout.output.trim()).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('exits 2 on bad args (missing files)', async () => {
    const { io, stderr } = makeIO([]);
    const code = await run(io);
    expect(code).toBe(2);
    expect(stderr.output).toContain('error:');
  });

  it('exits 2 on unknown flag', async () => {
    const { io, stderr } = makeIO(['--nope', 'a', 'b']);
    const code = await run(io);
    expect(code).toBe(2);
    expect(stderr.output).toContain('unknown flag');
  });

  it('exits 2 when a file cannot be read', async () => {
    const { io, stderr } = makeIO(['missing-a.env', 'missing-b.env']);
    const code = await run(io);
    expect(code).toBe(2);
    expect(stderr.output).toContain('ENOENT');
  });

  it('diffs two files and exits 0 by default even with diffs', async () => {
    const { io, stdout } = makeIO(['a.env', 'b.env'], { 'a.env': A, 'b.env': B });
    const code = await run(io);
    expect(code).toBe(0);
    expect(stdout.output).toContain('~ DATABASE_URL');
    expect(stdout.output).toContain('+ NEW');
    expect(stdout.output).not.toContain('postgres://a');
  });

  it('--fail-on-diff exits 1 when differences exist', async () => {
    const { io } = makeIO(['a.env', 'b.env', '--fail-on-diff'], {
      'a.env': A,
      'b.env': B,
    });
    const code = await run(io);
    expect(code).toBe(1);
  });

  it('--fail-on-diff exits 0 when files are identical', async () => {
    const { io } = makeIO(['a.env', 'b.env', '--fail-on-diff'], {
      'a.env': 'FOO=bar\n',
      'b.env': 'FOO=bar\n',
    });
    const code = await run(io);
    expect(code).toBe(0);
  });

  it('--show-values warns loudly on stderr and then prints values', async () => {
    const { io, stdout, stderr } = makeIO(['a.env', 'b.env', '--show-values'], {
      'a.env': A,
      'b.env': B,
    });
    const code = await run(io);
    expect(code).toBe(0);
    expect(stderr.output).toContain('WARNING: --show-values is enabled');
    expect(stdout.output).toContain('postgres://a');
    expect(stdout.output).toContain('postgres://b');
  });

  it('--exclude drops keys from comparison', async () => {
    const { io, stdout } = makeIO(['a.env', 'b.env', '--exclude', 'DATABASE_URL,LOG_LEVEL'], {
      'a.env': A,
      'b.env': B,
    });
    const code = await run(io);
    expect(code).toBe(0);
    expect(stdout.output).not.toContain('DATABASE_URL');
    expect(stdout.output).not.toContain('LOG_LEVEL');
    expect(stdout.output).toContain('+ NEW');
  });

  it('--exclude-pattern drops keys matching a regex', async () => {
    const aPat = 'CI_BUILD=1\nCI_JOB=a\nAPP=v1\n';
    const bPat = 'CI_BUILD=2\nCI_JOB=b\nAPP=v1\n';
    const { io, stdout } = makeIO(
      ['a.env', 'b.env', '--exclude-pattern', '^CI_', '--fail-on-diff'],
      { 'a.env': aPat, 'b.env': bPat },
    );
    const code = await run(io);
    expect(code).toBe(0); // everything interesting was excluded
    expect(stdout.output).not.toContain('CI_BUILD');
    expect(stdout.output).not.toContain('CI_JOB');
  });

  it('--format json produces parseable JSON', async () => {
    const { io, stdout } = makeIO(['a.env', 'b.env', '--format', 'json'], {
      'a.env': A,
      'b.env': B,
    });
    await run(io);
    const parsed = JSON.parse(stdout.output);
    expect(parsed.counts.added).toBe(1);
    expect(parsed.counts.changed).toBe(2);
  });

  it('--format github emits workflow commands', async () => {
    const { io, stdout } = makeIO(['a.env', 'b.env', '--format', 'github'], {
      'a.env': A,
      'b.env': B,
    });
    const code = await run(io);
    expect(code).toBe(0);
    expect(stdout.output).toContain('::warning title=env-diff::');
    expect(stdout.output).toContain('::notice title=env-diff summary::');
    expect(stdout.output).not.toContain('postgres://');
  });

  it('warns about malformed lines on stderr', async () => {
    const { io, stderr } = makeIO(['a.env', 'b.env'], {
      'a.env': 'FOO=bar\nnotvalid\n',
      'b.env': 'FOO=bar\n',
    });
    await run(io);
    expect(stderr.output).toContain('malformed line(s)');
  });

  it('rejects bad --format values', async () => {
    const { io, stderr } = makeIO(['a.env', 'b.env', '--format', 'xml'], {
      'a.env': A,
      'b.env': B,
    });
    const code = await run(io);
    expect(code).toBe(2);
    expect(stderr.output).toContain('--format must be');
  });
});
