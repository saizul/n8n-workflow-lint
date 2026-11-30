import type { Rule, RuleReport } from '../types.js';
import { NODE_TYPES, getParam } from '../workflow.js';

const stringList = (value: unknown, fallback: string[]): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : fallback;

export const webhookRequireAuth: Rule = {
  id: 'webhook-require-auth',
  description:
    'Webhook nodes accept requests from anyone who knows the URL. Set Authentication to Basic, Header or JWT auth.',
  defaultSeverity: 'error',
  defaultOptions: { types: [NODE_TYPES.webhook] },
  check({ workflow, basePointer, options }) {
    const types = new Set(stringList(options.types, [NODE_TYPES.webhook]));
    const reports: RuleReport[] = [];
    workflow.nodes.forEach((node, index) => {
      if (!types.has(node.type) || node.disabled === true) return;
      const auth = getParam(node, 'authentication');
      if (auth === undefined || auth === 'none' || auth === '') {
        reports.push({
          node: node.name,
          pointer: `${basePointer}/nodes/${index}/parameters${auth === undefined ? '' : '/authentication'}`,
          message: `Webhook "${node.name}" has no authentication. Anyone with the URL can trigger this workflow.`,
        });
      }
    });
    return reports;
  },
};

export const httpNoIgnoreSsl: Rule = {
  id: 'http-no-ignore-ssl',
  description: 'HTTP Request nodes must not turn on "Ignore SSL Issues" (allowUnauthorizedCerts). It allows man-in-the-middle attacks.',
  defaultSeverity: 'error',
  check({ workflow, basePointer }) {
    const reports: RuleReport[] = [];
    workflow.nodes.forEach((node, index) => {
      if (node.type !== NODE_TYPES.httpRequest) return;
      // v3+ keeps the flag under `options`; v1 and v2 have it at the top level of `parameters`.
      const nested = getParam(node, 'options', 'allowUnauthorizedCerts') === true;
      const topLevel = getParam(node, 'allowUnauthorizedCerts') === true;
      if (!nested && !topLevel) return;
      reports.push({
        node: node.name,
        pointer: `${basePointer}/nodes/${index}/parameters${nested ? '/options' : ''}/allowUnauthorizedCerts`,
        message: `HTTP Request "${node.name}" ignores SSL certificate errors.`,
      });
    });
    return reports;
  },
};

export const httpRequireTimeout: Rule = {
  id: 'http-require-timeout',
  description:
    'Set an explicit timeout on HTTP Request nodes. Without one n8n waits up to 5 minutes for a response, which ties up the execution.',
  defaultSeverity: 'warning',
  defaultOptions: { max: null },
  check({ workflow, basePointer, options }) {
    const max = typeof options.max === 'number' ? options.max : undefined;
    const reports: RuleReport[] = [];
    workflow.nodes.forEach((node, index) => {
      if (node.type !== NODE_TYPES.httpRequest || node.disabled === true) return;
      const timeout = getParam(node, 'options', 'timeout');
      const base = `${basePointer}/nodes/${index}/parameters`;
      if (timeout === undefined || timeout === null || timeout === '' || timeout === 0) {
        reports.push({
          node: node.name,
          pointer: base,
          message: `HTTP Request "${node.name}" has no timeout (Options > Timeout).`,
        });
      } else if (max !== undefined && typeof timeout === 'number' && timeout > max) {
        reports.push({
          node: node.name,
          pointer: `${base}/options/timeout`,
          message: `HTTP Request "${node.name}" has a ${timeout} ms timeout, above the ${max} ms limit.`,
        });
      }
    });
    return reports;
  },
};

const CODE_FIELDS: Record<string, string[]> = {
  [NODE_TYPES.code]: ['jsCode'],
  [NODE_TYPES.function]: ['functionCode'],
  [NODE_TYPES.functionItem]: ['functionCode'],
};

export const noConsoleLog: Rule = {
  id: 'no-console-log',
  description:
    'console.log in Code nodes writes to the n8n server log (and the browser console in manual runs), which can leak data. Remove debug output.',
  defaultSeverity: 'warning',
  defaultOptions: { methods: ['log', 'debug'] },
  check({ workflow, basePointer, options }) {
    const methods = stringList(options.methods, ['log', 'debug']).map((m) => m.replace(/[^A-Za-z]/g, ''));
    if (methods.length === 0) return [];
    const call = new RegExp(`\\bconsole\\s*\\.\\s*(${methods.join('|')})\\s*\\(`);
    const reports: RuleReport[] = [];
    workflow.nodes.forEach((node, index) => {
      const fields = CODE_FIELDS[node.type];
      if (!fields) return;
      for (const field of fields) {
        const code = getParam(node, field);
        if (typeof code !== 'string') continue;
        code.split('\n').forEach((text, lineIndex) => {
          const m = call.exec(text);
          if (!m) return;
          const before = text.slice(0, m.index);
          if (before.includes('//') || /^\s*\*/.test(before)) return;
          reports.push({
            node: node.name,
            pointer: `${basePointer}/nodes/${index}/parameters/${field}`,
            message: `Code node "${node.name}" calls console.${m[1]}() on line ${lineIndex + 1}.`,
          });
        });
      }
    });
    return reports;
  },
};
