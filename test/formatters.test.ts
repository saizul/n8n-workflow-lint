import { describe, expect, it } from 'vitest';
import { escapeData, escapeProperty } from '../src/formatters/github.js';
import { format, formatGithub, formatJson, formatPretty, formatSarif } from '../src/formatters/index.js';
import { summarize } from '../src/lint.js';
import { rules } from '../src/rules/index.js';
import type { FileResult } from '../src/types.js';

const results: FileResult[] = [
  {
    file: 'workflows/a b.json',
    workflows: 2,
    findings: [
      { ruleId: 'no-hardcoded-secrets', severity: 'error', message: 'Secret, here: 50%\nnext', file: 'workflows/a b.json', node: 'Call', pointer: '/nodes/0', line: 3, column: 5, workflow: 'Main', workflowIndex: 1 },
      { ruleId: 'no-active-workflow', severity: 'warning', message: 'Active', file: 'workflows/a b.json', line: 9, column: 3 },
      { ruleId: 'no-default-node-names', severity: 'info', message: 'Default name', file: 'workflows/a b.json' },
    ],
  },
  { file: 'clean.json', workflows: 1, findings: [] },
  { file: 'other.json', workflows: 0, findings: [], skipped: 'not an n8n workflow export' },
];
const summary = summarize(results);

describe('pretty', () => {
  it('groups by file, shows positions and a summary line', () => {
    const out = formatPretty(summary);
    expect(out).toContain('workflows/a b.json\n');
    expect(out).toContain('3:5  error    Secret');
    expect(out).toContain('[workflow 1: Main]');
    expect(out).toContain('-    info     Default name');
    expect(out).not.toContain('clean.json');
    expect(out).toContain('3 problems (1 error, 1 warning, 1 info) in 2 files, 3 workflows.');
    expect(out).not.toContain('\u001b[');
  });

  it('adds ANSI colors when asked and reports a clean run', () => {
    expect(formatPretty(summary, { color: true })).toContain('\u001b[31m');
    expect(formatPretty(summarize([{ file: 'x.json', workflows: 1, findings: [] }]))).toBe('No problems found (1 file, 1 workflow).\n');
  });
});

describe('json', () => {
  it('includes a summary and the per-file results', () => {
    const parsed = JSON.parse(formatJson(summary));
    expect(parsed.summary).toEqual({ files: 2, skipped: 1, workflows: 3, errors: 1, warnings: 1, infos: 1 });
    expect(parsed.files[0].findings[0].pointer).toBe('/nodes/0');
    expect(parsed.tool).toBe('n8n-workflow-lint');
  });
});

describe('sarif', () => {
  const log = JSON.parse(formatSarif(summary));
  const run = log.runs[0];

  it('is a SARIF 2.1.0 log with every rule described', () => {
    expect(log.version).toBe('2.1.0');
    expect(log.$schema).toContain('sarif-2.1.0');
    expect(run.tool.driver.name).toBe('n8n-workflow-lint');
    expect(run.tool.driver.rules).toHaveLength(rules.length + 2);
    expect(run.tool.driver.rules[0].helpUri).toContain('#no-hardcoded-secrets');
    expect(run.tool.driver.rules[0].name).toBe('NoHardcodedSecrets');
  });

  it('maps severities to levels and fills in locations', () => {
    expect(run.results.map((r: { level: string }) => r.level)).toEqual(['error', 'warning', 'note']);
    const first = run.results[0];
    expect(first.locations[0].physicalLocation.artifactLocation.uri).toBe('workflows/a%20b.json');
    expect(first.locations[0].physicalLocation.region).toEqual({ startLine: 3, startColumn: 5 });
    expect(first.locations[0].logicalLocations[0].name).toBe('Call');
    expect(run.tool.driver.rules[first.ruleIndex].id).toBe('no-hardcoded-secrets');
    expect(run.results[2].locations[0].physicalLocation.region).toEqual({ startLine: 1, startColumn: 1 });
    expect(first.partialFingerprints['n8nWorkflowLint/v1']).toBe('no-hardcoded-secrets|Main|Call|/nodes/0');
  });
});

describe('github', () => {
  it('escapes data and properties like @actions/core', () => {
    expect(escapeData('50%\r\nx')).toBe('50%25%0D%0Ax');
    expect(escapeProperty('a:b,c')).toBe('a%3Ab%2Cc');
  });

  it('writes one workflow command per finding', () => {
    const lines = formatGithub(summary).trim().split('\n');
    expect(lines[0]).toBe(
      '::error file=workflows/a b.json,line=3,col=5,title=n8n-workflow-lint (no-hardcoded-secrets)::Secret, here: 50%25%0Anext',
    );
    expect(lines[1]).toMatch(/^::warning file=/);
    expect(lines[2]).toBe('::notice file=workflows/a b.json,title=n8n-workflow-lint (no-default-node-names)::Default name');
    expect(lines[3]).toBe('n8n-workflow-lint: 1 error(s), 1 warning(s), 1 info.');
    expect(formatGithub(summarize([]))).toBe('n8n-workflow-lint: no problems found.\n');
  });
});

describe('format()', () => {
  it('dispatches by name', () => {
    expect(format(summary, 'json')).toBe(formatJson(summary));
    expect(format(summary, 'sarif')).toBe(formatSarif(summary));
    expect(format(summary, 'github')).toBe(formatGithub(summary));
    expect(format(summary, 'pretty')).toBe(formatPretty(summary));
  });
});
