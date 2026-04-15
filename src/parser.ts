// .env file parser. Pure: takes text, returns a Map<string, string>.
//
// Handles:
//   KEY=value
//   KEY="value with spaces"
//   KEY='value with spaces'
//   export KEY=value         (common shell-style prefix)
//   # comment line
//   KEY=value  # trailing comment (only when value is unquoted)
//   blank lines
//   escaped quotes in double-quoted strings: KEY="a \"b\" c"
//   escape sequences in double-quoted strings: \n \r \t \\
//
// Does NOT handle (deliberately):
//   variable interpolation: KEY=$OTHER
//   multi-line values (\ continuation, heredocs)
//   JSON-style nesting
//
// These are edge cases that differ across implementations (dotenv, docker-compose,
// systemd EnvironmentFile), so we pick the safe "key and literal value" subset.

export interface ParseResult {
  entries: Map<string, string>;
  /** 1-indexed line numbers that failed to parse as KEY=value. */
  malformedLines: number[];
}

export function parseEnv(text: string): ParseResult {
  const entries = new Map<string, string>();
  const malformedLines: number[] = [];

  // Normalize line endings. Don't split on \r alone.
  const lines = text.replace(/\r\n?/g, '\n').split('\n');

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = stripLeading(rawLine);

    // Blank or comment-only line.
    if (line === '' || line.startsWith('#')) continue;

    // Strip optional `export ` prefix (allow one run of spaces/tabs).
    const afterExport = stripExportPrefix(line);

    // Find the first `=`; everything before is the key, after is the value.
    const eq = afterExport.indexOf('=');
    if (eq <= 0) {
      malformedLines.push(i + 1);
      continue;
    }

    const key = afterExport.slice(0, eq).trim();
    if (!isValidKey(key)) {
      malformedLines.push(i + 1);
      continue;
    }

    const rawValue = afterExport.slice(eq + 1);
    const value = parseValue(rawValue);

    entries.set(key, value);
  }

  return { entries, malformedLines };
}

function stripLeading(s: string): string {
  let i = 0;
  while (i < s.length && (s[i] === ' ' || s[i] === '\t')) i++;
  return s.slice(i);
}

function stripExportPrefix(s: string): string {
  if (s.startsWith('export ') || s.startsWith('export\t')) {
    return stripLeading(s.slice('export'.length));
  }
  return s;
}

// POSIX-ish: letters, digits, underscores; must not start with a digit.
// Dots are tolerated by some shells; we allow them because docker-compose does.
const KEY_RE = /^[A-Za-z_][A-Za-z0-9_.]*$/;

function isValidKey(s: string): boolean {
  return KEY_RE.test(s);
}

function parseValue(raw: string): string {
  // Fast path: leading whitespace trim.
  let s = raw;
  // Leading spaces before the value are ignored: KEY= value -> "value"
  let start = 0;
  while (start < s.length && (s[start] === ' ' || s[start] === '\t')) start++;
  s = s.slice(start);

  if (s === '') return '';

  const first = s[0];

  // Double-quoted: honor escape sequences, strip quotes.
  if (first === '"') {
    return parseDoubleQuoted(s);
  }

  // Single-quoted: raw, no escapes (except you can't put a single quote inside).
  if (first === "'") {
    return parseSingleQuoted(s);
  }

  // Unquoted: strip a trailing comment (# preceded by whitespace) and trim.
  return parseUnquoted(s);
}

function parseDoubleQuoted(s: string): string {
  // s starts with `"`. Walk forward collecting until matching unescaped `"`.
  let out = '';
  let i = 1;
  while (i < s.length) {
    const ch = s[i];
    if (ch === '\\' && i + 1 < s.length) {
      const next = s[i + 1];
      switch (next) {
        case 'n':
          out += '\n';
          break;
        case 'r':
          out += '\r';
          break;
        case 't':
          out += '\t';
          break;
        case '\\':
          out += '\\';
          break;
        case '"':
          out += '"';
          break;
        default:
          // Unknown escape: keep literal backslash + char (matches bash $'...' NO,
          // but matches what dotenv does).
          out += '\\' + next;
      }
      i += 2;
      continue;
    }
    if (ch === '"') {
      // Closing quote. Anything after (e.g. trailing comment) is discarded.
      return out;
    }
    out += ch;
    i++;
  }
  // Unterminated double-quoted string: treat what we have as the value.
  return out;
}

function parseSingleQuoted(s: string): string {
  // s starts with `'`. Walk forward until next `'`. No escapes inside.
  const end = s.indexOf("'", 1);
  if (end === -1) {
    // Unterminated: return the tail after the opening quote.
    return s.slice(1);
  }
  return s.slice(1, end);
}

function parseUnquoted(s: string): string {
  // Strip trailing inline comment: ` #...` or `\t#...`. The `#` must be
  // preceded by whitespace OR be at position 0 (but then the whole line would
  // be a comment, handled earlier).
  let commentStart = -1;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '#' && (i === 0 || s[i - 1] === ' ' || s[i - 1] === '\t')) {
      commentStart = i;
      break;
    }
  }
  const withoutComment = commentStart === -1 ? s : s.slice(0, commentStart);
  // Trim trailing whitespace.
  return withoutComment.replace(/[ \t]+$/, '');
}
