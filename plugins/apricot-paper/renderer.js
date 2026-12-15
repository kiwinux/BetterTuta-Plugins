import { palette, themeName } from "./theme.mjs"

const themeMethods = "src/ui/ThemeController.ts#ThemeController.prototype."
const renderSelector = "src/applications/common/settings/AppearanceSettingsViewer.ts#AppearanceSettingsViewer.prototype._renderThemeSelector"

export default {
    async start(api) {
        api.patch.after(themeMethods + "getCustomThemes", async (_controller, _args, result) => {
            const names = await result
            return api.scope.signal.aborted || names.includes(themeName) ? names : [...names, themeName]
        })
        api.patch.instead(themeMethods + "getTheme", (controller, args, next) => {
            if (args[0] === themeName) return Promise.resolve({ ...controller.getBaseTheme("light"), ...palette })
            return next(args)
        })
        const { m } = await api.modules.wait("libs/mithril.js")
        let viewer
        api.patch.before(renderSelector, current => {
            if (current !== viewer && current._customThemes) current.oncreate()
            viewer = current
        })
        api.scope.defer(() => viewer?.oncreate())
        m.redraw()
        const { mailLocator } = await api.modules.wait("src/applications/mail-app/mailLocator.ts")
        await mailLocator.initialized
        const controller = mailLocator.themeController
        await controller.initialized
        api.scope.assertActive()
        api.patch.after(controller.isLightTheme, (_receiver, [theme], isLight) =>
            isLight || (theme ?? controller.getCurrentTheme()).themeId === themeName)
        if (controller.themePreference === themeName) await controller.reloadTheme()
    },
}
