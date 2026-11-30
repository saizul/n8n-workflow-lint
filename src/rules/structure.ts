import type { Rule, RuleReport } from '../types.js';
import { edgesOf, isStickyNote } from '../workflow.js';

export const noDisabledNodes: Rule = {
  id: 'no-disabled-nodes',
  description: 'Disabled nodes are usually leftovers from debugging. Delete them or re-enable them.',
  defaultSeverity: 'warning',
  check({ workflow, basePointer }) {
    const reports: RuleReport[] = [];
    workflow.nodes.forEach((node, index) => {
      if (node.disabled === true) {
        reports.push({
          node: node.name,
          pointer: `${basePointer}/nodes/${index}/disabled`,
          message: `Node "${node.name}" is disabled.`,
        });
      }
    });
    return reports;
  },
};

export const noOrphanNodes: Rule = {
  id: 'no-orphan-nodes',
  description: 'Every node (except sticky notes) should be connected to at least one other node.',
  defaultSeverity: 'warning',
  check({ workflow, basePointer }) {
    const real = workflow.nodes.filter((n) => !isStickyNote(n));
    if (real.length <= 1) return [];
    const connected = new Set<string>();
    for (const edge of edgesOf(workflow.connections)) {
      connected.add(edge.from);
      connected.add(edge.to);
    }
    const reports: RuleReport[] = [];
    workflow.nodes.forEach((node, index) => {
      if (isStickyNote(node) || connected.has(node.name)) return;
      reports.push({
        node: node.name,
        pointer: `${basePointer}/nodes/${index}`,
        message: `Node "${node.name}" is not connected to any other node.`,
      });
    });
    return reports;
  },
};

export const noDuplicateNodeNames: Rule = {
  id: 'no-duplicate-node-names',
  description: 'Connections refer to nodes by name, so node names must be unique within a workflow.',
  defaultSeverity: 'error',
  check({ workflow, basePointer }) {
    const seen = new Map<string, number>();
    const reports: RuleReport[] = [];
    workflow.nodes.forEach((node, index) => {
      const first = seen.get(node.name);
      if (first === undefined) {
        seen.set(node.name, index);
        return;
      }
      reports.push({
        node: node.name,
        pointer: `${basePointer}/nodes/${index}/name`,
        message: `Node name "${node.name}" is used more than once (first at nodes[${first}]).`,
      });
    });
    return reports;
  },
};

export const noDanglingConnections: Rule = {
  id: 'no-dangling-connections',
  description: 'Connections must only reference nodes that exist in the workflow.',
  defaultSeverity: 'error',
  check({ workflow, basePointer }) {
    const names = new Set(workflow.nodes.map((n) => n.name));
    const reports: RuleReport[] = [];
    const reportedSources = new Set<string>();
    for (const edge of edgesOf(workflow.connections)) {
      if (!names.has(edge.from) && !reportedSources.has(edge.from)) {
        reportedSources.add(edge.from);
        reports.push({
          pointer: `${basePointer}${edge.pointer.split('/').slice(0, 3).join('/')}`,
          message: `Connections list a source node "${edge.from}" that does not exist.`,
        });
      }
      if (!names.has(edge.to)) {
        reports.push({
          pointer: `${basePointer}${edge.pointer}`,
          message: `Connection from "${edge.from}" points to missing node "${edge.to}".`,
        });
      }
    }
    return reports;
  },
};

export const maxNodes: Rule = {
  id: 'max-nodes',
  description: 'Very large workflows are hard to review and debug. Split them into sub-workflows.',
  defaultSeverity: 'warning',
  defaultOptions: { max: 60 },
  check({ workflow, basePointer, options }) {
    const max = typeof options.max === 'number' ? options.max : 60;
    const count = workflow.nodes.filter((n) => !isStickyNote(n)).length;
    if (count <= max) return [];
    return [
      {
        pointer: `${basePointer}/nodes`,
        message: `Workflow has ${count} nodes (limit ${max}). Consider moving parts into sub-workflows (Execute Workflow node).`,
      },
    ];
  },
};
