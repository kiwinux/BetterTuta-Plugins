# Screen Transitions

Switch from Mail to Contacts and the two content areas slide left together. Choose Mail again and both slide right. The header and the folder sidebar stay in place as their controls update. The transition takes 320 milliseconds and spans the width of the content area. It applies when switching sections in the same desktop window with a shared header. Reading another message in Mail keeps the pane steady.

[![Switching between mail, contacts and calendar](assets/navigation.webp)](assets/navigation.webp)

## Try it

BetterTuta enables **Screen Transitions** by default. If you turned it off, open **Settings → BetterTuta → Installed plugins → Disabled** to turn it back on. If you removed it, [reinstall it from the catalog](../../README.md#install-a-plugin).

The header’s selection background glides between **Emails**, **Contacts** and **Calendar** and fits the width of the selected button. The icons and labels stay in place.

In the desktop calendar, moving to a later period slides the calendar grid or agenda left. Moving to an earlier period slides it right. The date controls and sidebar stay in place. In week and month views, selecting another day in the displayed week or month keeps the grid steady.

## Reduced motion

By default, the plugin follows your system’s reduced motion preference. To keep the slide on a system with reduced motion enabled, open the plugin’s settings, turn on **Ignore system reduced motion** and save. The change applies to the next screen transition.

[![Screen Transitions settings with Ignore system reduced motion switched off](assets/settings.png)](assets/settings.png)

If the screen stays still, first check whether both sections open in the same window. Then check the system motion preference and the plugin setting. The plugin reads the saved override and applies its animation in the renderer. The manifest declares no data collection.

## Source and compatibility

See [plugin.json](plugin.json) for the supported **Tuta Desktop** versions and entry points. Compare them with **Current Tuta version** in BetterTuta settings.

[Transition logic](renderer.js) · [Styles](transitions.css)

[All plugins](../../README.md#plugin-gallery) · [Install and manage plugins](https://github.com/kiwinux/BetterTuta/blob/main/docs/user-guide.md#try-a-plugin)
