const openMenu = "src/applications/common/desktop/DesktopContextMenu.ts#DesktopContextMenu.prototype.open"

export default {
    start(api) {
        api.patch.instead(openMenu, (context, args, next) => {
            const [params] = args
            const { electron } = context
            if (!params.isEditable || !params.frame || params.formControlType !== "none") return next(args)
            const contents = electron.webContents.fromFrame(params.frame)
            if (!contents || contents.mainFrame !== params.frame) return next(args)
            const renderer = contents.id + ":renderer"
            function EditorMenu() {
                const menu = new electron.Menu()
                const popup = menu.popup.bind(menu)
                menu.popup = options => {
                    const show = action => {
                        if (contents.isDestroyed() || !contents.isFocused()) return
                        if (action && !api.scope.signal.aborted) {
                            const index = menu.items.findIndex(item => item.type === "separator")
                            menu.insert(index, new electron.MenuItem({
                                label: action.label,
                                click: () => {
                                    if (!api.scope.signal.aborted) api.call(renderer, "clearFormatting", action.id).catch(error => api.log.error(error))
                                },
                            }))
                        }
                        popup(options)
                    }
                    api.call(renderer, "formatAction").then(show, () => show(null))
                }
                return menu
            }
            context.electron = Object.create(electron, { Menu: { value: EditorMenu } })
            try {
                return next(args)
            } finally {
                context.electron = electron
            }
        })
    },
}
