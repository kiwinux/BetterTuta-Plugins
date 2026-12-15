# BetterTuta Plugins

Browse themes, mail tools and interface extensions for [BetterTuta](https://github.com/kiwinux/BetterTuta). Each plugin has its own guide, manifest and source code. Select a preview to open the full image or a plugin name to read its guide.

[Install](#install-a-plugin) · [Plugin gallery](#plugin-gallery) · [Themes](#themes) · [Contribute](CONTRIBUTING.md) · [Catalog](docs/catalog.md) · [Report a vulnerability](SECURITY.md)

## Install a plugin

BetterTuta includes the eight plugins in this gallery. On a new profile, seven are enabled by default. [OpenPGP](plugins/openpgp/README.md#before-you-start) starts disabled and requires GnuPG.

1. Open **Settings → BetterTuta → Installed plugins**. If the plugin is already enabled, you can use it right away.
2. If the plugin is missing, open **Browse plugins**, review its permissions and supported Tuta versions, then choose **Install**.
3. To enable a disabled or newly installed plugin, open **Installed plugins → Disabled** and turn it on.
4. To apply an enabled theme, select it under **Settings → Appearance → Switch color theme**.

Plugins run as trusted code. Review [what a plugin can access](https://github.com/kiwinux/BetterTuta/blob/main/docs/security.md#what-a-plugin-can-access) before enabling one. The [user guide](https://github.com/kiwinux/BetterTuta/blob/main/docs/user-guide.md#update-plugins) covers updates, local installation and backups.

## Plugin gallery

| Preview | Plugin and guide |
| --- | --- |
| <a href="plugins/mail-text-editor-plus/assets/composer.png"><img src="plugins/mail-text-editor-plus/assets/composer.png" width="300" alt="Mail composer with formatting controls"></a> | <img src="plugins/mail-text-editor-plus/assets/icon.png" width="22" height="22" alt=""> **[Mail Text Editor Plus](plugins/mail-text-editor-plus/README.md)**<br>Edit HTML with a two-row ribbon or switch a draft to plain text. |
| <a href="plugins/openpgp/assets/compose.png"><img src="plugins/openpgp/assets/compose.png" width="300" alt="Composer with recipient and signing keys"></a> | <img src="plugins/openpgp/assets/icon.png" width="22" height="22" alt=""> **[OpenPGP](plugins/openpgp/README.md)**<br>Encrypt or sign mail, files and text with your installed GnuPG. |
| <a href="plugins/screen-transitions/assets/navigation.webp"><img src="plugins/screen-transitions/assets/navigation.webp" width="300" alt="The mail, contacts and calendar views sliding into place"></a> | <img src="plugins/screen-transitions/assets/icon.png" width="22" height="22" alt=""> **[Screen Transitions](plugins/screen-transitions/README.md)**<br>Slide between app sections and calendar periods. Follow your system’s motion preference. |

### Themes

| Preview | Plugin and guide |
| --- | --- |
| <a href="plugins/harbor-dusk/assets/inbox.png"><img src="plugins/harbor-dusk/assets/inbox.png" width="300" alt="Inbox in Harbor Dusk"></a> | <img src="plugins/harbor-dusk/assets/icon.png" width="22" height="22" alt=""> **[Harbor Dusk](plugins/harbor-dusk/README.md)**<br>Dark harbor blue with teal selections and sand accents. |
| <a href="plugins/apricot-paper/assets/inbox.png"><img src="plugins/apricot-paper/assets/inbox.png" width="300" alt="Inbox in Apricot Paper"></a> | <img src="plugins/apricot-paper/assets/icon.png" width="22" height="22" alt=""> **[Apricot Paper](plugins/apricot-paper/README.md)**<br>Light ivory surfaces, warm paper sidebars and terracotta buttons. |
| <a href="plugins/pine-glass/assets/inbox.png"><img src="plugins/pine-glass/assets/inbox.png" width="300" alt="Inbox in Pine Glass"></a> | <img src="plugins/pine-glass/assets/icon.png" width="22" height="22" alt=""> **[Pine Glass](plugins/pine-glass/README.md)**<br>Deep evergreen with mint links and gold accents. |
| <a href="plugins/iris-mist/assets/inbox.png"><img src="plugins/iris-mist/assets/inbox.png" width="300" alt="Inbox in Iris Mist"></a> | <img src="plugins/iris-mist/assets/icon.png" width="22" height="22" alt=""> **[Iris Mist](plugins/iris-mist/README.md)**<br>Pale lavender with violet text and deep iris controls. |
| <a href="plugins/copper-eclipse/assets/inbox.png"><img src="plugins/copper-eclipse/assets/inbox.png" width="300" alt="Inbox in Copper Eclipse"></a> | <img src="plugins/copper-eclipse/assets/icon.png" width="22" height="22" alt=""> **[Copper Eclipse](plugins/copper-eclipse/README.md)**<br>Graphite surfaces with copper controls and ivory text. |

## Learn from the source

| Task | Working example |
| --- | --- |
| Register a theme | [Harbor Dusk palette](plugins/harbor-dusk/theme.mjs) and [renderer](plugins/harbor-dusk/renderer.js) |
| Read a live preference | [Screen Transitions settings](plugins/screen-transitions/plugin.json) and [renderer](plugins/screen-transitions/renderer.js) |
| Coordinate UI and mail processing | [Mail Text Editor Plus renderer](plugins/mail-text-editor-plus/renderer.js) and [worker](plugins/mail-text-editor-plus/worker.js) |
| Use a local program from the desktop host | [OpenPGP main entry](plugins/openpgp/main.mjs) and [GnuPG integration](plugins/openpgp/gnupg.mjs) |

Start with [writing a plugin](https://github.com/kiwinux/BetterTuta/blob/main/docs/plugin-development.md). Keep the [runtime API](https://github.com/kiwinux/BetterTuta/blob/main/docs/plugin-api.md) handy while reading the examples.

## Repository layout

The app reads [catalog.json](catalog.json) and [blacklist.json](blacklist.json) from this repository. The [catalog guide](docs/catalog.md#repository-layout) describes the package layout, generated fields and download process.

## Publishing a plugin

Follow the [contribution steps](CONTRIBUTING.md) and [review guidelines](docs/review-guidelines.md). Maintainers can then [publish a version](docs/catalog.md#publishing-a-plugin) independently of the desktop app.

## Security blocks

Use [private reporting](SECURITY.md) for suspected vulnerabilities. See [how security blocks work](docs/catalog.md#security-blocks) for details on affected versions.

## License

This repository is licensed under the [GNU General Public License v3](LICENSE).
