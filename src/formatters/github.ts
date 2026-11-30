import type { LintSummary, Severity } from '../types.js';

/** Escaping rules for workflow commands, from the GitHub Actions toolkit (`@actions/core` command.ts). */
export function escapeData(s: string): string {
  return s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

export function escapeProperty(s: string): string {
  return escapeData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');
}

const COMMAND: Record<Severity, string> = { error: 'error', warning: 'warning', info: 'notice' };

/** `::error file=...,line=...,col=...,title=...::message` lines that GitHub shows as PR annotations. */
export function formatGithub(summary: LintSummary): string {
  const lines: string[] = [];
  for (const file of summary.files) {
    for (const f of file.findings) {
      const props = [`file=${escapeProperty(f.file)}`];
      if (f.line !== undefined) props.push(`line=${f.line}`);
      if (f.column !== undefined) props.push(`col=${f.column}`);
      props.push(`title=${escapeProperty(`n8n-workflow-lint (${f.ruleId})`)}`);
      lines.push(`::${COMMAND[f.severity]} ${props.join(',')}::${escapeData(f.message)}`);
    }
  }
  const total = summary.errorCount + summary.warningCount + summary.infoCount;
  lines.push(
    total === 0
      ? 'n8n-workflow-lint: no problems found.'
      : `n8n-workflow-lint: ${summary.errorCount} error(s), ${summary.warningCount} warning(s), ${summary.infoCount} info.`,
  );
  return lines.join('\n') + '\n';
}
