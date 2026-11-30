import type { LintSummary } from '../types.js';
import { VERSION } from '../version.js';

export function formatJson(summary: LintSummary): string {
  return (
    JSON.stringify(
      {
        tool: 'n8n-workflow-lint',
        version: VERSION,
        summary: {
          files: summary.files.filter((f) => !f.skipped).length,
          skipped: summary.files.filter((f) => f.skipped).length,
          workflows: summary.files.reduce((n, f) => n + f.workflows, 0),
          errors: summary.errorCount,
          warnings: summary.warningCount,
          infos: summary.infoCount,
        },
        files: summary.files,
      },
      null,
      2,
    ) + '\n'
  );
}
