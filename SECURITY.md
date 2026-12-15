# Reporting a security vulnerability

Use [GitHub private vulnerability reporting](https://github.com/kiwinux/BetterTuta-Plugins/security/advisories/new) for a plugin, an unsafe package update, the catalog or a rule that blocks a plugin version. You can also open **Security → Advisories → Report a vulnerability** in this repository.

For a problem in the desktop host or updater, use [BetterTuta’s reporting instructions](https://github.com/kiwinux/BetterTuta/blob/main/SECURITY.md). If the issue crosses both repositories, describe both parts in one private report.

## What to include

- Plugin ID, version, installation source and the affected catalog commit if known.
- BetterTuta and Tuta Desktop versions, operating system and affected settings.
- The expected behavior, observed impact and shortest reproduction using sample data.
- Any redacted evidence or proposed fix that helps isolate the problem.

Keep sensitive details out of public issues, discussions and pull requests. Exclude credentials, private keys, PINs, real mail, session files and unredacted logs from reports.

## If the reporting option is unavailable

Maintainers must enable private vulnerability reporting when this repository is public. If the button is missing, ask for the feature to be enabled without sharing vulnerability details. See [GitHub’s private reporting guide](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/report-privately).

[Catalog security blocks](docs/catalog.md#security-blocks) · [Contributing](CONTRIBUTING.md)
