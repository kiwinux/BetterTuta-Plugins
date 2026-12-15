# How the plugin catalog works

[Gallery](../README.md#plugin-gallery) · [Publishing](#publishing-a-plugin) · [Security blocks](#security-blocks) · [Client behavior](#how-bettertuta-reads-the-catalog)

## Repository layout

```text
BetterTuta-Plugins/
├── README.md                         Installation and gallery
├── CONTRIBUTING.md, AGENTS.md, SECURITY.md
├── docs/
│   ├── catalog.md
│   └── review-guidelines.md
├── screenshots/<plugin-id>/          Documentation images
├── catalog.json                      Generated list for Browse plugins
├── blacklist.json                    Maintained separately
├── scripts/build-catalog.mjs         Catalog generator
├── plugins/<plugin-id>/
│   ├── plugin.json                   Manifest
│   ├── README.md                     Usage and access
│   ├── <entry files>
│   └── assets/                       Optional media used inside the app
└── LICENSE
```

The folder name must match the manifest’s `id`. The app downloads every regular file in that folder. Store documentation-only images under `screenshots/<plugin-id>/`. Reuse images already packaged for the app when possible. For example, [Harbor Dusk](../plugins/harbor-dusk/README.md) uses its manifest’s inbox preview.

## Catalog entries

In [catalog.json](../catalog.json), `repository` holds the repository URL and `plugins` lists the published packages.

| Field | Purpose |
| --- | --- |
| `id` | Identifies the installed plugin and determines the path to its package. |
| `name`, `displayName` | Supply the default name and an optional localized display name. |
| `summary` | Provides a single line of plain text for display and search. Summaries can be localized. |
| `author`, `version` | Identify the author and the published version. The app compares this version with the installed version to show available updates. |
| `category`, `categoryLabel` | Supply the category filter identifier and an optional localized label. |
| `icon` | Embeds a small image as a data URL. The app uses its default icon when this field is absent. |
| `deprecated`, `securityBlocked` | Mark a deprecated plugin or a published version blocked for security reasons. The generator includes each flag only when it is true. |
| `compatible`, `strictCompatibility` | Specify supported Tuta versions and the default policy for a version mismatch. The app also considers the running Tuta version and the user's compatibility setting. |

Use small source images because icons are embedded in the catalog. The app reads the installed plugin count, installation and activation status, and running Tuta version locally.

## Security blocks

Add rules to the `blockedPlugins` array in [blacklist.json](../blacklist.json). Each rule identifies a plugin by `id` and explains the block in `reason`. The reason can be a Markdown string or a set of localized Markdown strings with `en` as the fallback.

To block specific releases, list their exact version strings in `versions`. Omit `versions` to block every version of that plugin. A version is blocked if it matches any rule for its ID. A rule can remain in effect after a package is removed from the catalog.

This example blocks only version `1.0.0` of `sample-plugin`.

```json
{
  "blockedPlugins": [{
    "id": "sample-plugin",
    "versions": ["1.0.0"],
    "reason": { "en": "This version sends data without confirmation. Disable it and update to 1.0.1." }
  }]
}
```

Keep affected versions listed after a fix ships. A deprecation notice alone does not stop execution. Coordinate sensitive findings through [private reporting](../SECURITY.md) before publishing a reason.

## Publishing a plugin

Prepare the package locally under `plugins/<plugin-id>/`. When updating a published package, increase its `version` in `plugin.json` so installed clients can detect the update. After adding, updating, or removing a package, or editing a block rule, regenerate the index from the repository root.

```sh
node scripts/build-catalog.mjs
```

The generator extracts the listing fields from each package, checks its version against the block rules, and writes the local `catalog.json`. Review the diff against the intended versions and block rules. Publish the package and updated index together in one commit on the default branch of `kiwinux/BetterTuta-Plugins`. Include any changes to `blacklist.json`. A code change that leaves the index unchanged will not select a new package commit for clients. BetterTuta reads this repository directly, so a plugin release requires no new app build.

## How BetterTuta reads the catalog

By default BetterTuta reads the published GitHub catalog. It verifies which commit published the displayed index and uses that commit for package details, media, and downloads. If the index has changed during selection, refresh **Browse plugins**.

| Action | Data source |
| --- | --- |
| Open or refresh **Browse plugins** | Fetch the root `catalog.json` once. |
| Search or filter the list | Use the catalog already loaded. |
| Open a plugin's details from the catalog | Read the selected `plugins/<plugin-id>/plugin.json` and load its media as needed. |
| Open an installed plugin's details | Read the files for the locally installed version. |
| Install or update from the list | Download the selected package and validate its contents. |

The app syncs `blacklist.json` separately to check both the installed version and each candidate release. The catalog's `securityBlocked` flag applies to the version shown in the list. List summaries use plain text. Descriptive text in the detail view and security block reasons use Markdown.

### Commit selection and limits

The [GitHub client](https://github.com/kiwinux/BetterTuta/blob/main/src/main/GitHubCatalog.js) loads `HEAD/catalog.json`. On the first request for package content, it resolves the latest commit that changed the index. It compares the index’s Git blob ID at that commit with the list already displayed. A mismatch requires a refresh. Package files then come from that commit.

The GitHub loader accepts up to 4,096 files and 128 MiB per package. It rejects incomplete trees, links and unsafe paths. The host also validates the manifest and entry files. Review the source of the exact version you install.

The manager reads `HEAD/blacklist.json` independently at startup, hourly and before a catalog installation or update. A failed refresh leaves known rules in effect and prevents a new catalog installation until the check succeeds. A newly published rule may take time to reach offline clients.

### Test a local catalog

Run the generator from this repository’s root. Launch BetterTuta with `--bettertuta-catalog` pointing to this directory and a different directory for `--bettertuta-installed-dir`. Use [an isolated profile](https://github.com/kiwinux/BetterTuta/blob/main/docs/build.md#run-an-isolated-profile). Refresh **Browse plugins**, check the list and details, then install the package and verify the version in **Installed plugins**.

[Generator](../scripts/build-catalog.mjs) · [Review guidelines](review-guidelines.md) · [Contributing](../CONTRIBUTING.md)
