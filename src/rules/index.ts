import type { Rule } from '../types.js';
import { noActiveWorkflow, noDefaultNodeNames, noPinnedData, requireErrorWorkflow } from './hygiene.js';
import { httpNoIgnoreSsl, httpRequireTimeout, noConsoleLog, webhookRequireAuth } from './nodes.js';
import { noHardcodedSecrets } from './secrets.js';
import { maxNodes, noDanglingConnections, noDisabledNodes, noDuplicateNodeNames, noOrphanNodes } from './structure.js';

/** Every built-in rule, in the order they are documented. */
export const rules: readonly Rule[] = [
  noHardcodedSecrets,
  webhookRequireAuth,
  httpNoIgnoreSsl,
  httpRequireTimeout,
  noConsoleLog,
  noDisabledNodes,
  noOrphanNodes,
  noDuplicateNodeNames,
  noDanglingConnections,
  requireErrorWorkflow,
  noDefaultNodeNames,
  noPinnedData,
  noActiveWorkflow,
  maxNodes,
];

export const ruleMap: ReadonlyMap<string, Rule> = new Map(rules.map((r) => [r.id, r]));

/** Findings the engine itself reports when a file cannot be linted. They cannot be turned off. */
export const CORE_RULES = {
  parseError: { id: 'parse-error', description: 'The file is not valid JSON.' },
  invalidWorkflow: { id: 'invalid-workflow', description: 'The JSON is not a usable n8n workflow export.' },
} as const;

export {
  httpNoIgnoreSsl,
  httpRequireTimeout,
  maxNodes,
  noActiveWorkflow,
  noConsoleLog,
  noDanglingConnections,
  noDefaultNodeNames,
  noDisabledNodes,
  noDuplicateNodeNames,
  noHardcodedSecrets,
  noOrphanNodes,
  noPinnedData,
  requireErrorWorkflow,
  webhookRequireAuth,
};
