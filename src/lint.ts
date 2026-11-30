import { effectiveRules, emptyConfig, type ResolvedConfig } from './config.js';
import { locateJson, parseErrorPosition, positionFor } from './json-locations.js';
import { CORE_RULES, ruleMap } from './rules/index.js';
import type { FileResult, Finding, LintSummary, N8nNode, N8nWorkflow, Severity } from './types.js';
import { isRecord, looksLikeWorkflow, validateWorkflowShape } from './workflow.js';

export interface LintTextOptions {
  /** File name used in findings. Default `<input>`. */
  file?: string;
  /** Path relative to the config base dir, used to match `overrides`. Defaults to `file`. */
  relPath?: string;
  config?: ResolvedConfig;
  /**
   * When true, JSON that does not look like a workflow is skipped (used when walking directories, which can hold
   * other JSON files). When false it is reported as `invalid-workflow`.
   */
  skipNonWorkflow?: boolean;
}

const DISABLE_MARKER = /n8n-?lint-disable(?:[ \t]+([a-z0-9-]+(?:[ \t]*,[ \t]*[a-z0-9-]+)*))?/;

/** Rules turned off for a node with `n8n-lint-disable [rule, ...]` in its notes. `'*'` means all. */
export function disabledRulesForNode(node: N8nNode | undefined): Set<string> {
  const out = new Set<string>();
  if (!node || typeof node.notes !== 'string') return out;
  for (const line of node.notes.split('\n')) {
    const m = DISABLE_MARKER.exec(line);
    if (!m) continue;
    if (!m[1]) out.add('*');
    else m[1].split(',').forEach((id) => out.add(id.trim()));
  }
  return out;
}

/** Unwrap a parsed file into the workflows it holds, with their pointer prefixes. */
export function extractWorkflows(value: unknown): Array<{ workflow: unknown; basePointer: string; index?: number }> | undefined {
  if (Array.isArray(value)) return value.map((workflow, index) => ({ workflow, basePointer: `/${index}`, index }));
  // The n8n public REST API (GET /api/v1/workflows) wraps lists as { data: [...], nextCursor }.
  if (isRecord(value) && Array.isArray(value.data) && !('nodes' in value)) {
    return value.data.map((workflow, index) => ({ workflow, basePointer: `/data/${index}`, index }));
  }
  if (isRecord(value)) return [{ workflow: value, basePointer: '' }];
  return undefined;
}

/** Run the rules on one parsed workflow. Findings have no position; `lintText` adds it. */
export function lintWorkflow(
  workflow: N8nWorkflow,
  options: { config?: ResolvedConfig; relPath?: string; basePointer?: string; file?: string } = {},
): Finding[] {
  const config = options.config ?? emptyConfig();
  const basePointer = options.basePointer ?? '';
  const effective = effectiveRules(config, options.relPath);
  const nodesByName = new Map(workflow.nodes.map((n) => [n.name, n]));
  const normalized: N8nWorkflow = { ...workflow, connections: isRecord(workflow.connections) ? workflow.connections : {} };
  const findings: Finding[] = [];
  for (const [id, { severity, options: ruleOptions }] of effective) {
    if (severity === 'off') continue;
    const rule = ruleMap.get(id)!;
    for (const report of rule.check({ workflow: normalized, basePointer, options: ruleOptions })) {
      if (report.node !== undefined) {
        const disabled = disabledRulesForNode(nodesByName.get(report.node));
        if (disabled.has('*') || disabled.has(id)) continue;
      }
      findings.push({
        ruleId: id,
        severity,
        message: report.message,
        file: options.file ?? '<input>',
        ...(typeof workflow.name === 'string' ? { workflow: workflow.name } : {}),
        ...(report.node !== undefined ? { node: report.node } : {}),
        ...(report.pointer !== undefined ? { pointer: report.pointer } : {}),
      });
    }
  }
  return findings;
}

/** Parse and lint the text of one file. Never throws for bad input: problems become findings. */
export function lintText(text: string, options: LintTextOptions = {}): FileResult {
  const file = options.file ?? '<input>';
  const relPath = options.relPath ?? file;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    const position = parseErrorPosition(text, error);
    return {
      file,
      workflows: 0,
      findings: [
        {
          ruleId: CORE_RULES.parseError.id,
          severity: 'error',
          message: `Invalid JSON: ${(error as Error).message}`,
          file,
          ...(position ? { line: position.line, column: position.column } : {}),
        },
      ],
    };
  }

  const entries = extractWorkflows(value);
  const anyWorkflow = entries?.some((e) => looksLikeWorkflow(e.workflow)) ?? false;
  if (!entries || !anyWorkflow) {
    if (options.skipNonWorkflow) return { file, workflows: 0, findings: [], skipped: 'not an n8n workflow export' };
    if (entries && entries.length === 0) {
      return { file, workflows: 0, findings: [] };
    }
  }

  const locations = locateJson(text);
  const findings: Finding[] = [];
  let workflows = 0;
  const invalid = (message: string, pointer: string, index?: number): void => {
    findings.push({
      ruleId: CORE_RULES.invalidWorkflow.id,
      severity: 'error',
      message,
      file,
      pointer,
      ...(index !== undefined ? { workflowIndex: index } : {}),
    });
  };

  if (!entries) {
    invalid('Expected a workflow object or an array of workflows.', '');
  } else {
    for (const { workflow, basePointer, index } of entries) {
      const problems = validateWorkflowShape(workflow);
      if (problems.length > 0) {
        for (const p of problems) invalid(p.message, basePointer + p.pointer, index);
        continue;
      }
      workflows++;
      for (const f of lintWorkflow(workflow as N8nWorkflow, { config: options.config, relPath, basePointer, file })) {
        findings.push(index !== undefined ? { ...f, workflowIndex: index } : f);
      }
    }
  }

  for (const f of findings) {
    const position = positionFor(locations, f.pointer);
    if (position) {
      f.line = position.line;
      f.column = position.column;
    }
  }
  findings.sort((a, b) => (a.line ?? 0) - (b.line ?? 0) || (a.column ?? 0) - (b.column ?? 0));
  return { file, workflows, findings };
}

export function summarize(files: FileResult[]): LintSummary {
  const count = (s: Severity): number =>
    files.reduce((n, f) => n + f.findings.filter((x) => x.severity === s).length, 0);
  return { files, errorCount: count('error'), warningCount: count('warning'), infoCount: count('info') };
}
