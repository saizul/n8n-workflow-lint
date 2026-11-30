/**
 * Shapes of an exported n8n workflow, limited to the fields the linter reads.
 *
 * Source: `INode`, `IConnection`, `IConnections`, `IWorkflowSettings` and `IWorkflowBase` in
 * `packages/workflow/src/interfaces.ts` of the n8n repository. Exports carry more fields (`meta`, `tags`,
 * `versionId`, ...); they are kept in the index signature and ignored.
 */

export interface N8nCredentialRef {
  id?: string | null;
  name?: string;
}

export interface N8nNode {
  id?: string;
  name: string;
  type: string;
  typeVersion?: number;
  position?: [number, number];
  disabled?: boolean;
  notes?: string;
  parameters?: Record<string, unknown>;
  credentials?: Record<string, N8nCredentialRef>;
  webhookId?: string;
  [key: string]: unknown;
}

/** One edge target: `{ node, type, index }`. */
export interface N8nConnection {
  node: string;
  type?: string;
  index?: number;
}

/**
 * `connections[sourceNodeName][connectionType][outputIndex]` is a list of targets (or `null` for an
 * output without connections).
 */
export type N8nConnections = Record<string, Record<string, Array<N8nConnection[] | null>>>;

export interface N8nWorkflowSettings {
  errorWorkflow?: string;
  executionTimeout?: number;
  timezone?: string;
  [key: string]: unknown;
}

export interface N8nWorkflow {
  id?: string;
  name?: string;
  active?: boolean;
  nodes: N8nNode[];
  connections: N8nConnections;
  settings?: N8nWorkflowSettings;
  pinData?: Record<string, unknown>;
  [key: string]: unknown;
}

export type Severity = 'error' | 'warning' | 'info';
export type SeverityOrOff = Severity | 'off';

export interface Position {
  line: number;
  column: number;
}

export interface Finding {
  ruleId: string;
  severity: Severity;
  message: string;
  /** File the workflow came from, as given to the linter (or `<stdin>` / `<input>`). */
  file: string;
  /** Workflow name, when the export has one. */
  workflow?: string;
  /** Index of the workflow inside a file that holds an array of workflows. */
  workflowIndex?: number;
  /** Node name, when the finding is about a single node. */
  node?: string;
  /** JSON pointer (RFC 6901) of the offending value inside the file. */
  pointer?: string;
  /** 1-based line and column of `pointer` in the file, when known. */
  line?: number;
  column?: number;
}

/** What a rule reports. The engine fills in severity, file and position. */
export interface RuleReport {
  message: string;
  node?: string;
  pointer?: string;
}

export type RuleOptions = Record<string, unknown>;

export interface RuleContext {
  workflow: N8nWorkflow;
  /** Pointer prefix of this workflow inside its file: `''` for a single workflow, `/3` for the 4th in an array. */
  basePointer: string;
  options: RuleOptions;
}

export interface Rule {
  id: string;
  description: string;
  defaultSeverity: Severity;
  /** Default option values, documented in the README. */
  defaultOptions?: RuleOptions;
  check(ctx: RuleContext): RuleReport[];
}

export type RuleSetting = SeverityOrOff | [SeverityOrOff] | [SeverityOrOff, RuleOptions];

export interface LintConfig {
  rules?: Record<string, RuleSetting>;
  /** Glob patterns (relative to the config file or cwd) of files to skip when walking directories. */
  ignore?: string[];
  /** Different rule settings for files matching `files` globs. */
  overrides?: Array<{ files: string[]; rules?: Record<string, RuleSetting> }>;
}

export interface FileResult {
  file: string;
  /** Number of workflows found in the file. */
  workflows: number;
  findings: Finding[];
  /** Set when a JSON file in a scanned directory did not look like an n8n workflow and was skipped. */
  skipped?: string;
}

export interface LintSummary {
  files: FileResult[];
  errorCount: number;
  warningCount: number;
  infoCount: number;
}
