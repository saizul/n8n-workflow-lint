import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { run, type CliIo } from '../src/cli.js';
import { VERSION } from '../src/version.js';
import { chain, fake, node, tempDir } from './helpers.js';

function io(cwd: string, overrides: Partial<CliIo> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const value: CliIo = {
    stdout: (t) => out.push(t),
    stderr: (t) => err.push(t),
    cwd,
    env: {},
    readStdin: async () => '',
    isTTY: false,
    ...overrides,
  };
  return { io: value, out: () => out.join(''), err: () => err.join('') };
}

const clean = JSON.stringify(chain([node({ name: 'Start here', type: 'n8n-nodes-base.manualTrigger' }), node({ name: 'Do work' })]));
const warn = JSON.stringify(chain([node({ name: 'Start here' }), node({ name: 'Old', disabled: true })]));
const bad = JSON.stringify(
  chain([node({ name: 'Call', type: 'n8n-nodes-base.httpRequest', parameters: { apiKey: fake.opaque, options: { timeout: 1000 } } })]),
);

describe('cli basics', () => {
  it('prints help, version and the rule list', async () => {
    const a = io('/');
    expect(await run(['--help'], a.io)).toBe(0);
    expect(a.out()).toContain('Usage: n8n-workflow-lint');
    const b = io('/');
    expect(await run(['-v'], b.io)).toBe(0);
    expect(b.out()).toBe(`${VERSION}\n`);
    const c = io('/');
    expect(await run(['--list-rules'], c.io)).toBe(0);
    expect(c.out()).toContain('no-hardcoded-secrets');
    expect(c.out().trim().split('\n')).toHaveLength(14);
  });

  it.each([
    [[], 'No files given'],
    [['--format', 'xml', 'a.json'], 'Unknown format "xml"'],
    [['--max-warnings', '1.5', 'a.json'], '--max-warnings must be a non-negative integer'],
    [['--bogus'], 'Unknown option'],
    [['--config', 'x.json', '--no-config', 'a.json'], 'either --config or --no-config'],
    [['-', '-'], 'can only be given once'],
    [['missing.json'], 'No such file or directory'],
    [['--rule', 'nope=error', 'a.json'], 'Unknown rule "nope"'],
  ])('exits 2 for %j', async (argv, message) => {
    const t = io(tempDir({ 'a.json': clean }));
    expect(await run(argv, t.io)).toBe(2);
    expect(t.err()).toContain(message);
  });

  it('exits 2 when a directory has no workflows', async () => {
    const t = io(tempDir({ 'data/x.json': '{"rows":[]}' }));
    expect(await run(['data'], t.io)).toBe(2);
    expect(t.err()).toContain('No n8n workflow files found');
  });
});

describe('cli exit codes', () => {
  it('exits 0 for clean files and warnings-only files', async () => {
    const t = io(tempDir({ 'clean.json': clean, 'warn.json': warn }));
    expect(await run(['clean.json', 'warn.json'], t.io)).toBe(0);
    expect(t.out()).toContain('warn.json');
  });

  it('exits 1 for errors and never prints the secret', async () => {
    const t = io(tempDir({ 'bad.json': bad }));
    expect(await run(['bad.json'], t.io)).toBe(1);
    expect(t.out()).toContain('no-hardcoded-secrets');
    expect(t.out()).not.toContain(fake.opaque);
  });

  it('exits 1 when warnings exceed --max-warnings, even with --quiet', async () => {
    const dir = tempDir({ 'warn.json': warn });
    const t = io(dir);
    expect(await run(['--max-warnings', '0', 'warn.json'], t.io)).toBe(1);
    expect(t.err()).toContain('exceed --max-warnings 0');
    const q = io(dir);
    expect(await run(['--quiet', '--max-warnings', '5', 'warn.json'], q.io)).toBe(0);
    expect(q.out()).not.toContain('disabled');
  });

  it('exits 1 for invalid JSON files', async () => {
    const t = io(tempDir({ 'broken.json': '{"nodes": [' }));
    expect(await run(['broken.json'], t.io)).toBe(1);
    expect(t.out()).toContain('parse-error');
  });
});

describe('cli config', () => {
  it('picks up .n8nlintrc.json from the working directory', async () => {
    const t = io(tempDir({ '.n8nlintrc.json': '{"rules":{"no-hardcoded-secrets":"warning"}}', 'bad.json': bad }));
    expect(await run(['bad.json'], t.io)).toBe(0);
  });

  it('--no-config ignores it and --rule overrides it', async () => {
    const dir = tempDir({ '.n8nlintrc.json': '{"rules":{"no-hardcoded-secrets":"off"}}', 'bad.json': bad });
    expect(await run(['--no-config', 'bad.json'], io(dir).io)).toBe(1);
    expect(await run(['--rule', 'no-hardcoded-secrets=error', 'bad.json'], io(dir).io)).toBe(1);
    expect(await run(['bad.json'], io(dir).io)).toBe(0);
  });

  it('--config loads a named file and reports invalid configs with exit 2', async () => {
    const dir = tempDir({ 'lint.json': '{"rules":{"no-disabled-nodes":"error"}}', 'broken.json': '{"rules":{"x":"error"}}', 'warn.json': warn });
    expect(await run(['-c', 'lint.json', 'warn.json'], io(dir).io)).toBe(1);
    const t = io(dir);
    expect(await run(['-c', 'broken.json', 'warn.json'], t.io)).toBe(2);
    expect(t.err()).toContain('unknown rule "x"');
  });
});

describe('cli output', () => {
  it('writes JSON, SARIF and GitHub formats', async () => {
    const dir = tempDir({ 'bad.json': bad });
    const j = io(dir);
    await run(['-f', 'json', 'bad.json'], j.io);
    expect(JSON.parse(j.out()).summary.errors).toBe(1);
    const s = io(dir);
    await run(['--format', 'sarif', 'bad.json'], s.io);
    expect(JSON.parse(s.out()).runs[0].results[0].ruleId).toBe('no-hardcoded-secrets');
    const g = io(dir);
    await run(['--format', 'github', 'bad.json'], g.io);
    expect(g.out()).toMatch(/^::error file=bad\.json,line=\d+,col=\d+/);
  });

  it('writes the report to --output', async () => {
    const dir = tempDir({ 'bad.json': bad });
    const t = io(dir);
    expect(await run(['-f', 'sarif', '-o', 'out.sarif', 'bad.json'], t.io)).toBe(1);
    expect(t.out()).toBe('');
    expect(JSON.parse(readFileSync(join(dir, 'out.sarif'), 'utf8')).version).toBe('2.1.0');
    expect(await run(['-o', join(dir, 'missing-dir', 'x.txt'), 'bad.json'], io(dir).io)).toBe(2);
  });

  it('reads a workflow from stdin', async () => {
    const t = io(tempDir({}), { readStdin: async () => bad });
    expect(await run(['-'], t.io)).toBe(1);
    expect(t.out()).toContain('<stdin>');
  });

  it('colors pretty output for TTYs and FORCE_COLOR, not for NO_COLOR or --no-color', async () => {
    const dir = tempDir({ 'warn.json': warn });
    const tty = io(dir, { isTTY: true });
    await run(['warn.json'], tty.io);
    expect(tty.out()).toContain('\u001b[');
    const noColor = io(dir, { isTTY: true, env: { NO_COLOR: '1' } });
    await run(['warn.json'], noColor.io);
    expect(noColor.out()).not.toContain('\u001b[');
    const force = io(dir, { env: { FORCE_COLOR: '1' } });
    await run(['warn.json'], force.io);
    expect(force.out()).toContain('\u001b[');
    const flag = io(dir, { isTTY: true });
    await run(['--no-color', 'warn.json'], flag.io);
    expect(flag.out()).not.toContain('\u001b[');
    const on = io(dir);
    await run(['--color', 'warn.json'], on.io);
    expect(on.out()).toContain('\u001b[');
  });

  it('turns unexpected exceptions into exit code 2', async () => {
    const t = io(tempDir({}), {
      readStdin: async () => {
        throw new Error('stdin closed');
      },
    });
    expect(await run(['-'], t.io)).toBe(2);
    expect(t.err()).toContain('unexpected error: stdin closed');
  });
});
