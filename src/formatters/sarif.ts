import { CORE_RULES, rules } from '../rules/index.js';
import type { LintSummary, Severity } from '../types.js';
import { VERSION } from '../version.js';

const LEVEL: Record<Severity, 'error' | 'warning' | 'note'> = { error: 'error', warning: 'warning', info: 'note' };
const HELP_BASE = 'https://github.com/saizul/n8n-workflow-lint#';

/** SARIF 2.1.0 log, accepted by GitHub code scanning (github/codeql-action/upload-sarif). */
export function formatSarif(summary: LintSummary): string {
  const descriptors = [
    ...rules.map((r) => ({ id: r.id, description: r.description, level: LEVEL[r.defaultSeverity] })),
    { id: CORE_RULES.parseError.id, description: CORE_RULES.parseError.description, level: 'error' as const },
    { id: CORE_RULES.invalidWorkflow.id, description: CORE_RULES.invalidWorkflow.description, level: 'error' as const },
  ];
  const index = new Map(descriptors.map((d, i) => [d.id, i]));
  const results = summary.files.flatMap((file) =>
    file.findings.map((f) => ({
      ruleId: f.ruleId,
      ruleIndex: index.get(f.ruleId) ?? -1,
      level: LEVEL[f.severity],
      message: { text: f.message },
      locations: [
        {
          physicalLocation: {
            artifactLocation: { uri: encodeURI(f.file.replace(/\\/g, '/')), uriBaseId: '%SRCROOT%' },
            region: { startLine: f.line ?? 1, startColumn: f.column ?? 1 },
          },
          ...(f.node ? { logicalLocations: [{ name: f.node, kind: 'object' }] } : {}),
        },
      ],
      partialFingerprints: {
        'n8nWorkflowLint/v1': [f.ruleId, f.workflow ?? '', f.node ?? '', f.pointer ?? ''].join('|'),
      },
    })),
  );
  const log = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'n8n-workflow-lint',
            version: VERSION,
            semanticVersion: VERSION,
            informationUri: 'https://github.com/saizul/n8n-workflow-lint',
            rules: descriptors.map((d) => ({
              id: d.id,
              name: d.id.replace(/(^|-)([a-z])/g, (_m, _d: string, c: string) => c.toUpperCase()),
              shortDescription: { text: d.description },
              fullDescription: { text: d.description },
              helpUri: HELP_BASE + d.id,
              defaultConfiguration: { level: d.level },
              properties: { tags: ['n8n'] },
            })),
          },
        },
        results,
      },
    ],
  };
  return JSON.stringify(log, null, 2) + '\n';
}
