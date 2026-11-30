import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { emptyConfig, matchesGlob, type ResolvedConfig } from './config.js';
import { UsageError } from './errors.js';
import { lintText, summarize } from './lint.js';
import type { FileResult, LintSummary } from './types.js';

/** Directories never walked. */
export const DEFAULT_IGNORED_DIRS = ['node_modules', '.git', 'dist', 'coverage', '.n8n'];

export interface CollectedFile {
  /** Absolute path. */
  path: string;
  /** True when the file was named explicitly rather than found by walking a directory. */
  explicit: boolean;
}

const toPosix = (p: string): string => p.split(sep).join('/');

/** Expand files and directories into the list of JSON files to lint. */
export function collectFiles(inputs: string[], options: { cwd?: string; ignore?: string[]; ignoreBase?: string } = {}): CollectedFile[] {
  const cwd = options.cwd ?? process.cwd();
  const ignoreBase = options.ignoreBase ?? cwd;
  const ignore = options.ignore ?? [];
  const isIgnored = (abs: string): boolean => {
    const rel = toPosix(relative(ignoreBase, abs));
    return ignore.some((pattern) => matchesGlob(rel, pattern));
  };
  const seen = new Set<string>();
  const out: CollectedFile[] = [];
  const add = (path: string, explicit: boolean): void => {
    if (seen.has(path)) return;
    seen.add(path);
    out.push({ path, explicit });
  };
  const walk = (dir: string): void => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const abs = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (DEFAULT_IGNORED_DIRS.includes(entry.name) || isIgnored(abs)) continue;
        walk(abs);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.json') && !isIgnored(abs)) {
        if (entry.name === 'package.json' || entry.name === 'package-lock.json' || entry.name.startsWith('.n8nlintrc')) continue;
        add(abs, false);
      }
    }
  };
  for (const input of inputs) {
    const abs = resolve(cwd, input);
    let stats;
    try {
      stats = statSync(abs);
    } catch {
      throw new UsageError(`No such file or directory: ${input}`);
    }
    if (stats.isDirectory()) walk(abs);
    else add(abs, true);
  }
  return out;
}

export interface LintFilesOptions {
  cwd?: string;
  config?: ResolvedConfig;
}

/** Lint files and directories from disk. Paths in results are relative to `cwd`. */
export function lintFiles(inputs: string[], options: LintFilesOptions = {}): LintSummary {
  const cwd = options.cwd ?? process.cwd();
  const config = options.config ?? emptyConfig(cwd);
  const files = collectFiles(inputs, { cwd, ignore: config.ignore, ignoreBase: config.baseDir });
  const results: FileResult[] = files.map(({ path, explicit }) => {
    const display = toPosix(relative(cwd, path)) || path;
    let text: string;
    try {
      text = readFileSync(path, 'utf8');
    } catch {
      throw new UsageError(`Cannot read ${display}.`);
    }
    return lintText(text, {
      file: display,
      relPath: toPosix(relative(config.baseDir, path)),
      config,
      skipNonWorkflow: !explicit,
    });
  });
  return summarize(results);
}
