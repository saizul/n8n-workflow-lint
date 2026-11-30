import type { Rule, RuleReport } from '../types.js';
import { NODE_TYPES, isRecord, isTriggerNode, localType } from '../workflow.js';

export const noPinnedData: Rule = {
  id: 'no-pinned-data',
  description:
    'Pinned data replaces real node output in manual runs and often contains copies of production data. Unpin before exporting.',
  defaultSeverity: 'warning',
  check({ workflow, basePointer }) {
    if (!isRecord(workflow.pinData)) return [];
    const reports: RuleReport[] = [];
    for (const [nodeName, data] of Object.entries(workflow.pinData)) {
      if (Array.isArray(data) && data.length === 0) continue;
      reports.push({
        node: nodeName,
        pointer: `${basePointer}/pinData/${nodeName.replace(/~/g, '~0').replace(/\//g, '~1')}`,
        message: `Node "${nodeName}" has pinned data${Array.isArray(data) ? ` (${data.length} item${data.length === 1 ? '' : 's'})` : ''}.`,
      });
    }
    return reports;
  },
};

export const noActiveWorkflow: Rule = {
  id: 'no-active-workflow',
  description:
    'Exports marked "active": true start running (triggers, webhooks, schedules) as soon as they are imported and activated on another instance.',
  defaultSeverity: 'warning',
  check({ workflow, basePointer }) {
    if (workflow.active === true) {
      return [{ pointer: `${basePointer}/active`, message: 'Workflow is exported as active ("active": true).' }];
    }
    // Newer n8n versions track the published version in `activeVersionId` and deprecate `active`.
    if (typeof workflow.activeVersionId === 'string' && workflow.activeVersionId !== '') {
      return [
        {
          pointer: `${basePointer}/activeVersionId`,
          message: 'Workflow is exported as active ("activeVersionId" is set).',
        },
      ];
    }
    return [];
  },
};

export const requireErrorWorkflow: Rule = {
  id: 'require-error-workflow',
  description: 'Set an error workflow (Workflow settings > Error workflow) so failed production executions alert someone.',
  defaultSeverity: 'warning',
  defaultOptions: { onlyWithTriggers: true },
  check({ workflow, basePointer, options }) {
    const onlyWithTriggers = options.onlyWithTriggers !== false;
    if (onlyWithTriggers) {
      const hasAutoTrigger = workflow.nodes.some(
        (n) =>
          isTriggerNode(n) &&
          n.type !== NODE_TYPES.manualTrigger &&
          localType(n.type) !== 'executeWorkflowTrigger' &&
          n.disabled !== true,
      );
      if (!hasAutoTrigger) return [];
    }
    const errorWorkflow = isRecord(workflow.settings) ? workflow.settings.errorWorkflow : undefined;
    if (typeof errorWorkflow === 'string' && errorWorkflow.trim() !== '' && errorWorkflow !== 'DEFAULT') return [];
    return [
      {
        pointer: isRecord(workflow.settings) ? `${basePointer}/settings` : basePointer,
        message: 'Workflow has no error workflow (settings.errorWorkflow is not set).',
      },
    ];
  },
};

/** Default names that do not follow from the node type name. */
const KNOWN_DEFAULT_NAMES = [
  'Edit Fields',
  'Edit Fields (Set)',
  'AI Agent',
  'Basic LLM Chain',
  'OpenAI Chat Model',
  'Loop Over Items',
  'No Operation, do nothing',
  'Send Email',
  'When clicking ‘Execute workflow’',
  'When clicking ‘Test workflow’',
  "When clicking 'Execute workflow'",
  "When clicking 'Test workflow'",
  'On clicking \'execute\'',
  'When chat message received',
  'Sticky Note',
];

const normalize = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export const noDefaultNodeNames: Rule = {
  id: 'no-default-node-names',
  description: 'Rename nodes like "HTTP Request1" or "Code" so the canvas, logs and error messages say what each step does.',
  defaultSeverity: 'info',
  defaultOptions: { ignoreTriggers: false, extraNames: [] },
  check({ workflow, basePointer, options }) {
    const ignoreTriggers = options.ignoreTriggers === true;
    const extra = Array.isArray(options.extraNames)
      ? options.extraNames.filter((n): n is string => typeof n === 'string')
      : [];
    const known = new Set([...KNOWN_DEFAULT_NAMES, ...extra].map(normalize));
    const reports: RuleReport[] = [];
    workflow.nodes.forEach((node, index) => {
      if (node.type === NODE_TYPES.stickyNote) return;
      if (ignoreTriggers && isTriggerNode(node)) return;
      const base = normalize(node.name.replace(/\s*\d+$/, ''));
      if (base === '') return;
      if (base === normalize(localType(node.type)) || known.has(base)) {
        reports.push({
          node: node.name,
          pointer: `${basePointer}/nodes/${index}/name`,
          message: `Node "${node.name}" still has its default name. Give it a name that says what it does.`,
        });
      }
    });
    return reports;
  },
};
