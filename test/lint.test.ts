import { describe, expect, it } from 'vitest';
import { validateConfig } from '../src/config.js';
import { disabledRulesForNode, extractWorkflows, lintText, lintWorkflow } from '../src/lint.js';
import { chain, fake, node } from './helpers.js';

const json = (v: unknown) => JSON.stringify(v, null, 2);

describe('lintText', () => {
  it('reports invalid JSON as parse-error with a position', () => {
    const r = lintText('{\n  "nodes": [,]\n}', { file: 'wf.json' });
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0]).toMatchObject({ ruleId: 'parse-error', severity: 'error', file: 'wf.json', line: 2 });
  });

  it('lints a single workflow and adds line numbers', () => {
    const wf = chain([node({ name: 'A' }), node({ name: 'B', disabled: true })]);
    const text = json(wf);
    const r = lintText(text, { file: 'wf.json' });
    expect(r.workflows).toBe(1);
    const disabled = r.findings.find((f) => f.ruleId === 'no-disabled-nodes')!;
    expect(text.split('\n')[disabled.line! - 1]).toContain('"disabled": true');
    expect(disabled.workflow).toBe('Test workflow');
  });

  it('lints every workflow in an array (n8n export:workflow --all) with workflowIndex', () => {
    const a = chain([node({ name: 'A' })]);
    const b = chain([node({ name: 'B' })], { active: true, name: 'Second' });
    const r = lintText(json([a, b]));
    expect(r.workflows).toBe(2);
    const active = r.findings.find((f) => f.ruleId === 'no-active-workflow')!;
    expect(active).toMatchObject({ workflowIndex: 1, workflow: 'Second', pointer: '/1/active' });
  });

  it('unwraps the public API list shape { data: [...] }', () => {
    const r = lintText(json({ data: [chain([node({ name: 'A' })], { active: true })], nextCursor: null }));
    expect(r.findings[0]!.pointer).toBe('/data/0/active');
  });

  it('reports structural problems as invalid-workflow and skips rules for that workflow', () => {
    const r = lintText(json([{ nodes: [{ name: '', type: 'x' }, 5, { name: 'A', type: 'y', parameters: [] }], connections: [] }]));
    const messages = r.findings.map((f) => f.message);
    expect(messages).toContain('Node 0 has no "name".');
    expect(messages).toContain('Node 1 is not an object.');
    expect(messages).toContain('Node 2 has "parameters" that is not an object.');
    expect(messages).toContain('"connections" must be an object keyed by source node name.');
    expect(r.findings.every((f) => f.ruleId === 'invalid-workflow')).toBe(true);
    expect(r.workflows).toBe(0);
  });

  it('reports JSON that is not a workflow, or skips it when asked', () => {
    expect(lintText('{"name": "pkg"}').findings[0]!.ruleId).toBe('invalid-workflow');
    expect(lintText('"text"').findings[0]!.message).toContain('Expected a workflow object');
    expect(lintText('{"name": "pkg"}', { skipNonWorkflow: true }).skipped).toBe('not an n8n workflow export');
    expect(lintText('[]').findings).toHaveLength(0);
  });

  it('works without connections', () => {
    const r = lintText(json({ nodes: [{ name: 'Only', type: 'n8n-nodes-base.noOp', parameters: {} }] }));
    expect(r.workflows).toBe(1);
  });

  it('never prints a detected secret in full', () => {
    const wf = chain([node({ name: 'Call', type: 'n8n-nodes-base.httpRequest', parameters: { url: `https://x.test/?key=${fake.google}` } })]);
    const r = lintText(json(wf));
    const secret = r.findings.find((f) => f.ruleId === 'no-hardcoded-secrets')!;
    expect(secret.message).not.toContain(fake.google);
  });
});

describe('inline disable comments in node notes', () => {
  it('parses all-rule and per-rule markers', () => {
    expect([...disabledRulesForNode(node({ name: 'A', notes: 'n8n-lint-disable' }))]).toEqual(['*']);
    expect([...disabledRulesForNode(node({ name: 'A', notes: 'why\nn8nlint-disable no-console-log, max-nodes' }))]).toEqual([
      'no-console-log',
      'max-nodes',
    ]);
    expect(disabledRulesForNode(node({ name: 'A' })).size).toBe(0);
    expect(disabledRulesForNode(undefined).size).toBe(0);
  });

  it('suppresses findings for that node only', () => {
    const wf = chain([
      node({ name: 'Debug', type: 'n8n-nodes-base.code', parameters: { jsCode: 'console.log(1)' }, notes: 'n8n-lint-disable no-console-log' }),
      node({ name: 'Other', type: 'n8n-nodes-base.code', parameters: { jsCode: 'console.log(2)' } }),
    ]);
    const f = lintWorkflow(wf).filter((x) => x.ruleId === 'no-console-log');
    expect(f.map((x) => x.node)).toEqual(['Other']);
  });
});

describe('lintWorkflow config', () => {
  it('uses configured severities and skips rules set to off', () => {
    const wf = chain([node({ name: 'A' })], { active: true });
    const config = validateConfig({ rules: { 'no-active-workflow': 'error', 'no-default-node-names': 'off' } });
    const f = lintWorkflow(wf, { config });
    expect(f.find((x) => x.ruleId === 'no-active-workflow')!.severity).toBe('error');
    expect(lintWorkflow(wf, { config: validateConfig({ rules: { 'no-active-workflow': 'off' } }) }).some((x) => x.ruleId === 'no-active-workflow')).toBe(false);
  });

  it('clean example workflow has no findings with the default config', () => {
    const wf = chain(
      [
        node({ name: 'Receive order', type: 'n8n-nodes-base.webhook', parameters: { authentication: 'headerAuth' } }),
        node({ name: 'Notify shop', type: 'n8n-nodes-base.httpRequest', parameters: { url: 'https://x.test', options: { timeout: 5000 } } }),
      ],
    );
    expect(lintWorkflow(wf)).toEqual([]);
  });
});

describe('extractWorkflows', () => {
  it('returns undefined for scalars', () => {
    expect(extractWorkflows(3)).toBeUndefined();
    expect(extractWorkflows({ nodes: [], data: [] })).toHaveLength(1);
  });
});
