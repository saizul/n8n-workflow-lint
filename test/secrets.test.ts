import { describe, expect, it } from 'vitest';
import { findSecret, isExpression, redact } from '../src/rules/secrets.js';
import { chain, fake, node, only } from './helpers.js';

const opts = { minLength: 8, checkKeyNames: true };

const http = (parameters: Record<string, unknown>) =>
  chain([node({ name: 'Call API', type: 'n8n-nodes-base.httpRequest', parameters })]);

describe('findSecret token patterns', () => {
  const cases: Array<[string, string]> = [
    ['GitHub token', fake.github],
    ['OpenAI API key', fake.openai],
    ['Anthropic API key', fake.anthropic],
    ['Stripe secret key', fake.stripe],
    ['Slack token', fake.slack],
    ['AWS access key id', fake.aws],
    ['Google API key', fake.google],
    ['Telegram bot token', fake.telegram],
    ['JSON Web Token', fake.jwt],
    ['private key', fake.privateKey],
  ];
  it.each(cases)('detects a %s inside free text', (kind, secret) => {
    const hit = findSecret(`some text ${secret} more`, 'body', opts);
    expect(hit?.kind).toBe(kind);
  });

  it('finds a Telegram token inside a bot URL', () => {
    expect(findSecret(`https://api.telegram.org/bot${fake.telegram}/sendMessage`, 'url', opts)?.kind).toBe(
      'Telegram bot token',
    );
  });
});

describe('findSecret heuristics', () => {
  it('detects Bearer and Basic headers', () => {
    expect(findSecret(`Bearer ${fake.opaque}`, 'value', opts)?.kind).toBe('Bearer credential');
    expect(findSecret('Basic dXNlcjpwYXNzd29yZDEyMw==', 'value', opts)?.kind).toBe('Basic credential');
  });

  it('ignores Bearer headers built from expressions', () => {
    expect(findSecret('=Bearer {{ $env.API_TOKEN }}', 'Authorization', opts)).toBeUndefined();
    expect(findSecret('=Bearer {{ $credentials.token }}', 'Authorization', opts)).toBeUndefined();
  });

  it('detects passwords in URLs but not placeholders or expressions', () => {
    expect(findSecret('postgres://app:s3cr3tPass@db.internal:5432/app', 'url', opts)?.kind).toBe('password in URL');
    expect(findSecret('https://user:{{ $env.PW }}@example.com', 'url', opts)).toBeUndefined();
    expect(findSecret('https://user:<password>@example.com', 'url', opts)).toBeUndefined();
  });

  it('detects literal values for sensitive parameter names', () => {
    expect(findSecret(fake.opaque, 'apiKey', opts)?.kind).toBe('literal value for "apiKey"');
    expect(findSecret(fake.opaque, 'X-API-Key', opts)?.kind).toBe('literal value for "X-API-Key"');
    expect(findSecret(fake.opaque, 'client_secret', opts)).toBeDefined();
  });

  it('skips short, placeholder, expression and sentence values', () => {
    expect(findSecret('abc', 'apiKey', opts)).toBeUndefined();
    expect(findSecret('YOUR_API_KEY', 'apiKey', opts)).toBeUndefined();
    expect(findSecret('xxxxxxxxxxxx', 'apiKey', opts)).toBeUndefined();
    expect(findSecret('={{ $env.KEY }}', 'apiKey', opts)).toBeUndefined();
    expect(findSecret('Enter the token from the dashboard', 'tokenHelp', opts)).toBeUndefined();
    expect(findSecret('https://auth.example.com/token', 'tokenEndpoint', opts)).toBeUndefined();
  });

  it('ignores parameters that only select an auth mode', () => {
    expect(findSecret('predefinedCredentialType', 'authentication', opts)).toBeUndefined();
    expect(findSecret('httpHeaderAuth', 'nodeCredentialType', opts)).toBeUndefined();
  });

  it('can turn off key-name checks', () => {
    expect(findSecret(fake.opaque, 'apiKey', { ...opts, checkKeyNames: false })).toBeUndefined();
  });

  it('isExpression recognises n8n expressions', () => {
    expect(isExpression('={{ 1 }}')).toBe(true);
    expect(isExpression('a {{ b }}')).toBe(true);
    expect(isExpression('plain')).toBe(false);
  });
});

describe('redact', () => {
  it('never shows more than 4 characters', () => {
    expect(redact('short')).toBe('*****');
    const r = redact(fake.github);
    expect(r.startsWith('ghp_')).toBe(true);
    expect(r).not.toContain(fake.github.slice(4, 10));
  });
});

describe('no-hardcoded-secrets rule', () => {
  it('reports header pairs with the header name as key and points at the value', () => {
    const wf = http({ headerParameters: { parameters: [{ name: 'Authorization', value: `Bearer ${fake.opaque}` }] } });
    const findings = only('no-hardcoded-secrets', wf);
    expect(findings).toHaveLength(1);
    expect(findings[0]!.pointer).toBe('/nodes/0/parameters/headerParameters/parameters/0/value');
    expect(findings[0]!.node).toBe('Call API');
    expect(findings[0]!.message).not.toContain(fake.opaque);
  });

  it('scans Code node source', () => {
    const wf = chain([
      node({ name: 'Code step', type: 'n8n-nodes-base.code', parameters: { jsCode: `const key = "${fake.openai}";` } }),
    ]);
    expect(only('no-hardcoded-secrets', wf)).toHaveLength(1);
  });

  it('ignores credential references', () => {
    const wf = chain([
      node({
        name: 'Call API',
        type: 'n8n-nodes-base.httpRequest',
        parameters: { url: 'https://example.com' },
        credentials: { httpHeaderAuth: { id: 'abc123def456', name: 'My token' } },
      }),
    ]);
    expect(only('no-hardcoded-secrets', wf)).toHaveLength(0);
  });

  it('honours the allow list', () => {
    const wf = http({ apiKey: fake.opaque });
    expect(only('no-hardcoded-secrets', wf, { allow: ['^q8Wd'] })).toHaveLength(0);
    expect(only('no-hardcoded-secrets', wf, { minLength: 40 })).toHaveLength(0);
  });
});

describe('performance', () => {
  it('handles large adversarial strings quickly', () => {
    const inputs = ['a'.repeat(30000) + '://' + 'b:'.repeat(15000), 'Bearer '.repeat(20000), 'x'.repeat(200000)];
    const start = Date.now();
    for (const text of inputs) findSecret(text, 'apiKey', opts);
    expect(Date.now() - start).toBeLessThan(1000);
  });
});
