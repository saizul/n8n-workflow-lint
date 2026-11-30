import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadConfigFile } from '../src/config.js';
import { lintFiles } from '../src/files.js';
import { lintText } from '../src/lint.js';

const root = fileURLToPath(new URL('..', import.meta.url));

describe('examples', () => {
  it('examples/workflows/clean.json has no findings', () => {
    const text = readFileSync(join(root, 'examples/workflows/clean.json'), 'utf8');
    expect(lintText(text, { file: 'clean.json' }).findings).toEqual([]);
  });

  it('examples/workflows/needs-work.json triggers every rule it is meant to show', () => {
    const s = lintFiles(['examples/workflows/needs-work.json'], { cwd: root });
    const ids = new Set(s.files[0]!.findings.map((f) => f.ruleId));
    for (const id of [
      'no-hardcoded-secrets',
      'http-no-ignore-ssl',
      'http-require-timeout',
      'no-console-log',
      'webhook-require-auth',
      'no-disabled-nodes',
      'no-orphan-nodes',
      'no-pinned-data',
      'no-active-workflow',
      'require-error-workflow',
      'no-default-node-names',
    ]) {
      expect(ids, id).toContain(id);
    }
  });

  it('examples/.n8nlintrc.json is a valid config', () => {
    const c = loadConfigFile(join(root, 'examples/.n8nlintrc.json'));
    expect(Object.keys(c.rules).length).toBeGreaterThan(0);
  });
});
