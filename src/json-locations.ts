import type { Position } from './types.js';

/** Escape one reference token for a JSON pointer (RFC 6901). */
export function escapePointerToken(token: string | number): string {
  return String(token).replace(/~/g, '~0').replace(/\//g, '~1');
}

export function pointerOf(...tokens: Array<string | number>): string {
  return tokens.map((t) => '/' + escapePointerToken(t)).join('');
}

/**
 * Maps every value in a JSON document to the line and column where it starts, keyed by JSON pointer.
 *
 * The values themselves come from `JSON.parse`; this scanner only records positions. It returns an empty
 * map for text it cannot scan, so callers simply lose positions instead of failing.
 */
export function locateJson(text: string): Map<string, Position> {
  const result = scan(text);
  return result.error ? new Map() : result.map;
}

/** Position of the first syntax error the scanner finds, or undefined when the text scans cleanly. */
export function syntaxErrorPosition(text: string): Position | undefined {
  return scan(text).error;
}

function scan(text: string): { map: Map<string, Position>; error?: Position } {
  const map = new Map<string, Position>();
  let i = 0;
  let line = 1;
  let lineStart = 0;

  const pos = (): Position => ({ line, column: i - lineStart + 1 });

  const skipWs = (): void => {
    while (i < text.length) {
      const c = text.charCodeAt(i);
      if (c === 10) {
        i++;
        line++;
        lineStart = i;
      } else if (c === 32 || c === 9 || c === 13 || c === 0xfeff) {
        i++;
      } else {
        break;
      }
    }
  };

  const fail = (): never => {
    throw new Error('scan');
  };

  const readString = (): string => {
    if (text[i] !== '"') fail();
    const start = i;
    i++;
    while (i < text.length) {
      const ch = text[i];
      if (ch === '\\') {
        i += 2;
      } else if (ch === '"') {
        i++;
        return JSON.parse(text.slice(start, i)) as string;
      } else if (ch === '\n') {
        fail();
      } else {
        i++;
      }
    }
    return fail();
  };

  const readValue = (pointer: string): void => {
    skipWs();
    map.set(pointer, pos());
    const ch = text[i];
    if (ch === '{') {
      i++;
      skipWs();
      if (text[i] === '}') {
        i++;
        return;
      }
      for (;;) {
        skipWs();
        const key = readString();
        skipWs();
        if (text[i] !== ':') fail();
        i++;
        readValue(pointer + '/' + escapePointerToken(key));
        skipWs();
        if (text[i] === ',') {
          i++;
          continue;
        }
        if (text[i] === '}') {
          i++;
          return;
        }
        fail();
      }
    }
    if (ch === '[') {
      i++;
      skipWs();
      if (text[i] === ']') {
        i++;
        return;
      }
      for (let index = 0; ; index++) {
        readValue(pointer + '/' + index);
        skipWs();
        if (text[i] === ',') {
          i++;
          continue;
        }
        if (text[i] === ']') {
          i++;
          return;
        }
        fail();
      }
    }
    if (ch === '"') {
      readString();
      return;
    }
    const m = /^(?:true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(text.slice(i, i + 64));
    if (!m) fail();
    i += m![0].length;
  };

  try {
    readValue('');
    skipWs();
    if (i < text.length) fail();
    return { map };
  } catch {
    return { map, error: pos() };
  }
}

/** Find the closest known position for a pointer, walking up to its parents. */
export function positionFor(map: Map<string, Position>, pointer: string | undefined): Position | undefined {
  let p = pointer ?? '';
  for (;;) {
    const found = map.get(p);
    if (found) return found;
    if (p === '') return undefined;
    p = p.slice(0, p.lastIndexOf('/'));
  }
}

/** Line and column of a `JSON.parse` error, derived from the position in its message when present. */
export function parseErrorPosition(text: string, error: unknown): Position | undefined {
  const message = error instanceof Error ? error.message : String(error);
  const lc = /line (\d+) column (\d+)/.exec(message);
  if (lc) return { line: Number(lc[1]), column: Number(lc[2]) };
  const at = /position (\d+)/.exec(message);
  if (!at) return syntaxErrorPosition(text);
  const offset = Math.min(Number(at[1]), text.length);
  const before = text.slice(0, offset);
  const line = before.split('\n').length;
  const column = offset - before.lastIndexOf('\n');
  return { line, column };
}
