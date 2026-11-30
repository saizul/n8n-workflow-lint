# n8n-workflow-lint

Lint exported **n8n** workflow JSON before you commit it to git or import it into another instance. It finds
hardcoded API keys, webhooks without authentication, HTTP Request nodes that skip SSL checks, leftover
`console.log`, pinned data, orphan nodes and more.

[![CI](https://github.com/saizul/n8n-workflow-lint/actions/workflows/ci.yml/badge.svg)](https://github.com/saizul/n8n-workflow-lint/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/saizul/n8n-workflow-lint?sort=semver)](https://github.com/saizul/n8n-workflow-lint/releases)
[![License: MIT](https://img.shields.io/github/license/saizul/n8n-workflow-lint)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/saizul/n8n-workflow-lint?style=social)](https://github.com/saizul/n8n-workflow-lint/stargazers)
![node](https://img.shields.io/badge/node-%3E%3D20-brightgreen)
![dependencies](https://img.shields.io/badge/runtime%20dependencies-0-blue)

```text
$ n8n-workflow-lint workflows/
workflows/daily-report.json
  15:21  warning  HTTP Request "HTTP Request1" has no timeout (Options > Timeout).  http-require-timeout
  19:58  error    Hardcoded literal value for "X-API-Key" (repl************) in node "HTTP Request1". Move it to an n8n credential or an environment variable.  no-hardcoded-secrets
  21:48  error    HTTP Request "HTTP Request1" ignores SSL certificate errors.  http-no-ignore-ssl
  31:19  warning  Code node "Code" calls console.log() on line 2.  no-console-log
  40:21  error    Webhook "Run report now" has no authentication. Anyone with the URL can trigger this workflow.  webhook-require-auth
  59:22  warning  Node "HTTP Request1" has pinned data (1 item).  no-pinned-data
  66:13  warning  Workflow is exported as active ("active": true).  no-active-workflow

13 problems (3 errors, 7 warnings, 3 info) in 2 files, 2 workflows.
```

Teams that keep n8n workflows in git (for code review, backups or promotion from staging to production) export
them with the editor's *Download* button or `n8n export:workflow`. Those files often carry things nobody meant to
commit, such as a pasted Bearer token, pinned sample data with customer emails, or a debugging webhook with no
auth. This tool catches them in a pre-commit hook or in CI, and it reports line and column numbers inside the
JSON.

## Contents

- [Features](#features)
- [Install](#install)
- [Quick start](#quick-start)
- [Rules](#rules)
- [CLI reference](#cli-reference)
- [Configuration](#configuration)
- [Output formats](#output-formats)
- [GitHub Actions](#github-actions)
- [Pre-commit hook](#pre-commit-hook)
- [Library API](#library-api)
- [Input files](#input-files)
- [Verification status](#verification-status)
- [FAQ](#faq)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

## Features

- **14 rules** covering secrets, security, structure and export hygiene. Each rule has an id, a default severity
  and options, and each one can be turned off.
- **Secret detection that does not leak.** It knows the formats of GitHub, OpenAI, Anthropic, Stripe, Slack, AWS,
  Google, Telegram and SendGrid keys, JWTs and private keys. It also flags Bearer/Basic headers, passwords in URLs
  and literal values in parameters named like `apiKey` or `Authorization`. n8n expressions such as
  `={{ $env.TOKEN }}` are ignored, and reports show at most 4 characters of a secret.
- **Exact positions.** Every finding has a JSON pointer, a line and a column, so editors, PR annotations and code
  scanning point at the right place.
- **Four output formats:** pretty text, JSON, SARIF 2.1.0 (GitHub code scanning) and GitHub Actions workflow
  commands (inline PR annotations).
- **Reads every export shape:** a single workflow, an array of workflows (`n8n export:workflow --all`), the
  public API list (`{ "data": [...] }`), whole directories, or stdin.
- **Configurable** with `.n8nlintrc.json`: severities, rule options, ignore globs and per-path overrides.
  Individual nodes can opt out with a marker in their notes.
- **CI-friendly exit codes:** 0 clean, 1 lint errors, 2 usage or config errors. `--max-warnings` lets you fail on
  warnings too.
- **Zero runtime dependencies.** Node.js 20 or newer. ESM and CommonJS builds with type declarations.

## Install

The package is not on npm yet. Install the tarball attached to the
[latest GitHub release](https://github.com/saizul/n8n-workflow-lint/releases):

```bash
npm install --save-dev https://github.com/saizul/n8n-workflow-lint/releases/download/v0.1.0/n8n-workflow-lint-0.1.0.tgz
# or globally
npm install --global https://github.com/saizul/n8n-workflow-lint/releases/download/v0.1.0/n8n-workflow-lint-0.1.0.tgz
```

Installing straight from the repository also works. The `prepare` script builds it:

```bash
npm install --save-dev github:saizul/n8n-workflow-lint
```

## Quick start

```bash
# Export your workflows (one file per workflow) and lint them
n8n export:workflow --backup --output=workflows/
npx n8n-workflow-lint workflows/

# A single file, a workflow piped from the n8n API, or JSON output
npx n8n-workflow-lint my-workflow.json
curl -s -H "X-N8N-API-KEY: $N8N_API_KEY" "$N8N_URL/api/v1/workflows/$ID" | npx n8n-workflow-lint -
npx n8n-workflow-lint --format json workflows/ > report.json
```

## Rules

| Rule | Default | What it catches |
| --- | --- | --- |
| [`no-hardcoded-secrets`](#no-hardcoded-secrets) | error | API keys, tokens, Bearer/Basic headers, passwords in URLs |
| [`webhook-require-auth`](#webhook-require-auth) | error | Webhook nodes with Authentication set to None |
| [`http-no-ignore-ssl`](#http-no-ignore-ssl) | error | HTTP Request nodes with *Ignore SSL Issues* on |
| [`http-require-timeout`](#http-require-timeout) | warning | HTTP Request nodes without an explicit timeout |
| [`no-console-log`](#no-console-log) | warning | `console.log` / `console.debug` in Code and Function nodes |
| [`no-disabled-nodes`](#no-disabled-nodes) | warning | Disabled nodes left in the workflow |
| [`no-orphan-nodes`](#no-orphan-nodes) | warning | Nodes with no connection in or out |
| [`no-duplicate-node-names`](#no-duplicate-node-names) | error | Two nodes with the same name |
| [`no-dangling-connections`](#no-dangling-connections) | error | Connections to or from nodes that do not exist |
| [`require-error-workflow`](#require-error-workflow) | warning | Triggered workflows without `settings.errorWorkflow` |
| [`no-default-node-names`](#no-default-node-names) | info | Names like `HTTP Request1`, `Code`, `Edit Fields` |
| [`no-pinned-data`](#no-pinned-data) | warning | `pinData` left in the export |
| [`no-active-workflow`](#no-active-workflow) | warning | `"active": true` in the export |
| [`max-nodes`](#max-nodes) | warning | Workflows with more than 60 nodes |

Two more ids are reported by the engine and cannot be turned off: [`parse-error`](#parse-error) and
[`invalid-workflow`](#invalid-workflow).

### no-hardcoded-secrets

Walks every string in every node's `parameters`, including Code node source and the `{ name, value }` lists that
the HTTP Request node uses for headers, query and body. It reports:

- known token formats: GitHub (`ghp_`, `gho_`, `ghs_`, `ghu_`, `ghr_`, `github_pat_`), OpenAI (`sk-`, `sk-proj-`),
  Anthropic (`sk-ant-`), Stripe (`sk_live_`, `sk_test_`, `rk_...`), Slack tokens and incoming-webhook URLs, AWS
  access key ids, Google API keys, Telegram bot tokens, SendGrid keys, JWTs and PEM private keys
- `Bearer ...`, `Basic ...` and `Token ...` credentials
- passwords in URLs such as `postgres://user:pass@host`
- literal values (8+ characters, no spaces) in parameters or headers whose name contains `apiKey`, `secret`,
  `token`, `password`, `authorization`, `accessKey` or `privateKey`

It skips expressions (`={{ $env.API_KEY }}`, `{{ $credentials... }}`), placeholders (`YOUR_API_KEY`, `<token>`,
`xxxx`) and the node `credentials` block, which only holds `{ id, name }` references to n8n's encrypted
credential store.

Options: `minLength` (8), `checkKeyNames` (true), `allow` (list of regular expressions; matching values are
ignored, for example publishable keys).

```json
{ "rules": { "no-hardcoded-secrets": ["error", { "allow": ["^pk_(test|live)_"] }] } }
```

### webhook-require-auth

`n8n-nodes-base.webhook` nodes whose `authentication` parameter is missing (the n8n default is `none`) or set to
`none`. Basic Auth, Header Auth, JWT Auth and n8n user auth all pass. Disabled webhooks are skipped.

Options: `types` (node types to check, default `["n8n-nodes-base.webhook"]`).

### http-no-ignore-ssl

HTTP Request nodes with `options.allowUnauthorizedCerts: true` (node version 3 and later) or a top-level
`allowUnauthorizedCerts: true` (versions 1 and 2).

### http-require-timeout

HTTP Request nodes without `options.timeout`. If no timeout is set, the n8n HTTP Request node waits up to 300 000 ms
(5 minutes). Options: `max` (milliseconds; when set, timeouts above it are reported too).

### no-console-log

`console.log(` and `console.debug(` in `jsCode` (Code node) and `functionCode` (legacy Function and Function Item
nodes). Calls after `//` or on `*` comment lines are skipped. Options: `methods` (default `["log", "debug"]`).

### no-disabled-nodes

Nodes with `"disabled": true`.

### no-orphan-nodes

Nodes that appear in no connection at all, neither as source nor as target. All connection types count, so AI
sub-nodes connected through `ai_languageModel`, `ai_tool` and similar types are fine. Sticky notes and
single-node workflows are skipped.

### no-duplicate-node-names

n8n connections refer to nodes by name, so two nodes with the same name make the graph ambiguous. This usually
happens when JSON is edited by hand or merged.

### no-dangling-connections

Connection sources or targets that are not the name of any node, typically after a rename or a bad merge.

### require-error-workflow

Workflows with an automatic trigger (schedule, webhook, app trigger) whose `settings.errorWorkflow` is empty. Without
an error workflow, nobody is alerted when a production execution fails. Workflows that only have a manual trigger
or an *Execute Workflow Trigger* (sub-workflows) are skipped. Options: `onlyWithTriggers` (true).

### no-default-node-names

Node names that are just the node type, optionally followed by a number (`HTTP Request1`, `Code`, `Google Sheets2`,
`Schedule Trigger`), plus a short list of known defaults that differ from the type name (`Edit Fields`, `AI Agent`,
`Loop Over Items`, `When clicking 'Execute workflow'`...). The rule is on by default with severity `info`, so it
shows up in reports but never fails a build. Options: `ignoreTriggers` (false), `extraNames` (more names to treat as defaults).

### no-pinned-data

Entries in `pinData` with one or more items. Pinned data replaces real output in manual runs and is often a copy
of production data.

### no-active-workflow

`"active": true` in the export, or a non-empty `activeVersionId` (newer n8n versions mark the published version
there and deprecate `active`). An active workflow's triggers start running as soon as someone imports it into
another instance and activates it. Export inactive copies and activate them on purpose.

### max-nodes

More than `max` nodes (default 60, sticky notes not counted). Large workflows are hard to review. Move parts into
sub-workflows.

### parse-error

The file is not valid JSON. The finding includes the line and column of the syntax error.

### invalid-workflow

The JSON parsed but is not a usable workflow: no `nodes` array, a node without `name` or `type`, `connections`
that is not an object. Rules are skipped for that workflow.

## CLI reference

```text
Usage: n8n-workflow-lint [options] <file|dir|->...

  -f, --format <name>      Output format: pretty (default), json, sarif, github
  -o, --output <file>      Write the report to a file instead of stdout
  -c, --config <file>      Use this config file instead of searching for .n8nlintrc.json
      --no-config          Ignore any .n8nlintrc.json
  -r, --rule <id=level>    Override a rule severity (error, warning, info, off). Repeatable
      --max-warnings <n>   Exit with code 1 when there are more than n warnings
  -q, --quiet              Report errors only
      --color / --no-color Force or disable colors in pretty output
      --list-rules         Print the available rules and exit
  -h, --help               Show this help
  -v, --version            Show the version
```

Directories are searched recursively for `*.json`. `node_modules`, `.git`, `dist`, `coverage` and `.n8n` are
skipped, as are `package.json`, `package-lock.json` and `.n8nlintrc*`. JSON files found in a directory that do not
look like workflows are skipped silently. A file you name explicitly must be a workflow.

| Exit code | Meaning |
| --- | --- |
| 0 | No errors (warnings and info allowed, unless `--max-warnings` is exceeded) |
| 1 | At least one error, or more warnings than `--max-warnings` |
| 2 | Usage error, invalid config, missing or unreadable path, or no workflow files found |

Colors are used when stdout is a TTY. `NO_COLOR` turns them off, and `FORCE_COLOR` or `--color` forces them on.

## Configuration

The CLI looks for `.n8nlintrc.json` in the current directory and its parents. You can also pass `--config`.

```json
{
  "rules": {
    "no-hardcoded-secrets": ["error", { "allow": ["^pk_test_"] }],
    "http-require-timeout": ["warning", { "max": 60000 }],
    "no-default-node-names": ["warning", { "ignoreTriggers": true }],
    "max-nodes": ["warning", { "max": 40 }],
    "no-active-workflow": "error"
  },
  "ignore": ["drafts/**", "**/*.backup.json"],
  "overrides": [
    { "files": ["templates/**"], "rules": { "require-error-workflow": "off" } }
  ]
}
```

- `rules`: `"error" | "warning" | "info" | "off"`, or `[severity, options]`. Options are merged over the rule
  defaults.
- `ignore`: globs (`*`, `**`, `?`, `{a,b}`) relative to the config file. A pattern without `/` matches a file name
  anywhere, and a trailing `/` matches a whole directory.
- `overrides`: rule settings for files that match `files` globs, applied in order after `rules`.

Unknown keys, unknown rule ids and bad severities are errors (exit code 2), so typos do not silently disable a
rule.

### Disabling rules for one node

You cannot put comments in JSON, but every n8n node has a **Notes** field (node settings). Put a marker there:

```text
n8n-lint-disable no-console-log, http-require-timeout
```

`n8n-lint-disable` on its own disables every rule for that node. Workflow-level findings (active, error workflow,
max nodes) are not affected.

## Output formats

- `pretty` (default): grouped by file, `line:column severity message rule-id`, with a summary line.
- `json`: `{ tool, version, summary: { files, skipped, workflows, errors, warnings, infos }, files: [...] }`. Each
  finding has `ruleId`, `severity`, `message`, `file`, `line`, `column`, `pointer` (RFC 6901 JSON pointer) and,
  when relevant, `node`, `workflow` and `workflowIndex`.
- `sarif`: SARIF 2.1.0 for GitHub code scanning. Severities map to `error`, `warning` and `note`, and paths are
  relative to the working directory (run from the repository root).
- `github`: `::error file=...,line=...,col=...,title=...::message` workflow commands, which GitHub Actions shows as
  annotations on the pull request diff. `info` becomes `::notice`.

## GitHub Actions

Annotations on pull requests:

```yaml
name: n8n workflow lint
on:
  pull_request:
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - run: npm install --global https://github.com/saizul/n8n-workflow-lint/releases/download/v0.1.0/n8n-workflow-lint-0.1.0.tgz
      - run: n8n-workflow-lint --format github workflows/
```

Code scanning alerts (the *Security* tab), with SARIF:

```yaml
  code-scanning:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      security-events: write
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - run: npm install --global https://github.com/saizul/n8n-workflow-lint/releases/download/v0.1.0/n8n-workflow-lint-0.1.0.tgz
      - run: n8n-workflow-lint --format sarif --output n8n-lint.sarif workflows/
        continue-on-error: true
      - uses: github/codeql-action/upload-sarif@v4
        with:
          sarif_file: n8n-lint.sarif
          category: n8n-workflow-lint
```

Both jobs are in [`examples/github-actions/n8n-lint.yml`](examples/github-actions/n8n-lint.yml). Code scanning on
private repositories needs GitHub Advanced Security.

## Pre-commit hook

With plain git (`.git/hooks/pre-commit`, made executable):

```bash
#!/bin/sh
files=$(git diff --cached --name-only --diff-filter=ACM -- 'workflows/*.json')
[ -z "$files" ] && exit 0
npx --no-install n8n-workflow-lint $files
```

With [pre-commit](https://pre-commit.com/), as a local hook:

```yaml
repos:
  - repo: local
    hooks:
      - id: n8n-workflow-lint
        name: n8n-workflow-lint
        entry: npx --no-install n8n-workflow-lint
        language: system
        files: ^workflows/.*\.json$
```

## Library API

```ts
import { lintText, lintFiles, validateConfig, formatSarif, summarize } from 'n8n-workflow-lint';

// One file's text. Never throws for bad input: problems become findings.
const result = lintText(json, { file: 'workflows/orders.json' });
for (const f of result.findings) console.log(f.severity, f.ruleId, f.line, f.message);

// Files and directories from disk, with a config.
const config = validateConfig({ rules: { 'max-nodes': ['error', { max: 30 }] } });
const summary = lintFiles(['workflows'], { config });
if (summary.errorCount > 0) process.exitCode = 1;

// Any output format.
const sarif = formatSarif(summarize([result]));
```

Other exports: `lintWorkflow` (an already-parsed workflow object), `rules`, `ruleMap`, `loadConfigFile`,
`findConfigFile`, `effectiveRules`, `format`, `formatPretty`, `formatJson`, `formatGithub`, `findSecret`,
`redact`, `locateJson`, `run` (the CLI, with injectable I/O), and the types `Finding`, `Rule`, `N8nWorkflow`,
`LintSummary` and others. See [`examples/lint-programmatically.mjs`](examples/lint-programmatically.mjs).

## Input files

The linter reads the fields it needs and ignores the rest (`meta`, `tags`, `versionId`, `staticData`...):

```json
{
  "name": "Sync new leads",
  "nodes": [
    { "id": "...", "name": "Receive lead", "type": "n8n-nodes-base.webhook", "typeVersion": 2,
      "position": [0, 0], "parameters": { "path": "new-lead", "authentication": "headerAuth" },
      "credentials": { "httpHeaderAuth": { "id": "...", "name": "Lead form header" } } }
  ],
  "connections": {
    "Receive lead": { "main": [[{ "node": "Normalise email", "type": "main", "index": 0 }]] }
  },
  "settings": { "executionOrder": "v1", "errorWorkflow": "..." },
  "pinData": {},
  "active": false
}
```

Accepted file contents: one workflow object, an array of workflow objects (`n8n export:workflow --all` without
`--separate`), or `{ "data": [ ... ] }` from the public REST API. See
[`examples/workflows/`](examples/workflows/) for a clean and a problematic example.

## Verification status

What was checked against the n8n source (the `n8n-io/n8n` repository, `master` branch, November 2026):

- The workflow and node shapes: `INode` (`name`, `type`, `typeVersion`, `position`, `disabled`, `notes`,
  `parameters`, `credentials` as `{ id, name }`), `IConnection` (`{ node, type, index }`), `IConnections` (keyed by
  source node name, then connection type, then output index, with `null` allowed for empty outputs),
  `IWorkflowSettings.errorWorkflow`, `IPinData` and the `NodeConnectionTypes` list (`main`, `ai_*`), all in
  `packages/workflow/src/interfaces.ts`.
- The public API list response `GET /api/v1/workflows` is `{ "data": [...], "nextCursor": ... }`
  (`packages/cli/src/public-api/v1/handlers/workflows/spec/paths/getWorkflows.generated.yml`).
- `n8n export:workflow` writes an array of workflows by default and one object per file with `--separate` or
  `--backup` (`packages/cli/src/commands/export/workflow.ts`).
- The Webhook node `authentication` options `basicAuth`, `headerAuth`, `jwtAuth` and `none` (default `none`), plus
  the n8n user OAuth mode (`packages/nodes-base/nodes/Webhook/description.ts`).
- The HTTP Request node: `allowUnauthorizedCerts` under `options` in V3 and at the top level in V1, `options.timeout`,
  and the 300 000 ms fallback when no timeout is set (`HttpRequest/V3/HttpRequestV3.node.ts`, `V1/HttpRequestV1.node.ts`).
- The Code node `jsCode` / `pythonCode` parameters, the Function and Function Item nodes' `functionCode`, and the
  type names `n8n-nodes-base.webhook`, `httpRequest`, `code`, `function`, `functionItem`, `stickyNote` and
  `manualTrigger`.

Not verified, or heuristic:

- **HTTP Request V2** was not checked separately. The linter looks for `allowUnauthorizedCerts` in both places, so
  either layout is caught.
- **Default node names.** The list in `no-default-node-names` comes from how the n8n editor names new nodes (the
  node's default name plus a number for duplicates). Default names that are neither in the list nor derived from
  the type name are not reported. Use `extraNames` to add them.
- **Trigger detection** is by type name (`*Trigger`, `webhook`, the legacy `cron`, `interval` and `start`). It is
  not taken from node metadata, because the export does not contain it.
- **Secret patterns** follow the providers' publicly documented prefixes. No secret detector is complete, so treat
  this rule as a safety net and keep using n8n credentials.
- `activeVersionId` comes from `IWorkflowBase` and the public API spec, which marks `active` as deprecated. Whether
  editor downloads include `activeVersionId` was not checked against a live instance.
- The tool was tested against exports shaped like the ones above, not against every n8n version. Please
  [open an issue](https://github.com/saizul/n8n-workflow-lint/issues) with a redacted export if something is
  misread.

## FAQ

**Does it send my workflows anywhere?** No. It reads files locally and makes no network requests.

**Does it change my files?** No. It only reports. Fixing is up to you (see the roadmap for `--fix`).

**Why is my Webhook reported when the workflow is never activated?** The export can still be imported and
activated elsewhere. If the webhook is meant to be public, put `n8n-lint-disable webhook-require-auth` in its notes
so reviewers can see that the choice was deliberate.

**A value is flagged as a secret but it is public (a publishable key, a test id).** Add a regular expression to
`allow` for `no-hardcoded-secrets`, or move the value into an environment variable anyway.

**Can I lint workflows straight from my n8n instance?** Yes. Fetch them with the public API and pipe them in:
`curl -s -H "X-N8N-API-KEY: $KEY" "$URL/api/v1/workflows" | n8n-workflow-lint -`. Keep the API key in an
environment variable. The linter never needs it.

**Does it work with n8n Cloud exports?** Yes. Exports from the editor have the same shape on Cloud and
self-hosted.

## Roadmap

Ideas that are open for contributors (see [CONTRIBUTING.md](CONTRIBUTING.md#good-first-issues)):

- `--fix` for safe fixes: drop `pinData`, set `active` to false, remove disabled nodes
- `no-python-print` for `print()` in Python Code nodes
- `no-unused-credentials`: credential references on nodes whose `authentication` does not use them
- `no-hardcoded-urls`: base URLs that should come from `$vars` or environment variables
- a published npm package and a ready-made GitHub Action (`uses: saizul/n8n-workflow-lint@v1`)
- a JSON Schema for `.n8nlintrc.json` for editor autocompletion
- plugin rules loaded from a local module

## Contributing

Bug reports, false-positive reports, new rules and documentation fixes are welcome, including from first-time
contributors. Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup and the list of good first issues, and please
follow the [Code of Conduct](CODE_OF_CONDUCT.md). Security problems go through
[private reporting](SECURITY.md).

## License

[MIT](LICENSE) (c) Saizul Amin
