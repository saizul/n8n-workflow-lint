import { chmodSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateConfig } from '../src/config.js';
import { collectFiles, lintFiles } from '../src/files.js';
import { chain, node, tempDir } from './helpers.js';

const wf = (extra = {}) => JSON.stringify(chain([node({ name: 'A' })], extra));

describe('collectFiles', () => {
  it('walks directories for .json files in sorted order and skips default dirs', () => {
    const root = tempDir({
      'b.json': wf(),
      'a/one.json': wf(),
      'a/readme.md': '#',
      'node_modules/x/wf.json': wf(),
      '.git/x.json': '{}',
      'package.json': '{}',
      '.n8nlintrc.json': '{}',
    });
    const files = collectFiles(['.'], { cwd: root }).map((f) => f.path.slice(root.length + 1));
    expect(files).toEqual([join('a', 'one.json'), 'b.json']);
  });

  it('marks explicit files, de-duplicates and applies ignore globs', () => {
    const root = tempDir({ 'keep.json': wf(), 'drafts/skip.json': wf(), 'x.txt': wf() });
    const files = collectFiles(['x.txt', '.', 'keep.json'], { cwd: root, ignore: ['drafts/'] });
    expect(files.map((f) => [f.path.slice(root.length + 1), f.explicit])).toEqual([
      ['x.txt', true],
      ['keep.json', false],
    ]);
  });

  it('throws a UsageError for missing paths', () => {
    expect(() => collectFiles(['nope.json'], { cwd: tempDir({}) })).toThrow('No such file or directory: nope.json');
  });
});

describe('lintFiles', () => {
  it('lints files with relative display paths and skips non-workflow JSON in directories', () => {
    const root = tempDir({ 'flows/active.json': wf({ active: true }), 'flows/data.json': '{"rows": []}' });
    const s = lintFiles(['flows'], { cwd: root });
    expect(s.files.map((f) => [f.file, f.skipped])).toEqual([
      ['flows/active.json', undefined],
      ['flows/data.json', 'not an n8n workflow export'],
    ]);
    expect(s.warningCount).toBe(1);
    expect(s.files[0]!.findings[0]!.file).toBe('flows/active.json');
  });

  it('reports non-workflow JSON when the file is named explicitly', () => {
    const root = tempDir({ 'data.json': '{"rows": []}' });
    expect(lintFiles(['data.json'], { cwd: root }).errorCount).toBe(1);
  });

  it('matches overrides against paths relative to the config directory', () => {
    const root = tempDir({ 'legacy/a.json': wf({ active: true }), 'new/b.json': wf({ active: true }) });
    const config = { ...validateConfig({ overrides: [{ files: ['legacy/**'], rules: { 'no-active-workflow': 'off' } }] }), baseDir: root };
    const s = lintFiles(['.'], { cwd: root, config });
    expect(s.files.map((f) => f.findings.length)).toEqual([0, 1]);
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('throws a UsageError for unreadable files', () => {
    const root = tempDir({ 'locked.json': wf() });
    chmodSync(join(root, 'locked.json'), 0o000);
    expect(() => lintFiles(['locked.json'], { cwd: root })).toThrow('Cannot read locked.json');
    chmodSync(join(root, 'locked.json'), 0o644);
  });
});
