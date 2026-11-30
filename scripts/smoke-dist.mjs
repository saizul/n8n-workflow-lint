// Verifies the ESM build and the CLI entry point.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { lintText, formatSarif, summarize, VERSION } from 'n8n-workflow-lint';

const wf = { nodes: [{ name: 'Call', type: 'n8n-nodes-base.httpRequest', parameters: { options: { allowUnauthorizedCerts: true, timeout: 1000 } } }], connections: {} };
const result = lintText(JSON.stringify(wf));
assert.ok(result.findings.some((f) => f.ruleId === 'http-no-ignore-ssl'));
assert.equal(JSON.parse(formatSarif(summarize([result]))).version, '2.1.0');

const version = execFileSync(process.execPath, ['dist/esm/bin.js', '--version'], { encoding: 'utf8' }).trim();
assert.equal(version, VERSION);
const clean = spawnSync(process.execPath, ['dist/esm/bin.js', 'examples/workflows/clean.json'], { encoding: 'utf8' });
assert.equal(clean.status, 0, clean.stdout + clean.stderr);
const dirty = spawnSync(process.execPath, ['dist/esm/bin.js', '--no-config', 'examples/workflows/needs-work.json'], { encoding: 'utf8' });
assert.equal(dirty.status, 1, dirty.stdout + dirty.stderr);
const usage = spawnSync(process.execPath, ['dist/esm/bin.js'], { encoding: 'utf8' });
assert.equal(usage.status, 2);
const stdin = spawnSync(process.execPath, ['dist/esm/bin.js', '-'], { input: JSON.stringify(wf), encoding: 'utf8' });
assert.equal(stdin.status, 1);
console.log('esm ok');
