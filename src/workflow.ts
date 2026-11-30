import type { N8nConnections, N8nNode, N8nWorkflow } from './types.js';

/** Node type names, from `packages/nodes-base/nodes/*` in the n8n repository. */
export const NODE_TYPES = {
  webhook: 'n8n-nodes-base.webhook',
  httpRequest: 'n8n-nodes-base.httpRequest',
  code: 'n8n-nodes-base.code',
  function: 'n8n-nodes-base.function',
  functionItem: 'n8n-nodes-base.functionItem',
  stickyNote: 'n8n-nodes-base.stickyNote',
  manualTrigger: 'n8n-nodes-base.manualTrigger',
} as const;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export { isRecord };

/** Does a parsed JSON value look like an exported n8n workflow? */
export function looksLikeWorkflow(value: unknown): value is N8nWorkflow {
  return isRecord(value) && Array.isArray(value.nodes) && (value.connections === undefined || isRecord(value.connections));
}

/** Problems that make the export unusable for rule checks. Returns human-readable messages with pointers. */
export function validateWorkflowShape(value: unknown): Array<{ message: string; pointer: string }> {
  const problems: Array<{ message: string; pointer: string }> = [];
  if (!isRecord(value)) {
    return [{ message: 'Expected a workflow object with "nodes" and "connections".', pointer: '' }];
  }
  if (!Array.isArray(value.nodes)) {
    problems.push({ message: 'Workflow has no "nodes" array.', pointer: '/nodes' });
  } else {
    value.nodes.forEach((node, index) => {
      if (!isRecord(node)) {
        problems.push({ message: `Node ${index} is not an object.`, pointer: `/nodes/${index}` });
        return;
      }
      if (typeof node.name !== 'string' || node.name === '') {
        problems.push({ message: `Node ${index} has no "name".`, pointer: `/nodes/${index}` });
      }
      if (typeof node.type !== 'string' || node.type === '') {
        problems.push({ message: `Node ${index} has no "type".`, pointer: `/nodes/${index}` });
      }
      if (node.parameters !== undefined && !isRecord(node.parameters)) {
        problems.push({ message: `Node ${index} has "parameters" that is not an object.`, pointer: `/nodes/${index}/parameters` });
      }
    });
  }
  if (value.connections !== undefined && !isRecord(value.connections)) {
    problems.push({ message: '"connections" must be an object keyed by source node name.', pointer: '/connections' });
  }
  return problems;
}

/** A trigger starts a workflow, so it is allowed to have no incoming connection. */
export function isTriggerNode(node: N8nNode): boolean {
  const local = localType(node.type).toLowerCase();
  return (
    local.endsWith('trigger') ||
    local === 'webhook' ||
    local === 'start' ||
    local === 'cron' ||
    local === 'interval' ||
    local === 'formtrigger'
  );
}

export function isStickyNote(node: N8nNode): boolean {
  return node.type === NODE_TYPES.stickyNote;
}

/** `n8n-nodes-base.httpRequest` -> `httpRequest`; `@n8n/n8n-nodes-langchain.agent` -> `agent`. */
export function localType(type: string): string {
  const dot = type.lastIndexOf('.');
  return dot === -1 ? type : type.slice(dot + 1);
}

export interface Edge {
  from: string;
  to: string;
  type: string;
  /** Pointer of the edge target inside the workflow, relative to the workflow root. */
  pointer: string;
}

/** Flatten `connections` into edges. Tolerates `null` outputs and missing fields. */
export function edgesOf(connections: N8nConnections | undefined): Edge[] {
  const edges: Edge[] = [];
  if (!isRecord(connections)) return edges;
  for (const [from, byType] of Object.entries(connections)) {
    if (!isRecord(byType)) continue;
    for (const [type, outputs] of Object.entries(byType)) {
      if (!Array.isArray(outputs)) continue;
      outputs.forEach((targets, outputIndex) => {
        if (!Array.isArray(targets)) return;
        targets.forEach((target, targetIndex) => {
          if (isRecord(target) && typeof target.node === 'string') {
            edges.push({
              from,
              to: target.node,
              type,
              pointer: `/connections/${escape(from)}/${escape(type)}/${outputIndex}/${targetIndex}`,
            });
          }
        });
      });
    }
  }
  return edges;
}

function escape(token: string): string {
  return token.replace(/~/g, '~0').replace(/\//g, '~1');
}

/** Visit every string inside a value, with its pointer and the nearest parameter name. */
export function walkStrings(
  value: unknown,
  pointer: string,
  visit: (text: string, pointer: string, key: string | undefined) => void,
  key?: string,
): void {
  if (typeof value === 'string') {
    visit(value, pointer, key);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => walkStrings(item, `${pointer}/${index}`, visit, key));
    return;
  }
  if (!isRecord(value)) return;
  // n8n stores headers, query and body fields as lists of { name, value } pairs. Treat `name` as the key of
  // `value` so "Authorization: Bearer ..." is recognised.
  const pairName = typeof value.name === 'string' && 'value' in value ? value.name : undefined;
  for (const [k, v] of Object.entries(value)) {
    const childKey = k === 'value' && pairName !== undefined ? pairName : k;
    walkStrings(v, `${pointer}/${escape(k)}`, visit, childKey);
  }
}

/** Read a nested parameter, e.g. `getParam(node, 'options', 'timeout')`. */
export function getParam(node: N8nNode, ...path: string[]): unknown {
  let current: unknown = node.parameters;
  for (const segment of path) {
    if (!isRecord(current)) return undefined;
    current = current[segment];
  }
  return current;
}
