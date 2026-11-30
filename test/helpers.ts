import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { emptyConfig, validateConfig, type ResolvedConfig } from '../src/config.js';
import { lintWorkflow } from '../src/lint.js';
import type { Finding, N8nNode, N8nWorkflow } from '../src/types.js';

let counter = 0;

export function node(partial: Partial<N8nNode> & { name: string }): N8nNode {
  counter++;
  return {
    id: `node-${counter}`,
    type: 'n8n-nodes-base.noOp',
    typeVersion: 1,
    position: [counter * 200, 0],
    parameters: {},
    ...partial,
  };
}

/** A workflow where nodes are chained in order with main connections. */
export function chain(nodes: N8nNode[], extra: Partial<N8nWorkflow> = {}): N8nWorkflow {
  const connections: N8nWorkflow['connections'] = {};
  for (let i = 0; i < nodes.length - 1; i++) {
    connections[nodes[i]!.name] = { main: [[{ node: nodes[i + 1]!.name, type: 'main', index: 0 }]] };
  }
  return {
    name: 'Test workflow',
    nodes,
    connections,
    active: false,
    settings: { executionOrder: 'v1', errorWorkflow: 'errWf123' },
    pinData: {},
    ...extra,
  };
}

/** Lint with only one rule turned on, so tests stay focused. */
export function only(ruleId: string, workflow: N8nWorkflow, options?: Record<string, unknown>): Finding[] {
  const config = configWith(ruleId, options);
  return lintWorkflow(workflow, { config });
}

export function configWith(ruleId: string, options?: Record<string, unknown>): ResolvedConfig {
  const rules: Record<string, unknown> = {};
  for (const id of ALL_RULE_IDS) rules[id] = 'off';
  rules[ruleId] = options ? ['error', options] : 'error';
  return validateConfig({ rules });
}

export const ALL_RULE_IDS = [
  'no-hardcoded-secrets',
  'webhook-require-auth',
  'http-no-ignore-ssl',
  'http-require-timeout',
  'no-console-log',
  'no-disabled-nodes',
  'no-orphan-nodes',
  'no-duplicate-node-names',
  'no-dangling-connections',
  'require-error-workflow',
  'no-default-node-names',
  'no-pinned-data',
  'no-active-workflow',
  'max-nodes',
];

export { emptyConfig };

/**
 * Fake credentials, assembled from pieces so secret scanners do not flag this repository. None of them is real.
 */
export const fake = {
  github: 'gh' + 'p_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8',
  openai: 's' + 'k-' + 'proj-' + 'Zz9Yy8Xx7Ww6Vv5Uu4Tt3Ss2Rr1Qq0Pp9Oo8',
  anthropic: 's' + 'k-ant-' + 'api03-' + 'Aa1Bb2Cc3Dd4Ee5Ff6Gg7Hh8',
  stripe: 's' + 'k_live_' + '4eC39HqLyjWDarjtT1zdp7dc',
  slack: 'xo' + 'xb-' + '1234567890-0987654321-AbCdEfGhIjKl',
  aws: 'AK' + 'IA' + 'ABCDEFGHIJKLMNOP',
  google: 'AI' + 'za' + 'SyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q',
  telegram: '1234567890' + ':AA' + 'Fq1w2E3r4T5y6U7i8O9p0AsDfGhJkLzXc',
  jwt: 'ey' + 'JhbGciOiJIUzI1NiJ9' + '.ey' + 'JzdWIiOiIxMjM0NTY3ODkwIn0' + '.' + 'dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
  privateKey: '-----BEGIN ' + 'RSA PRIVATE KEY-----\nMIIEow\n-----END RSA PRIVATE KEY-----',
  opaque: 'q8' + 'Wd3' + 'Lm7Rt2' + 'Vx9Kp4',
};

export function tempDir(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'n8n-lint-'));
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(root, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
  return root;
}
