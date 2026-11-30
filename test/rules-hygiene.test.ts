import { describe, expect, it } from 'vitest';
import { chain, node, only } from './helpers.js';

const trigger = () => node({ name: 'Every morning', type: 'n8n-nodes-base.scheduleTrigger' });

describe('no-pinned-data', () => {
  it('reports each node with pinned items', () => {
    const wf = chain([node({ name: 'A' })], { pinData: { A: [{ json: { x: 1 } }, { json: { x: 2 } }], 'B/C': [{ json: {} }] } });
    const f = only('no-pinned-data', wf);
    expect(f.map((x) => x.message)).toEqual(['Node "A" has pinned data (2 items).', 'Node "B/C" has pinned data (1 item).']);
    expect(f[1]!.pointer).toBe('/pinData/B~1C');
  });

  it('passes for an empty or missing pinData', () => {
    expect(only('no-pinned-data', chain([node({ name: 'A' })], { pinData: {} }))).toHaveLength(0);
    expect(only('no-pinned-data', chain([node({ name: 'A' })], { pinData: { A: [] } }))).toHaveLength(0);
    const wf = chain([node({ name: 'A' })]);
    delete wf.pinData;
    expect(only('no-pinned-data', wf)).toHaveLength(0);
  });
});

describe('no-active-workflow', () => {
  it('reports active: true only', () => {
    expect(only('no-active-workflow', chain([node({ name: 'A' })], { active: true }))[0]!.pointer).toBe('/active');
    expect(only('no-active-workflow', chain([node({ name: 'A' })], { active: false }))).toHaveLength(0);
  });

  it('reports a set activeVersionId (newer n8n) but not null', () => {
    const on = chain([node({ name: 'A' })], { active: false, activeVersionId: 'v-123' });
    expect(only('no-active-workflow', on)[0]!.pointer).toBe('/activeVersionId');
    expect(only('no-active-workflow', chain([node({ name: 'A' })], { activeVersionId: null }))).toHaveLength(0);
  });
});

describe('require-error-workflow', () => {
  it('reports a triggered workflow without settings.errorWorkflow', () => {
    const wf = chain([trigger(), node({ name: 'B' })], { settings: { executionOrder: 'v1' } });
    const f = only('require-error-workflow', wf);
    expect(f).toHaveLength(1);
    expect(f[0]!.pointer).toBe('/settings');
  });

  it('points at the root when there are no settings', () => {
    const wf = chain([trigger(), node({ name: 'B' })]);
    delete wf.settings;
    expect(only('require-error-workflow', wf)[0]!.pointer).toBe('');
  });

  it('passes when an error workflow is set', () => {
    expect(only('require-error-workflow', chain([trigger(), node({ name: 'B' })]))).toHaveLength(0);
  });

  it('skips manual-only and sub-workflows unless onlyWithTriggers is false', () => {
    const manual = chain([node({ name: 'Start', type: 'n8n-nodes-base.manualTrigger' })], { settings: {} });
    const sub = chain([node({ name: 'Called', type: 'n8n-nodes-base.executeWorkflowTrigger' })], { settings: {} });
    expect(only('require-error-workflow', manual)).toHaveLength(0);
    expect(only('require-error-workflow', sub)).toHaveLength(0);
    expect(only('require-error-workflow', manual, { onlyWithTriggers: false })).toHaveLength(1);
  });
});

describe('no-default-node-names', () => {
  const named = (name: string, type: string) => chain([node({ name, type })]);

  it.each([
    ['HTTP Request1', 'n8n-nodes-base.httpRequest'],
    ['HTTP Request', 'n8n-nodes-base.httpRequest'],
    ['Code', 'n8n-nodes-base.code'],
    ['Google Sheets2', 'n8n-nodes-base.googleSheets'],
    ['Edit Fields', 'n8n-nodes-base.set'],
    ['AI Agent', '@n8n/n8n-nodes-langchain.agent'],
    ['Schedule Trigger', 'n8n-nodes-base.scheduleTrigger'],
  ])('reports "%s"', (name, type) => {
    expect(only('no-default-node-names', named(name, type))).toHaveLength(1);
  });

  it('accepts descriptive names and skips sticky notes', () => {
    expect(only('no-default-node-names', named('Fetch invoices', 'n8n-nodes-base.httpRequest'))).toHaveLength(0);
    expect(only('no-default-node-names', named('Sticky Note', 'n8n-nodes-base.stickyNote'))).toHaveLength(0);
  });

  it('supports ignoreTriggers and extraNames', () => {
    const wf = named('Schedule Trigger', 'n8n-nodes-base.scheduleTrigger');
    expect(only('no-default-node-names', wf, { ignoreTriggers: true })).toHaveLength(0);
    expect(only('no-default-node-names', named('My Step 3', 'n8n-nodes-base.noOp'), { extraNames: ['My Step'] })).toHaveLength(1);
  });
});
