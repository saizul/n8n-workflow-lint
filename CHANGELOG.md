# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-11-30

### Added

- `n8n-workflow-lint` CLI for single workflows, arrays of workflows (`n8n export:workflow --all`), the public API
  list shape (`{ data: [...] }`), directories and stdin.
- 14 rules: `no-hardcoded-secrets`, `webhook-require-auth`, `http-no-ignore-ssl`, `http-require-timeout`,
  `no-console-log`, `no-disabled-nodes`, `no-orphan-nodes`, `no-duplicate-node-names`, `no-dangling-connections`,
  `require-error-workflow`, `no-default-node-names`, `no-pinned-data`, `no-active-workflow` and `max-nodes`.
- Secret detection for well-known token formats, Bearer/Basic headers, passwords in URLs and sensitive parameter
  names, with redacted output.
- Line and column for every finding through a JSON pointer to position map.
- Output formats: pretty, JSON, SARIF 2.1.0 and GitHub Actions workflow commands.
- `.n8nlintrc.json` with severities, rule options, ignore globs and per-path overrides; `--rule`, `--max-warnings`,
  `--quiet`, `--output`, `--list-rules`.
- `n8n-lint-disable [rules]` markers in node notes.
- Exit codes 0 (clean), 1 (errors or too many warnings) and 2 (usage or config problems).
- Library API (`lintText`, `lintWorkflow`, `lintFiles`, formatters, rules) with ESM and CommonJS builds and type
  declarations; zero runtime dependencies.

[Unreleased]: https://github.com/saizul/n8n-workflow-lint/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/saizul/n8n-workflow-lint/releases/tag/v0.1.0
