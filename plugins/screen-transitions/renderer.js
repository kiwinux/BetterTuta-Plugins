const sections = ["mail", "contact", "calendar", "drive", "search", "settings"]
const sectionAttribute = "data-bt-slide-section"
const calendarBody = "data-bt-calendar-body"
const paneSelector = ".view-columns > .view-column:is([role=main], [role=main] ~ .view-column):not([inert])"
const selectedTab = '.header-nav .nav-bar .nav-button[aria-current]:is([href="/mail"], [href="/contact"], [href="/calendar"])'

function moveTabBackground(button, from) {
    const to = button.getBoundingClientRect()
    const indicator = document.createElement("span")
    indicator.className = "bt-tab-background"
    indicator.ariaHidden = "true"
    indicator.style.background = button.style.background
    button.append(indicator)
    const motion = indicator.animate([
        { translate: `${from.left - to.left}px ${from.top - to.top}px`, width: from.width + "px", height: from.height + "px" },
        { translate: "0 0", width: to.width + "px", height: to.height + "px" },
    ], { duration: 320, easing: "cubic-bezier(.4, 0, .2, 1)" })
    const remove = () => indicator.remove()
    motion.finished.then(remove, remove)
    return motion
}

function contentBounds(layer) {
    if (!layer.querySelector(".header-nav")?.getBoundingClientRect().height) return
    const panes = [...layer.querySelectorAll(paneSelector)].map(pane => pane.getBoundingClientRect())
        .filter(rect => rect.width && rect.height && rect.right > 0 && rect.left < innerWidth)
    if (!panes.length) return
    return {
        left: Math.max(0, panes[0].left),
        right: Math.min(innerWidth, panes.at(-1).right),
        top: Math.max(0, panes[0].top),
        bottom: Math.min(innerHeight, panes[0].bottom),
    }
}

export default {
    async start({ scope, settings, modules, patch }) {
        const { m } = await modules.wait("libs/mithril.js")
        const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)")
        const geometry = scope.style("")
        const motionAllowed = () => settings.get().ignoreReducedMotion || !reducedMotion.matches
        const swipedPeriods = new WeakMap()
        let active

        function cancel() {
            if (!active) return
            active.tabMotion?.cancel()
            active.transition.skipTransition()
            active = undefined
            m.redraw()
        }

        function slideBetween(layer, to, direction, calendar) {
            const button = !calendar && direction && motionAllowed() ? layer.querySelector(selectedTab) : null
            const tabStart = (button?.querySelector(".bt-tab-background") ?? button)?.getBoundingClientRect()
            if (active?.layer === layer && active.to !== to) cancel()
            if (!direction || !motionAllowed()) return
            if (active?.layer === layer) return active.captured
            if (active) cancel()
            const bounds = () => calendar ? layer.getBoundingClientRect() : contentBounds(layer)
            const outgoing = bounds()
            if (!outgoing || outgoing.right <= outgoing.left) return

            const slide = { layer, to, captured: false }
            active = slide
            slide.transition = document.startViewTransition({
                types: [calendar ? "bt-calendar-slide" : "bt-content-slide"],
                update() {
                    if (active !== slide) return
                    slide.captured = true
                    m.redraw.sync()
                    if (active !== slide) return
                    const incoming = bounds()
                    if (!incoming || !layer.isConnected) return cancel()
                    const travel = direction > 0 ? outgoing.right - incoming.left : outgoing.left - incoming.right
                    const clip = [incoming.top, innerWidth - incoming.right, innerHeight - incoming.bottom, incoming.left]
                    geometry.textContent = `:root { --bt-pane-travel: ${travel}px; --bt-pane-clip: inset(${clip.map(n => n + "px").join(" ")}); }`
                    if (tabStart) {
                        const nextTab = layer.querySelector(selectedTab)
                        if (nextTab) slide.tabMotion = moveTabBackground(nextTab, tabStart)
                    }
                },
            })
            slide.transition.ready.catch(() => {})
            slide.transition.finished.finally(() => { if (active === slide) active = undefined })
            return false
        }

        patch.after("src/ui/base/RootView.ts#RootView.prototype.view", (_view, _args, shell) => {
            const layer = shell.children.at(-1)
            const route = m.route.get()?.split(/[/?#]/)[1]
            const index = sections.indexOf(route === "contactlist" ? "contact" : route)
            layer.attrs[sectionAttribute] = index < 0 ? null : index
            layer.attrs.onbeforeupdate = (next, previous) => {
                const from = previous.attrs[sectionAttribute], to = next.attrs[sectionAttribute]
                return slideBetween(previous.dom, to, from == null || to == null ? 0 : to - from, false)
            }
        })

        function periodStart(attrs, sameView) {
            const date = new Date(attrs.selectedDate)
            date.setHours(0, 0, 0, 0)
            if (sameView && attrs.onChangeMonth) date.setDate(1)
            if (sameView && attrs.daysInPeriod === 7) {
                const { getStartOfWeek } = modules.get("src/applications/common/calendar/date/CalendarUtils.ts")
                const { getStartOfTheWeekOffset } = modules.get("src/applications/common/misc/weekOffset.ts")
                return getStartOfWeek(date, getStartOfTheWeekOffset(attrs.startOfTheWeek)).getTime()
            }
            return date.getTime()
        }

        patch.after("src/ui/base/PageView.ts#PageView.prototype.view", (page, [{ attrs }]) => {
            if (m.route.get()?.split("/")[1] !== "calendar") return
            const changePage = page.onChangePage
            page.onChangePage = next => {
                const body = page.viewDom?.closest(`[${calendarBody}]`)
                if (body) swipedPeriods.set(body, new Date((next ? attrs.nextPage : attrs.previousPage).key).setHours(0, 0, 0, 0))
                return changePage(next)
            }
        })

        patch.after("src/ui/BackgroundColumnLayout.ts#BackgroundColumnLayout.prototype.view", (_view, [{ attrs }], layout) => {
            if (!(attrs.columnLayout?.attrs?.selectedDate instanceof Date) || m.route.get()?.split("/")[1] !== "calendar") return
            const body = layout.children[1]
            body.attrs[calendarBody] = ""
            body.attrs.onbeforeupdate = (next, previous) => {
                const oldContent = previous.children[0], newContent = next.children[0]
                if (!oldContent?.attrs?.selectedDate || !previous.dom.previousElementSibling?.matches('[data-testid="section:calendarDesktopToolbar"]')) return
                const sameView = oldContent.tag === newContent.tag && oldContent.attrs.daysInPeriod === newContent.attrs.daysInPeriod
                const target = periodStart(newContent.attrs, true)
                const direction = (sameView ? target : periodStart(newContent.attrs, false)) - periodStart(oldContent.attrs, sameView)
                if (direction && swipedPeriods.has(previous.dom)) {
                    const alreadyShown = swipedPeriods.get(previous.dom) === target
                    swipedPeriods.delete(previous.dom)
                    if (alreadyShown) {
                        cancel()
                        return
                    }
                }
                if (!sameView && !direction && active?.layer === previous.dom) cancel()
                return slideBetween(previous.dom, target, direction, true)
            }
        })
        const preferenceChanged = () => { if (!motionAllowed()) cancel() }
        scope.on(reducedMotion, "change", preferenceChanged)
        settings.subscribe(preferenceChanged)
        scope.defer(() => { cancel(); m.redraw() })
        m.redraw()
    },
}
