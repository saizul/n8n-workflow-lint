// Verifies the CommonJS build loads through the package "exports" map.
const assert = require('node:assert/strict');
const lib = require('n8n-workflow-lint');

const wf = { nodes: [{ name: 'Hook', type: 'n8n-nodes-base.webhook', parameters: {} }], connections: {} };
const result = lib.lintText(JSON.stringify(wf), { file: 'wf.json' });
assert.ok(result.findings.some((f) => f.ruleId === 'webhook-require-auth'));
assert.equal(lib.rules.length, 14);
console.log('cjs ok');
