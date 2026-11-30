import { describe, expect, it } from 'vitest';
import { chain, node, only } from './helpers.js';

describe('no-disabled-nodes', () => {
  it('reports disabled nodes only', () => {
    const wf = chain([node({ name: 'A' }), node({ name: 'B', disabled: true }), node({ name: 'C', disabled: false })]);
    const f = only('no-disabled-nodes', wf);
    expect(f.map((x) => x.node)).toEqual(['B']);
    expect(f[0]!.pointer).toBe('/nodes/1/disabled');
  });
});

describe('no-orphan-nodes', () => {
  it('reports nodes with no connections in or out', () => {
    const wf = chain([node({ name: 'A' }), node({ name: 'B' })]);
    wf.nodes.push(node({ name: 'Lonely' }));
    expect(only('no-orphan-nodes', wf).map((x) => x.node)).toEqual(['Lonely']);
  });

  it('ignores sticky notes and single-node workflows', () => {
    const wf = chain([node({ name: 'Only' })]);
    wf.nodes.push(node({ name: 'Note', type: 'n8n-nodes-base.stickyNote' }));
    expect(only('no-orphan-nodes', wf)).toHaveLength(0);
  });

  it('counts AI sub-node connections (ai_languageModel, ai_tool) as connected', () => {
    const wf = chain([
      node({ name: 'Chat', type: '@n8n/n8n-nodes-langchain.chatTrigger' }),
      node({ name: 'Agent', type: '@n8n/n8n-nodes-langchain.agent' }),
    ]);
    wf.nodes.push(node({ name: 'Model', type: '@n8n/n8n-nodes-langchain.lmChatOpenAi' }));
    wf.connections['Model'] = { ai_languageModel: [[{ node: 'Agent', type: 'ai_languageModel', index: 0 }]] };
    expect(only('no-orphan-nodes', wf)).toHaveLength(0);
  });

  it('tolerates null outputs in connections', () => {
    const wf = chain([node({ name: 'If' }), node({ name: 'B' })]);
    wf.connections['If'] = { main: [null, [{ node: 'B', type: 'main', index: 0 }]] };
    expect(only('no-orphan-nodes', wf)).toHaveLength(0);
  });
});

describe('no-duplicate-node-names', () => {
  it('reports the second and later uses of a name', () => {
    const wf = chain([node({ name: 'A' }), node({ name: 'B' })]);
    wf.nodes.push(node({ name: 'A' }), node({ name: 'A' }));
    const f = only('no-duplicate-node-names', wf);
    expect(f).toHaveLength(2);
    expect(f[0]!.pointer).toBe('/nodes/2/name');
    expect(f[0]!.message).toContain('nodes[0]');
  });
});

describe('no-dangling-connections', () => {
  it('reports targets and sources that do not exist', () => {
    const wf = chain([node({ name: 'A' }), node({ name: 'B' })]);
    wf.connections['A']!.main!.push([{ node: 'Ghost', type: 'main', index: 0 }]);
    wf.connections['Removed'] = { main: [[{ node: 'B', type: 'main', index: 0 }]] };
    const f = only('no-dangling-connections', wf);
    expect(f.map((x) => x.message)).toEqual([
      'Connection from "A" points to missing node "Ghost".',
      'Connections list a source node "Removed" that does not exist.',
    ]);
    expect(f[0]!.pointer).toBe('/connections/A/main/1/0');
    expect(f[1]!.pointer).toBe('/connections/Removed');
  });
});

describe('max-nodes', () => {
  const many = (n: number) => chain(Array.from({ length: n }, (_, i) => node({ name: `Step ${i}` })));

  it('uses a default limit of 60', () => {
    expect(only('max-nodes', many(60))).toHaveLength(0);
    expect(only('max-nodes', many(61))).toHaveLength(1);
  });

  it('accepts a custom limit and does not count sticky notes', () => {
    const wf = many(3);
    wf.nodes.push(node({ name: 'Note', type: 'n8n-nodes-base.stickyNote' }));
    expect(only('max-nodes', wf, { max: 3 })).toHaveLength(0);
    expect(only('max-nodes', wf, { max: 2 })[0]!.message).toContain('3 nodes (limit 2)');
  });
});
