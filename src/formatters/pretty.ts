import type { Finding, LintSummary, Severity } from '../types.js';

export interface PrettyOptions {
  color?: boolean;
}

const CODES = { red: 31, yellow: 33, cyan: 36, dim: 2, bold: 1, green: 32 } as const;

export function formatPretty(summary: LintSummary, options: PrettyOptions = {}): string {
  const paint = (code: keyof typeof CODES, s: string): string =>
    options.color ? `\u001b[${CODES[code]}m${s}\u001b[0m` : s;
  const sevColor: Record<Severity, keyof typeof CODES> = { error: 'red', warning: 'yellow', info: 'cyan' };
  const lines: string[] = [];
  for (const file of summary.files) {
    if (file.findings.length === 0) continue;
    lines.push(paint('bold', file.file));
    const rows = file.findings.map((f: Finding) => ({
      where: f.line !== undefined ? `${f.line}:${f.column ?? 1}` : '-',
      f,
    }));
    const width = Math.max(...rows.map((r) => r.where.length));
    for (const { where, f } of rows) {
      const wf = f.workflowIndex !== undefined ? ` [workflow ${f.workflowIndex}${f.workflow ? `: ${f.workflow}` : ''}]` : '';
      lines.push(
        `  ${paint('dim', where.padEnd(width))}  ${paint(sevColor[f.severity], f.severity.padEnd(7))}  ${f.message}${wf}  ${paint('dim', f.ruleId)}`,
      );
    }
    lines.push('');
  }
  const total = summary.errorCount + summary.warningCount + summary.infoCount;
  const fileCount = summary.files.filter((f) => !f.skipped).length;
  const workflows = summary.files.reduce((n, f) => n + f.workflows, 0);
  const scanned = `${fileCount} file${fileCount === 1 ? '' : 's'}, ${workflows} workflow${workflows === 1 ? '' : 's'}`;
  if (total === 0) {
    lines.push(paint('green', `No problems found (${scanned}).`));
  } else {
    const text = `${total} problem${total === 1 ? '' : 's'} (${summary.errorCount} error${summary.errorCount === 1 ? '' : 's'}, ${summary.warningCount} warning${summary.warningCount === 1 ? '' : 's'}, ${summary.infoCount} info) in ${scanned}.`;
    lines.push(paint(summary.errorCount > 0 ? 'red' : 'yellow', text));
  }
  return lines.join('\n') + '\n';
}
