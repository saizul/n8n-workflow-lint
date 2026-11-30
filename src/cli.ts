import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { emptyConfig, findConfigFile, loadConfigFile, parseRuleFlag, type ResolvedConfig } from './config.js';
import { UsageError } from './errors.js';
import { lintFiles } from './files.js';
import { FORMATS, format, type Format } from './formatters/index.js';
import { lintText, summarize } from './lint.js';
import { rules } from './rules/index.js';
import type { LintSummary } from './types.js';
import { VERSION } from './version.js';

export const EXIT = { ok: 0, lintErrors: 1, usage: 2 } as const;

export interface CliIo {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  cwd: string;
  env: Record<string, string | undefined>;
  /** Read all of stdin. Only called for the `-` path. */
  readStdin: () => Promise<string>;
  isTTY: boolean;
}

export const HELP = `Usage: n8n-workflow-lint [options] <file|dir|->...

Lint exported n8n workflow JSON files. Directories are searched for *.json files.
Use - to read one workflow file from stdin.

Options:
  -f, --format <name>      Output format: pretty (default), json, sarif, github
  -o, --output <file>      Write the report to a file instead of stdout
  -c, --config <file>      Use this config file instead of searching for .n8nlintrc.json
      --no-config          Ignore any .n8nlintrc.json
  -r, --rule <id=level>    Override a rule severity (error, warning, info, off). Repeatable
      --max-warnings <n>   Exit with code 1 when there are more than n warnings
  -q, --quiet              Report errors only
      --color / --no-color Force or disable colors in pretty output
      --list-rules         Print the available rules and exit
  -h, --help               Show this help
  -v, --version            Show the version

Exit codes: 0 no errors, 1 lint errors (or too many warnings), 2 usage, config or file errors.
`;

function listRules(): string {
  const width = Math.max(...rules.map((r) => r.id.length));
  return (
    rules
      .map((r) => `${r.id.padEnd(width)}  ${r.defaultSeverity.padEnd(7)}  ${r.description}`)
      .join('\n') + '\n'
  );
}

function useColor(flags: { color?: boolean; 'no-color'?: boolean }, io: CliIo): boolean {
  if (flags['no-color']) return false;
  if (flags.color) return true;
  if (io.env.NO_COLOR !== undefined && io.env.NO_COLOR !== '') return false;
  if (io.env.FORCE_COLOR !== undefined && io.env.FORCE_COLOR !== '0') return true;
  return io.isTTY;
}

/** Run the CLI. Returns the exit code instead of exiting, so it can be tested in-process. */
export async function run(argv: string[], io: CliIo): Promise<number> {
  try {
    return await runInner(argv, io);
  } catch (error) {
    if (error instanceof UsageError) {
      io.stderr(`n8n-workflow-lint: ${error.message}\n`);
      return EXIT.usage;
    }
    io.stderr(`n8n-workflow-lint: unexpected error: ${error instanceof Error ? error.message : String(error)}\n`);
    return EXIT.usage;
  }
}

async function runInner(argv: string[], io: CliIo): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: {
        format: { type: 'string', short: 'f' },
        output: { type: 'string', short: 'o' },
        config: { type: 'string', short: 'c' },
        'no-config': { type: 'boolean' },
        rule: { type: 'string', short: 'r', multiple: true },
        'max-warnings': { type: 'string' },
        quiet: { type: 'boolean', short: 'q' },
        color: { type: 'boolean' },
        'no-color': { type: 'boolean' },
        'list-rules': { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (error) {
    throw new UsageError(`${(error as Error).message}\nRun with --help for usage.`);
  }
  const { values: flags, positionals } = parsed;

  if (flags.help) {
    io.stdout(HELP);
    return EXIT.ok;
  }
  if (flags.version) {
    io.stdout(`${VERSION}\n`);
    return EXIT.ok;
  }
  if (flags['list-rules']) {
    io.stdout(listRules());
    return EXIT.ok;
  }

  const fmt = (flags.format ?? 'pretty') as Format;
  if (!FORMATS.includes(fmt)) throw new UsageError(`Unknown format "${flags.format}". Use one of ${FORMATS.join(', ')}.`);

  let maxWarnings: number | undefined;
  if (flags['max-warnings'] !== undefined) {
    maxWarnings = Number(flags['max-warnings']);
    if (!Number.isInteger(maxWarnings) || maxWarnings < 0) {
      throw new UsageError(`--max-warnings must be a non-negative integer, got "${flags['max-warnings']}".`);
    }
  }

  if (positionals.length === 0) throw new UsageError('No files given.\nRun with --help for usage.');

  let config: ResolvedConfig;
  if (flags.config && flags['no-config']) throw new UsageError('Use either --config or --no-config, not both.');
  if (flags.config) {
    config = loadConfigFile(resolve(io.cwd, flags.config));
  } else if (flags['no-config']) {
    config = emptyConfig(io.cwd);
  } else {
    const found = findConfigFile(io.cwd);
    config = found ? loadConfigFile(found) : emptyConfig(io.cwd);
  }
  if (flags.rule) {
    const extra = Object.fromEntries(flags.rule.map(parseRuleFlag));
    config = { ...config, rules: { ...config.rules, ...extra } };
  }

  const stdinCount = positionals.filter((p) => p === '-').length;
  if (stdinCount > 1) throw new UsageError('"-" (stdin) can only be given once.');
  const paths = positionals.filter((p) => p !== '-');

  let summary: LintSummary = paths.length > 0 ? lintFiles(paths, { cwd: io.cwd, config }) : summarize([]);
  if (stdinCount === 1) {
    const text = await io.readStdin();
    const stdinResult = lintText(text, { file: '<stdin>', relPath: '<stdin>', config });
    summary = summarize([...summary.files, stdinResult]);
  }

  if (summary.files.length === 0 || summary.files.every((f) => f.skipped)) {
    throw new UsageError(`No n8n workflow files found in ${positionals.join(', ')}.`);
  }

  const warningCount = summary.warningCount;
  if (flags.quiet) {
    summary = summarize(summary.files.map((f) => ({ ...f, findings: f.findings.filter((x) => x.severity === 'error') })));
  }

  const report = format(summary, fmt, { color: fmt === 'pretty' && !flags.output && useColor(flags, io) });
  if (flags.output) {
    try {
      writeFileSync(resolve(io.cwd, flags.output), report);
    } catch {
      throw new UsageError(`Cannot write ${flags.output}.`);
    }
  } else {
    io.stdout(report);
  }

  if (summary.errorCount > 0) return EXIT.lintErrors;
  if (maxWarnings !== undefined && warningCount > maxWarnings) {
    io.stderr(`n8n-workflow-lint: ${warningCount} warnings exceed --max-warnings ${maxWarnings}.\n`);
    return EXIT.lintErrors;
  }
  return EXIT.ok;
}
