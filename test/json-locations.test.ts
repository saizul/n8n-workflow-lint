import { describe, expect, it } from 'vitest';
import { syntaxErrorPosition, escapePointerToken, locateJson, parseErrorPosition, pointerOf, positionFor } from '../src/json-locations.js';

describe('locateJson', () => {
  const text = '{\n  "a": 1,\n  "b": [\n    true,\n    { "c/d": "x\\"y" }\n  ]\n}\n';
  const map = locateJson(text);

  it('records the root and top-level members', () => {
    expect(map.get('')).toEqual({ line: 1, column: 1 });
    expect(map.get('/a')).toEqual({ line: 2, column: 8 });
    expect(map.get('/b')).toEqual({ line: 3, column: 8 });
  });

  it('records array items and escapes "/" in keys', () => {
    expect(map.get('/b/0')).toEqual({ line: 4, column: 5 });
    expect(map.get('/b/1/c~1d')).toEqual({ line: 5, column: 14 });
  });

  it('returns an empty map for text it cannot scan', () => {
    expect(locateJson('{"a": }').size).toBe(0);
    expect(locateJson('{"a": 1} trailing').size).toBe(0);
  });

  it('handles empty containers, numbers and a BOM', () => {
    const m = locateJson('﻿{"x": [], "y": {}, "z": -1.5e3, "n": null}');
    expect(m.get('/x')).toBeDefined();
    expect(m.get('/y')).toBeDefined();
    expect(m.get('/z')).toBeDefined();
    expect(m.get('/n')).toBeDefined();
  });
});

describe('syntaxErrorPosition', () => {
  it('finds unterminated strings, trailing text and bad literals', () => {
    expect(syntaxErrorPosition('{"a": "x\n"}')).toBeDefined();
    expect(syntaxErrorPosition('{"a": 1}\n  extra')).toEqual({ line: 2, column: 3 });
    expect(syntaxErrorPosition('{"a": tru}')).toEqual({ line: 1, column: 7 });
    expect(syntaxErrorPosition('[1, 2]')).toBeUndefined();
  });
});

describe('pointers', () => {
  it('escapes ~ and /', () => {
    expect(escapePointerToken('a~b/c')).toBe('a~0b~1c');
    expect(pointerOf('nodes', 0, 'a/b')).toBe('/nodes/0/a~1b');
  });

  it('positionFor falls back to the nearest parent', () => {
    const map = locateJson('{"nodes": [{"name": "A"}]}');
    expect(positionFor(map, '/nodes/0/parameters/x')).toEqual(map.get('/nodes/0'));
    expect(positionFor(new Map(), '/x')).toBeUndefined();
  });
});

describe('parseErrorPosition', () => {
  it('reads line and column or offset from JSON.parse errors', () => {
    const text = '{\n  "a": 1,\n}';
    let error: unknown;
    try {
      JSON.parse(text);
    } catch (e) {
      error = e;
    }
    const pos = parseErrorPosition(text, error);
    expect(pos?.line).toBe(3);
    expect(parseErrorPosition('abc', new Error('at position 2'))).toEqual({ line: 1, column: 3 });
    expect(parseErrorPosition('abc', new Error('bad (line 4 column 9)'))).toEqual({ line: 4, column: 9 });
    expect(parseErrorPosition('{"a": 1}', 'no position')).toBeUndefined();
    expect(parseErrorPosition('{\n  "a": [,]\n}', new Error('Unexpected token'))).toEqual({ line: 2, column: 9 });
  });
});
