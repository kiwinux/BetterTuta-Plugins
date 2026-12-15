import { palette, themeName } from "./theme.mjs"

const currentTheme = "src/applications/common/desktop/DesktopThemeFacade.ts#DesktopThemeFacade.prototype.getCurrentTheme"

export default {
    start(api) {
        let facade
        api.patch.after(currentTheme, async (source, _, result) => {
            facade = source
            const current = await result
            if ((current?.themeId ?? await source.getThemePreference()) !== themeName) return current
            const light = (await source.getThemes()).find(theme => theme.themeId === "light")
            return { ...light, ...palette }
        })
        api.scope.defer(async () => {
            if (!facade) return
            const { plugins, jobs } = globalThis.BetterTuta.manager.snapshot()
            const plugin = plugins.find(item => item.id === api.id)
            if (plugin?.enabled && (!plugin.execution || jobs.some(job => job.id === api.id && job.kind === "update"))) return
            if (await facade.getThemePreference() === themeName) {
                await facade.setThemePreference("auto:light|dark")
            }
            await Promise.all(facade.wm.getAll().map(window => window.commonNativeFacade.updateTheme()))
        })
    },
}
