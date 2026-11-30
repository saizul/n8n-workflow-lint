import type { LintSummary } from '../types.js';
import { formatGithub } from './github.js';
import { formatJson } from './json.js';
import { formatPretty, type PrettyOptions } from './pretty.js';
import { formatSarif } from './sarif.js';

export const FORMATS = ['pretty', 'json', 'sarif', 'github'] as const;
export type Format = (typeof FORMATS)[number];

export function format(summary: LintSummary, kind: Format, options: PrettyOptions = {}): string {
  switch (kind) {
    case 'json':
      return formatJson(summary);
    case 'sarif':
      return formatSarif(summary);
    case 'github':
      return formatGithub(summary);
    case 'pretty':
      return formatPretty(summary, options);
  }
}

export { formatGithub, formatJson, formatPretty, formatSarif };
