import { describe, expect, it } from 'vitest';
import { chain, node, only } from './helpers.js';

const webhook = (parameters: Record<string, unknown>, extra = {}) =>
  chain([node({ name: 'Hook', type: 'n8n-nodes-base.webhook', parameters, ...extra }), node({ name: 'Next' })]);
const http = (parameters: Record<string, unknown>, extra = {}) =>
  chain([node({ name: 'Call', type: 'n8n-nodes-base.httpRequest', parameters, ...extra })]);

describe('webhook-require-auth', () => {
  it('reports a webhook without the authentication parameter (n8n default is none)', () => {
    const f = only('webhook-require-auth', webhook({ path: 'x' }));
    expect(f).toHaveLength(1);
    expect(f[0]!.pointer).toBe('/nodes/0/parameters');
  });

  it('reports authentication: none', () => {
    expect(only('webhook-require-auth', webhook({ authentication: 'none' }))[0]!.pointer).toBe(
      '/nodes/0/parameters/authentication',
    );
  });

  it.each(['basicAuth', 'headerAuth', 'jwtAuth', 'n8nOAuth2'])('accepts %s', (auth) => {
    expect(only('webhook-require-auth', webhook({ authentication: auth }))).toHaveLength(0);
  });

  it('skips disabled webhooks and can check extra node types', () => {
    expect(only('webhook-require-auth', webhook({}, { disabled: true }))).toHaveLength(0);
    const form = chain([node({ name: 'Form', type: 'n8n-nodes-base.formTrigger', parameters: {} })]);
    expect(only('webhook-require-auth', form)).toHaveLength(0);
    expect(only('webhook-require-auth', form, { types: ['n8n-nodes-base.formTrigger'] })).toHaveLength(1);
  });
});

describe('http-no-ignore-ssl', () => {
  it('reports options.allowUnauthorizedCerts (v3+)', () => {
    const f = only('http-no-ignore-ssl', http({ options: { allowUnauthorizedCerts: true } }));
    expect(f[0]!.pointer).toBe('/nodes/0/parameters/options/allowUnauthorizedCerts');
  });

  it('reports top-level allowUnauthorizedCerts (v1/v2)', () => {
    const f = only('http-no-ignore-ssl', http({ allowUnauthorizedCerts: true }, { typeVersion: 1 }));
    expect(f[0]!.pointer).toBe('/nodes/0/parameters/allowUnauthorizedCerts');
  });

  it('passes when the flag is false or missing', () => {
    expect(only('http-no-ignore-ssl', http({ options: { allowUnauthorizedCerts: false } }))).toHaveLength(0);
    expect(only('http-no-ignore-ssl', http({}))).toHaveLength(0);
  });
});

describe('http-require-timeout', () => {
  it('reports a missing timeout', () => {
    expect(only('http-require-timeout', http({ options: {} }))).toHaveLength(1);
    expect(only('http-require-timeout', http({}))).toHaveLength(1);
  });

  it('accepts an explicit timeout and skips disabled nodes', () => {
    expect(only('http-require-timeout', http({ options: { timeout: 10000 } }))).toHaveLength(0);
    expect(only('http-require-timeout', http({}, { disabled: true }))).toHaveLength(0);
  });

  it('enforces an optional maximum', () => {
    const f = only('http-require-timeout', http({ options: { timeout: 600000 } }), { max: 60000 });
    expect(f[0]!.message).toContain('above the 60000 ms limit');
    expect(f[0]!.pointer).toBe('/nodes/0/parameters/options/timeout');
  });
});

describe('no-console-log', () => {
  const code = (src: string, type = 'n8n-nodes-base.code', field = 'jsCode') =>
    chain([node({ name: 'Transform', type, parameters: { [field]: src } })]);

  it('reports console.log with its line number', () => {
    const f = only('no-console-log', code('const a = 1;\nconsole.log(a);\nreturn [];'));
    expect(f).toHaveLength(1);
    expect(f[0]!.message).toContain('line 2');
    expect(f[0]!.pointer).toBe('/nodes/0/parameters/jsCode');
  });

  it('ignores commented-out calls and console.error by default', () => {
    expect(only('no-console-log', code('// console.log(x)\n * console.log(y)\nconsole.error(e);'))).toHaveLength(0);
  });

  it('checks legacy Function and Function Item nodes', () => {
    expect(only('no-console-log', code('console.log(1)', 'n8n-nodes-base.function', 'functionCode'))).toHaveLength(1);
    expect(only('no-console-log', code('console.debug(1)', 'n8n-nodes-base.functionItem', 'functionCode'))).toHaveLength(1);
  });

  it('accepts a custom list of methods', () => {
    expect(only('no-console-log', code('console.warn(1)'), { methods: ['warn'] })).toHaveLength(1);
    expect(only('no-console-log', code('console.log(1)'), { methods: [] })).toHaveLength(0);
  });

  it('does not look at Python code', () => {
    expect(only('no-console-log', code('print(1)', 'n8n-nodes-base.code', 'pythonCode'))).toHaveLength(0);
  });
});
