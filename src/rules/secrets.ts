import type { Rule, RuleReport } from '../types.js';
import { walkStrings } from '../workflow.js';

interface TokenPattern {
  label: string;
  regex: RegExp;
}

/**
 * Well-known token formats. Prefixes are public (each provider documents them) and deliberately strict to
 * keep false positives low.
 */
export const TOKEN_PATTERNS: TokenPattern[] = [
  { label: 'private key', regex: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/ },
  { label: 'GitHub token', regex: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/ },
  { label: 'Anthropic API key', regex: /\bsk-ant-[A-Za-z0-9_-]{20,}/ },
  { label: 'OpenAI API key', regex: /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{32,}/ },
  { label: 'Stripe secret key', regex: /\b[sr]k_(?:live|test)_[A-Za-z0-9]{16,}\b/ },
  { label: 'Slack token', regex: /\bxox[abposr]-[A-Za-z0-9-]{10,}/ },
  { label: 'Slack webhook URL', regex: /https:\/\/hooks\.slack\.com\/services\/[A-Z0-9]+\/[A-Z0-9]+\/[A-Za-z0-9]+/ },
  { label: 'AWS access key id', regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { label: 'Google API key', regex: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { label: 'Telegram bot token', regex: /(?<!\d)\d{8,10}:AA[A-Za-z0-9_-]{33}(?![A-Za-z0-9_-])/ },
  { label: 'SendGrid API key', regex: /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}\b/ },
  { label: 'JSON Web Token', regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
];

const BEARER = /\b(Bearer|Basic|Token)\s+([A-Za-z0-9._~+/-]{12,}=*)/;
const URL_PASSWORD = /\b[a-z][a-z0-9+.-]*:\/\/([^/\s:@{}]+):([^/\s@{}]+)@/i;
const SENSITIVE_KEY =
  /api[_\-\s]?key|apikey|secret|token|password|passwd|^pwd$|authorization|access[_\-\s]?key|private[_\-\s]?key/i;
/** Parameters whose name contains a sensitive word but which never hold a secret. */
const NON_SECRET_KEYS = /^(?:authentication|genericAuthType|nodeCredentialType|tokenType|tokenUrl|passwordLength|sendHeaders|specifyHeaders)$/i;
const PLACEHOLDER = /^(?:<[^>]*>|\[[^\]]*\]|your[_\-\s]?.*|x{3,}|\*{3,}|\.{3,}|changeme|change[_-]me|placeholder|example|redacted|todo|none|null|undefined|true|false|secret|password|token)$/i;

export function isExpression(value: string): boolean {
  return value.startsWith('=') || value.includes('{{');
}

/** Show at most the first 4 characters of a secret. */
export function redact(secret: string): string {
  if (secret.length <= 8) return '*'.repeat(secret.length);
  return `${secret.slice(0, 4)}${'*'.repeat(Math.min(12, secret.length - 4))}`;
}

function isPlaceholder(value: string): boolean {
  const v = value.trim();
  return PLACEHOLDER.test(v) || /^(.)\1+$/.test(v);
}

function compileAllow(list: unknown): RegExp[] {
  if (!Array.isArray(list)) return [];
  return list.filter((p): p is string => typeof p === 'string').map((p) => new RegExp(p));
}

/** Detect a secret in one string. Returns a description and the matched secret, or undefined. */
export function findSecret(
  text: string,
  key: string | undefined,
  opts: { minLength: number; checkKeyNames: boolean },
): { kind: string; secret: string } | undefined {
  for (const { label, regex } of TOKEN_PATTERNS) {
    const m = regex.exec(text);
    if (m) return { kind: label, secret: m[0] };
  }
  const bearer = BEARER.exec(text);
  if (bearer && !isPlaceholder(bearer[2]!)) return { kind: `${bearer[1]} credential`, secret: bearer[2]! };
  const url = URL_PASSWORD.exec(text);
  if (url && !isPlaceholder(url[2]!)) return { kind: 'password in URL', secret: url[2]! };
  if (
    opts.checkKeyNames &&
    key !== undefined &&
    !NON_SECRET_KEYS.test(key) &&
    SENSITIVE_KEY.test(key) &&
    !isExpression(text) &&
    text.trim().length >= opts.minLength &&
    !/\s/.test(text.trim()) &&
    !isPlaceholder(text) &&
    !/^https?:\/\//i.test(text.trim())
  ) {
    return { kind: `literal value for "${key}"`, secret: text.trim() };
  }
  return undefined;
}

export const noHardcodedSecrets: Rule = {
  id: 'no-hardcoded-secrets',
  description:
    'Node parameters must not contain API keys, tokens, Bearer/Basic headers or passwords in URLs. Use n8n credentials or $env.',
  defaultSeverity: 'error',
  defaultOptions: { minLength: 8, checkKeyNames: true, allow: [] },
  check({ workflow, basePointer, options }) {
    const minLength = typeof options.minLength === 'number' ? options.minLength : 8;
    const checkKeyNames = options.checkKeyNames !== false;
    const allow = compileAllow(options.allow);
    const reports: RuleReport[] = [];
    workflow.nodes.forEach((node, index) => {
      // `credentials` only holds { id, name } references to the n8n credential store: never secrets.
      walkStrings(node.parameters, `${basePointer}/nodes/${index}/parameters`, (text, pointer, key) => {
        const hit = findSecret(text, key, { minLength, checkKeyNames });
        if (!hit || allow.some((re) => re.test(hit.secret))) return;
        reports.push({
          node: node.name,
          pointer,
          message: `Hardcoded ${hit.kind} (${redact(hit.secret)}) in node "${node.name}". Move it to an n8n credential or an environment variable.`,
        });
      });
    });
    return reports;
  },
};
