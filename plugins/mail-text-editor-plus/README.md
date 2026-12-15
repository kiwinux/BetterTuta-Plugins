# Mail Text Editor Plus

Choose HTML or plain text for each draft. Use the ribbon for rich text or a compact toolbar for selected text.

[![HTML mail composer with the two-row formatting ribbon](assets/composer.png)](assets/composer.png)

## Choose the format

BetterTuta enables **Mail Text Editor Plus** by default. If you turned it off, open **Settings → BetterTuta → Installed plugins → Disabled** to turn it back on. If you removed it, [reinstall it from the catalog](../../README.md#install-a-plugin).

Start a new message, reply to a message or open a saved draft. The **Send as** menu appears above the message body and initially follows your Tuta account preference.

- **HTML** uses Tuta's rich text editor. The first row controls characters and colors. The second handles headings, quotes, code, lists, indentation, alignment, links, images, video links and tables. Select text or place the caret before choosing a command. Tuta's formatting button collapses or expands the ribbon.
- **Colors** opens from either color button in the HTML ribbon. Choose a text color on the left or a background color on the right. Each column offers **Custom color…** and **No color**. Selecting **No color** clears only that column's formatting.
- **Selected text** gets a small toolbar when you select it with the mouse in the HTML body. Use bold, italic, underline, text or background color, or a link. The toolbar works with the main ribbon collapsed. Click elsewhere or press Escape to dismiss it.
- **Plain text** opens a text area with native keyboard editing. Links include their address and list items include their marker. Switching back to HTML before editing the plain text restores the formatted body in the open composer. After a plain text edit, switching back uses the edited text.
- **OpenPGP** uses plain text for encryption and signing. Tuta asks before switching an HTML draft to plain text. Select the grayed-out **HTML** tab to turn off OpenPGP for this draft and switch back. Canceling either prompt leaves the draft unchanged.
- **Media** uses Tuta's image picker for inline images. The video command inserts an HTTP or HTTPS link that the recipient can open. The table menu specifies rows × columns.

[![The same draft in plain text with links and lists](assets/plain-text.png)](assets/plain-text.png)

## Access and saved drafts

The plugin reads the open draft’s body, edits it through the composer and applies the chosen format to the send request. The manifest declares no data collection.

The plugin uses Tuta's draft, encryption and send services. A saved draft's format choice is remembered in this desktop profile. The plugin stores the draft ID and format for that choice. Local recovery uses Tuta's autosave record.

## Compose themes

The format controls and ribbon are under `.bt-mtep`. The plain text area uses `.bt-mtep-plain`. The ribbon inherits the active Tuta palette through BetterTuta's CSS variables. A separate compose theme can style these elements and the surrounding native composer independently.

## Source and compatibility

See [plugin.json](plugin.json) for the supported **Tuta Desktop** versions and entry points. Compare them with **Current Tuta version** in BetterTuta settings.

[Composer](renderer.js) · [Body conversion](body.js) · [Ribbon](ribbon.js) · [Selection toolbar](selectionToolbar.js) · [Send format](worker.js)

[All plugins](../../README.md#plugin-gallery) · [Install and manage plugins](https://github.com/kiwinux/BetterTuta/blob/main/docs/user-guide.md#try-a-plugin)
