import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  effectiveRules,
  emptyConfig,
  findConfigFile,
  globToRegExp,
  loadConfigFile,
  matchesGlob,
  parseRuleFlag,
  validateConfig,
} from '../src/config.js';
import { ConfigError } from '../src/errors.js';
import { tempDir } from './helpers.js';

describe('validateConfig', () => {
  it('accepts severities, [severity] and [severity, options]', () => {
    const c = validateConfig({
      $schema: './x.json',
      rules: { 'max-nodes': ['error', { max: 10 }], 'no-active-workflow': 'off', 'no-pinned-data': ['info'] },
      ignore: ['drafts/**'],
    });
    expect(c.ignore).toEqual(['drafts/**']);
  });

  it.each([
    [[], 'expected a JSON object'],
    [{ rules: { 'nope': 'error' } }, 'unknown rule "nope"'],
    [{ rules: { 'max-nodes': 'fatal' } }, 'Use one of error, warning, info, off'],
    [{ rules: { 'max-nodes': ['error', 5] } }, 'options for rule "max-nodes" must be an object'],
    [{ rules: { 'max-nodes': ['error', {}, {}] } }, 'must be "severity" or'],
    [{ rules: [] }, '"rules" must be an object'],
    [{ ignore: 'x' }, '"ignore" must be an array of strings'],
    [{ extends: 'x' }, 'unknown option "extends"'],
    [{ overrides: {} }, '"overrides" must be an array'],
    [{ overrides: [{ rules: {} }] }, 'needs a non-empty "files" array'],
    [{ overrides: ['x'] }, 'must be an object'],
  ])('rejects %j', (raw, message) => {
    expect(() => validateConfig(raw)).toThrow(ConfigError);
    expect(() => validateConfig(raw)).toThrow(message);
  });
});

describe('effectiveRules', () => {
  it('starts from defaults and merges options', () => {
    const c = validateConfig({ rules: { 'max-nodes': ['error', { max: 5 }], 'no-active-workflow': 'off' } });
    const eff = effectiveRules(c);
    expect(eff.get('max-nodes')).toEqual({ severity: 'error', options: { max: 5 } });
    expect(eff.get('no-active-workflow')!.severity).toBe('off');
    expect(eff.get('no-hardcoded-secrets')!.severity).toBe('error');
    expect(eff.get('no-hardcoded-secrets')!.options).toMatchObject({ minLength: 8 });
  });

  it('applies overrides that match the file path, keeping earlier options', () => {
    const c = validateConfig({
      rules: { 'max-nodes': ['warning', { max: 5 }] },
      overrides: [{ files: ['legacy/**'], rules: { 'max-nodes': 'off', 'no-console-log': 'error' } }],
    });
    expect(effectiveRules(c, 'legacy/a.json').get('max-nodes')!.severity).toBe('off');
    expect(effectiveRules(c, 'legacy/a.json').get('no-console-log')!.severity).toBe('error');
    expect(effectiveRules(c, 'src/a.json').get('max-nodes')).toEqual({ severity: 'warning', options: { max: 5 } });
  });
});

describe('globs', () => {
  it.each([
    ['**/*.json', 'a/b/c.json', true],
    ['*.json', 'a/b/c.json', true],
    ['drafts/', 'drafts/x/y.json', true],
    ['drafts/*.json', 'drafts/x/y.json', false],
    ['drafts/**/*.json', 'drafts/y.json', true],
    ['wf-?.json', 'wf-1.json', true],
    ['{a,b}/*.json', 'b/x.json', true],
    ['{a,b}/*.json', 'c/x.json', false],
    ['./legacy/**', 'legacy/x.json', true],
  ])('%s matches %s: %s', (pattern, path, expected) => {
    expect(matchesGlob(path, pattern)).toBe(expected);
  });

  it('escapes regex characters and unmatched braces', () => {
    expect(globToRegExp('a.b').test('aXb')).toBe(false);
    expect(globToRegExp('a{b').test('a{b')).toBe(true);
  });
});

describe('config files', () => {
  it('finds .n8nlintrc.json in a parent directory and loads it', () => {
    const root = tempDir({ '.n8nlintrc.json': '{"rules":{"max-nodes":"off"}}', 'a/b/x.json': '{}' });
    const found = findConfigFile(join(root, 'a', 'b'));
    expect(found).toBe(join(root, '.n8nlintrc.json'));
    const c = loadConfigFile(found!);
    expect(c.baseDir).toBe(root);
    expect(c.rules['max-nodes']).toBe('off');
  });

  it('reports unreadable and invalid config files', () => {
    const root = tempDir({ 'bad.json': '{ nope' });
    expect(() => loadConfigFile(join(root, 'missing.json'))).toThrow('Cannot read config file');
    expect(() => loadConfigFile(join(root, 'bad.json'))).toThrow('is not valid JSON');
  });

  it('emptyConfig has no rules', () => {
    expect(emptyConfig('/x')).toEqual({ rules: {}, ignore: [], overrides: [], baseDir: '/x' });
  });
});

describe('parseRuleFlag', () => {
  it('parses id=severity and id:severity', () => {
    expect(parseRuleFlag('max-nodes=off')).toEqual(['max-nodes', 'off']);
    expect(parseRuleFlag('no-console-log:warn')).toEqual(['no-console-log', 'warning']);
  });

  it('rejects bad values and unknown rules', () => {
    expect(() => parseRuleFlag('max-nodes')).toThrow('Invalid --rule');
    expect(() => parseRuleFlag('ghost=error')).toThrow('Unknown rule "ghost"');
  });
});
