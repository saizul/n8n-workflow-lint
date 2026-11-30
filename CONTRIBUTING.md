# Contributing

Thanks for helping improve n8n-workflow-lint. Bug reports, false-positive reports, new rules, documentation fixes
and pull requests are all welcome, including from first-time contributors.

## Development setup

```bash
git clone https://github.com/saizul/n8n-workflow-lint.git
cd n8n-workflow-lint
npm ci
npm run typecheck
npm run lint
npm test                # or npm run test:coverage
npm run build && npm run test:dist
node dist/esm/bin.js examples/workflows/
```

Node.js 20 or newer is required. You do not need an n8n instance: the tests build workflows in memory and the
examples are plain JSON files.

## Project layout

| Path | Purpose |
| --- | --- |
| `src/rules/*.ts` | The rules, grouped by topic (`secrets`, `nodes`, `structure`, `hygiene`) |
| `src/rules/index.ts` | The rule registry, in documentation order |
| `src/lint.ts` | Parsing, unwrapping arrays, shape checks, running rules, node-notes disable markers |
| `src/json-locations.ts` | JSON pointer to line/column mapping |
| `src/config.ts` | `.n8nlintrc.json` loading, validation, globs and overrides |
| `src/files.ts` | Walking directories and linting files from disk |
| `src/formatters/` | pretty, JSON, SARIF and GitHub Actions output |
| `src/cli.ts`, `src/bin.ts` | The command-line interface (`run()` takes injectable I/O for tests) |
| `src/workflow.ts` | Workflow types helpers, node type names, connection walking |
| `examples/` | Example workflows, config, GitHub Actions workflow and library usage |

## Adding a rule

1. Write the rule in the matching `src/rules/*.ts` file. A rule is `{ id, description, defaultSeverity,
   defaultOptions?, check(ctx) }`, and `check` returns `{ message, node?, pointer? }` reports. Point at the most
   specific value you can, because the pointer becomes the line and column.
2. Register it in `src/rules/index.ts` and add the id to `ALL_RULE_IDS` in `test/helpers.ts`.
3. Add tests with at least one workflow that fails and one that passes. Use `only(ruleId, workflow)` from the
   helpers.
4. Document it in the README rule table and add a `### rule-id` section. The SARIF `helpUri` links to that anchor.
5. Add a line under `[Unreleased]` in `CHANGELOG.md`.

## Ground rules

- **Do not guess n8n internals.** Every node type, parameter name and export field must be traceable to the n8n
  source (`n8n-io/n8n`) or docs. Link the file in your PR. If you cannot confirm something, say so in the README
  under "Verification status".
- **Never print secrets.** Messages show secrets through `redact()` only. Tests must check that the full value is
  absent from the output.
- **No real secrets in the repository.** Build fake tokens from string pieces (see `fake` in `test/helpers.ts`) so
  secret scanners stay quiet, and never paste a real export without scrubbing it.
- **Low false-positive rate matters more than coverage.** A linter people turn off helps nobody. New heuristics
  need tests for the values they must *not* flag.
- **Zero runtime dependencies.** Development dependencies are fine.
- **Tests for every change.** `npm test` must pass on Node 20, 22 and 24.

## Good first issues

These are scoped so you can finish one in an evening. Comment on the issue (or open one) before you start.

1. **`no-python-print` rule.** Report `print(` in the Code node's `pythonCode`, with the same comment handling as
   `no-console-log`.
2. **More default names.** Export a few workflows from a current n8n version and add any default node names that
   `no-default-node-names` misses to `KNOWN_DEFAULT_NAMES`, with tests.
3. **More token formats.** Add a documented prefix (for example GitLab `glpat-`, Hugging Face `hf_`, Airtable
   `pat`) to `TOKEN_PATTERNS`, with a fake token built from pieces and a negative test.
4. **JSON Schema for `.n8nlintrc.json`.** Write `schema/n8nlintrc.schema.json` and reference it from the README so
   editors autocomplete rule ids.
5. **`--fix` for `no-pinned-data`.** Rewrite the file with `pinData: {}`, keeping the original indentation.
6. **`--print-config <file>`.** Print the effective rule settings for a file after overrides.
7. **Summary-only output.** A `--format compact` that prints one line per finding, `file:line:col: severity rule
   message`, for editors and `grep`.
8. **Form Trigger auth.** Check the `n8n-nodes-base.formTrigger` authentication parameter in the n8n source and,
   if it matches the Webhook layout, add it to the default `types` of `webhook-require-auth`.
9. **Windows path test.** Add a CI job on `windows-latest` and fix anything that breaks in path display or globs.
10. **Benchmark.** A script that generates a 500-node workflow and measures lint time, with the number in the
    README.

## Commit messages

Short imperative subject line (`Add no-python-print rule`, `Fix pointer for header secrets`), with details in the
body when needed.

## Releasing (maintainers)

1. Update the version in `package.json` and `src/version.ts`, and move `[Unreleased]` entries in `CHANGELOG.md`.
2. Update the release tarball URLs in the README and `examples/github-actions/`.
3. Tag `vX.Y.Z` and publish a GitHub release. The `Release` workflow tests, builds and attaches the `npm pack`
   tarball to the release.
