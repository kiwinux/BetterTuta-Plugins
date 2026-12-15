# Plugin review guidelines

Use these checks for new packages and updates in [Browse plugins](../README.md#plugin-gallery). Local installation is a separate user decision. A catalog listing cannot guarantee a plugin’s safety.

## Source and dependencies

- Review the exact code users will install, including entry points, bundled dependencies and helper programs. Include the source and build steps needed to identify any compiled artifact.
- Reject packages that fetch executable scripts, libraries or binaries during installation or at runtime. An external service must have no way to change the executable code of an already reviewed version.
- Identify software users must install separately, its role, how the plugin finds it and what happens if it is missing. [OpenPGP](../plugins/openpgp/README.md#gnupg-configuration) uses a local GnuPG installation.
- Check every file under the package root. Exclude credentials, local profiles, private test messages, signing material and unrelated artifacts.

## Access and consent

Trace data from each entry point to its destination. Compare the code with the manifest’s [permissions and privacy declarations](https://github.com/kiwinux/BetterTuta/blob/main/docs/plugin-development.md#permissions-and-privacy). Explain why the feature needs each operation. Treat main-process and source-transform code as privileged.

For each external request, identify the destination, data, trigger and controls available to the user. Check behavior before consent, after refusal and when the service fails. For example, online recipient key discovery can reveal a Bcc address to a lookup service. Reject undisclosed collection or transmission of mail data.

Check what remains on disk, in logs, in exports and after removal. Never request real mailbox contents or private keys to demonstrate a feature.

## Compatibility and lifecycle

Confirm the package ID, version, entry paths and actual Tuta versions tested. Check that changes preserve drafts, settings and existing UI outside the feature. Verify activation, cleanup, restart and error recovery. Pay attention to listeners, temporary files, spawned programs and behavior in a second window.

Review translated labels, keyboard interaction and theme contrast for visible controls. Include reduced motion when the plugin animates UI.

## Plugin updates and security blocks

Review the diff from the previous published version. Require a new version for code changes and explain new privileges, services or migrations. Verify that the [generated catalog](catalog.md#catalog-entries) describes the package and that the old version can upgrade correctly.

If a published version violates the policy, identify the affected versions and use [security blocks](catalog.md#security-blocks) to publish a reason and a safe next step. Keep exploit details in the [private report](../SECURITY.md). Check both the affected release and the fixed one before recommending an update.

[Submission steps](../CONTRIBUTING.md) · [Catalog](catalog.md)
