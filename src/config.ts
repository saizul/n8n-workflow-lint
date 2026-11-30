import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { ConfigError } from './errors.js';
import { ruleMap } from './rules/index.js';
import type { RuleOptions, RuleSetting, Severity, SeverityOrOff } from './types.js';
import { isRecord } from './workflow.js';

export const CONFIG_FILE_NAME = '.n8nlintrc.json';

const SEVERITIES: readonly SeverityOrOff[] = ['error', 'warning', 'info', 'off'];

export interface ConfigOverride {
  files: string[];
  rules: Record<string, RuleSetting>;
}

export interface ResolvedConfig {
  rules: Record<string, RuleSetting>;
  ignore: string[];
  overrides: ConfigOverride[];
  /** Directory that relative patterns in `ignore` and `overrides` are resolved against. */
  baseDir: string;
  /** Path of the config file, when one was loaded. */
  path?: string;
}

export interface EffectiveRule {
  severity: SeverityOrOff;
  options: RuleOptions;
}

function checkRules(rules: unknown, where: string): Record<string, RuleSetting> {
  if (rules === undefined) return {};
  if (!isRecord(rules)) throw new ConfigError(`${where}: "rules" must be an object.`);
  for (const [id, setting] of Object.entries(rules)) {
    if (!ruleMap.has(id)) {
      throw new ConfigError(`${where}: unknown rule "${id}". Run with --list-rules to see the available rules.`);
    }
    const severity = Array.isArray(setting) ? setting[0] : setting;
    if (!SEVERITIES.includes(severity as SeverityOrOff)) {
      throw new ConfigError(
        `${where}: rule "${id}" has severity ${JSON.stringify(severity)}. Use one of ${SEVERITIES.join(', ')}.`,
      );
    }
    if (Array.isArray(setting) && setting.length > 1 && !isRecord(setting[1])) {
      throw new ConfigError(`${where}: options for rule "${id}" must be an object.`);
    }
    if (Array.isArray(setting) && setting.length > 2) {
      throw new ConfigError(`${where}: rule "${id}" must be "severity" or ["severity", { options }].`);
    }
  }
  return rules as Record<string, RuleSetting>;
}

function checkStringList(value: unknown, field: string, where: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
    throw new ConfigError(`${where}: "${field}" must be an array of strings.`);
  }
  return value as string[];
}

/** Validate a parsed config object. */
export function validateConfig(raw: unknown, where = 'config', baseDir = process.cwd()): ResolvedConfig {
  if (!isRecord(raw)) throw new ConfigError(`${where}: expected a JSON object.`);
  const known = new Set(['$schema', 'rules', 'ignore', 'overrides']);
  for (const key of Object.keys(raw)) {
    if (!known.has(key)) throw new ConfigError(`${where}: unknown option "${key}".`);
  }
  const overridesRaw = raw.overrides;
  if (overridesRaw !== undefined && !Array.isArray(overridesRaw)) {
    throw new ConfigError(`${where}: "overrides" must be an array.`);
  }
  const overrides = (overridesRaw ?? []).map((o: unknown, i: number) => {
    const at = `${where}: overrides[${i}]`;
    if (!isRecord(o)) throw new ConfigError(`${at} must be an object.`);
    const files = checkStringList(o.files, 'files', at);
    if (files.length === 0) throw new ConfigError(`${at} needs a non-empty "files" array.`);
    return { files, rules: checkRules(o.rules, at) };
  });
  return {
    rules: checkRules(raw.rules, where),
    ignore: checkStringList(raw.ignore, 'ignore', where),
    overrides,
    baseDir,
  };
}

/** Read and validate a config file. */
export function loadConfigFile(path: string): ResolvedConfig {
  const absolute = resolve(path);
  let text: string;
  try {
    text = readFileSync(absolute, 'utf8');
  } catch {
    throw new ConfigError(`Cannot read config file ${path}.`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new ConfigError(`${path} is not valid JSON: ${(error as Error).message}`);
  }
  return { ...validateConfig(raw, path, dirname(absolute)), path: absolute };
}

/** Look for `.n8nlintrc.json` in `startDir` and its parents. */
export function findConfigFile(startDir: string): string | undefined {
  let dir = resolve(startDir);
  for (;;) {
    const candidate = join(dir, CONFIG_FILE_NAME);
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

export function emptyConfig(baseDir = process.cwd()): ResolvedConfig {
  return { rules: {}, ignore: [], overrides: [], baseDir };
}

/** Convert a glob (`*`, `**`, `?`, `{a,b}`) to a regular expression over `/`-separated paths. */
export function globToRegExp(glob: string): RegExp {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === '*') {
      if (glob[i + 1] === '*') {
        const slash = glob[i + 2] === '/';
        re += slash ? '(?:.*/)?' : '.*';
        i += slash ? 2 : 1;
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else if (c === '{') {
      const end = glob.indexOf('}', i);
      if (end === -1) {
        re += '\\{';
      } else {
        re += '(?:' + glob.slice(i + 1, end).split(',').map(escapeRe).join('|') + ')';
        i = end;
      }
    } else {
      re += escapeRe(c);
    }
  }
  return new RegExp(`^${re}$`);
}

function escapeRe(s: string): string {
  return s.replace(/[.+^${}()|[\]\\]/g, '\\$&');
}

/**
 * Does a relative path match a pattern? Patterns without a `/` match the file name anywhere, like
 * `.gitignore`; a trailing `/` matches everything below a directory.
 */
export function matchesGlob(relPath: string, pattern: string): boolean {
  const path = relPath.replace(/\\/g, '/').replace(/^\.\//, '');
  let p = pattern.replace(/\\/g, '/').replace(/^\.\//, '');
  if (p.endsWith('/')) p += '**';
  if (!p.includes('/')) p = '**/' + p;
  return globToRegExp(p).test(path);
}

function normalizeSetting(setting: RuleSetting): { severity: SeverityOrOff; options?: RuleOptions } {
  if (Array.isArray(setting)) {
    return setting.length > 1 ? { severity: setting[0], options: setting[1] as RuleOptions } : { severity: setting[0] };
  }
  return { severity: setting };
}

/** Severity and options of every rule for one file, after defaults, `rules` and matching `overrides`. */
export function effectiveRules(config: ResolvedConfig, relPath?: string): Map<string, EffectiveRule> {
  const result = new Map<string, EffectiveRule>();
  for (const rule of ruleMap.values()) {
    result.set(rule.id, { severity: rule.defaultSeverity, options: { ...rule.defaultOptions } });
  }
  const layers = [config.rules];
  if (relPath !== undefined) {
    for (const o of config.overrides) {
      if (o.files.some((f) => matchesGlob(relPath, f))) layers.push(o.rules);
    }
  }
  for (const layer of layers) {
    for (const [id, setting] of Object.entries(layer)) {
      const current = result.get(id)!;
      const { severity, options } = normalizeSetting(setting);
      result.set(id, { severity, options: options ? { ...current.options, ...options } : current.options });
    }
  }
  return result;
}

/** Parse a `--rule id=severity` CLI value. */
export function parseRuleFlag(value: string): [string, Severity | 'off'] {
  const m = /^([a-z0-9-]+)\s*[=:]\s*(error|warning|warn|info|off)$/.exec(value.trim());
  if (!m) throw new ConfigError(`Invalid --rule "${value}". Use --rule <rule-id>=<error|warning|info|off>.`);
  if (!ruleMap.has(m[1]!)) throw new ConfigError(`Unknown rule "${m[1]}" in --rule.`);
  const sev = m[2] === 'warn' ? 'warning' : (m[2] as Severity | 'off');
  return [m[1]!, sev];
}
