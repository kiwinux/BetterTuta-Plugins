# Working on BetterTuta Plugins

These instructions apply to the catalog and every package in this repository.

## Before editing

1. Run `git status -sb` and preserve existing work. Read [Contributing](CONTRIBUTING.md), the [review guidelines](docs/review-guidelines.md) and the affected package’s `README.md` and `plugin.json`.
2. Follow the feature from its entry point to the Tuta module, view or service it changes. Check the [plugin guide](https://github.com/kiwinux/BetterTuta/blob/main/docs/plugin-development.md) and [runtime API](https://github.com/kiwinux/BetterTuta/blob/main/docs/plugin-api.md) before adding a hook.
3. Use an existing plugin with a similar role as a reference. Keep feature logic, settings, dependencies and cleanup in the package. If a shared host capability is missing, describe the gap in BetterTuta before changing the host.

## Implement the package

- Keep the package under `plugins/<id>/`. Match the folder to the manifest ID. Preserve IDs and setting keys across versions. The client downloads every file in that directory. Keep documentation-only images in `screenshots/<id>/` and reuse existing previews where possible.
- Choose the narrowest execution area. Use the renderer for UI, a worker for background client logic and the main process for desktop services. Use `api.call` for named operations across contexts. Send only the data each operation needs.
- Check source paths and symbols in the module catalog. Use `api.modules.wait` for lazy modules. Prefer a reversible function patch. Preserve the receiver, arguments, return value and error behavior. Use a source transform only when the change must happen before module evaluation.
- Start work in `start(api)`. Register listeners, timers, styles and mounted elements through `api.scope`. Release other resources through `api.scope.defer` or `stop()`. After awaiting work, check that the scope is still active before changing the UI.
- Read initial settings before subscribing to changes. Use the panel’s own document, window and scope for custom settings. Choose `live`, `reload` or `restart` according to when the change can take effect safely.

## Interface, language and access

Follow nearby Tuta controls, theme colors, spacing, focus behavior and motion preferences. Store localized metadata directly in the relevant `plugin.json` fields as language-tag maps. Keep runtime strings in the plugin’s locale resources. Follow Tuta’s display language, use English as the fallback and preserve named placeholders across translations.

Write code, comments, documentation and examples in English. Use sample content in screenshots. Keep private mail, account data, private keys and credentials out of logs, settings exports and commits.

Declare each permission and explain its purpose. Document required local software, missing dependencies and any network destinations. State what leaves the device, when and under whose control. Use `"privacy": "none"` only when the developer collects no user data. Keep disclosures consistent with the code. Never download executable code at install time or runtime.

## Verify and prepare a release

1. Use a [separate profile and installation folder](https://github.com/kiwinux/BetterTuta/blob/main/docs/build.md#run-an-isolated-profile). Install the local `plugin.json` during development. Editing the source folder does not update the installed copy.
2. Check activation, cleanup, reactivation and upgrades from the previous version where applicable. Watch for duplicate handlers, lost preferences or changes to other windows. Verify compatibility against **Current Tuta version**. List only versions you checked.
3. For a release, increase the package version, update its guide and regenerate `catalog.json` with `node scripts/build-catalog.mjs`. Regenerate after changes to `blacklist.json` as well. Review the diff, point `--bettertuta-catalog` at the repository root and compare the listing with the manifest. Documentation-only edits leave versions and the catalog unchanged.
4. Submit the package and generated index together. The client uses the commit that last changed the index to download package files. Follow the [catalog procedure](docs/catalog.md#publishing-a-plugin). Report the tested versions, platforms and remaining limits. Use [private reporting](SECURITY.md) for security issues.
