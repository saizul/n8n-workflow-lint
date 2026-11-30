# Security Policy

## Supported versions

| Version | Supported |
| --- | --- |
| 0.1.x | yes |

## Reporting a vulnerability

Please do **not** open a public issue for security problems.

Report privately through
[GitHub private vulnerability reporting](https://github.com/saizul/n8n-workflow-lint/security/advisories/new).
Include the affected version, a description, steps to reproduce and the impact you expect. You should get a reply
within 7 days. Once a fix is released, the advisory is published with credit to the reporter unless you prefer
otherwise.

Never include real API keys, tokens, passwords or customer data in a report. Replace them with fake values of the
same shape.

## Scope

In scope:

- the linter printing a detected secret in full (in any output format, including SARIF and JSON)
- crafted workflow or config files that make the linter hang (for example catastrophic regular expression
  backtracking), crash with an exit code other than 1 or 2, read files outside the paths it was given, or write
  anywhere except `--output`
- anything that makes the CLI execute code from a workflow file

Out of scope: secrets that the linter fails to detect (please open a normal issue with a fake example, since no
detector is complete), and the security of n8n itself, which you can report to the n8n team.

## If the linter found a real secret

Treat it as leaked if the file was ever committed or shared: revoke and rotate the key at the provider first, then
move it into an n8n credential or environment variable. Removing it from the latest commit does not remove it from
git history.
