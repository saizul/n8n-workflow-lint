// Lint workflows from code, e.g. in a script that pulls workflows from the n8n API before a deploy.
// Run after `npm run build`: node examples/lint-programmatically.mjs
import { readFileSync } from 'node:fs';
import { formatPretty, lintText, summarize, validateConfig } from 'n8n-workflow-lint';

const config = validateConfig({
  rules: {
    'no-active-workflow': 'off',
    'max-nodes': ['error', { max: 30 }],
  },
});

const file = 'examples/workflows/needs-work.json';
const result = lintText(readFileSync(file, 'utf8'), { file, config });

for (const finding of result.findings) {
  // Each finding has ruleId, severity, message, node, pointer, line and column.
  if (finding.severity === 'error') console.log(`${finding.ruleId}: ${finding.node ?? '-'}`);
}

process.stdout.write(formatPretty(summarize([result])));
