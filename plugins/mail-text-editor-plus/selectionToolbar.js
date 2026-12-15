export function createSelectionToolbar(m) {
    return function SelectionToolbar() {
        const listeners = new AbortController()
        let bar, editor, pointerId, activeRange
        let shown = false

        function hide() {
            if (!shown) return
            shown = false
            activeRange = null
            bar.hidePopover()
            m.redraw()
        }

        function place(open = false) {
            if (!open && !shown) return
            const root = editor.domElement
            const selection = document.getSelection()
            const range = selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0) : null
            if (range && root?.contains(range.commonAncestorContainer) && range.toString().trim()) activeRange = range
            else if (!bar.contains(document.activeElement) || !activeRange || !root?.contains(activeRange.commonAncestorContainer)) {
                hide()
                return
            }
            const clip = root.closest(".dialog-container")?.getBoundingClientRect()
            const top = Math.max(0, clip?.top ?? 0)
            const bottom = Math.min(window.innerHeight, clip?.bottom ?? window.innerHeight)
            const lines = Array.from(activeRange.getClientRects()).filter(rect =>
                rect.width > 0 && rect.height > 0 && rect.bottom > top && rect.top < bottom &&
                rect.right > 0 && rect.left < window.innerWidth)
            if (!lines.length) { hide(); return }
            if (!shown) {
                shown = true
                m.redraw.sync()
                bar.showPopover()
            }
            const first = lines[0]
            const last = lines[lines.length - 1]
            const x = (first.left + first.right - bar.offsetWidth) / 2
            const above = first.top - bar.offsetHeight - 5
            const y = above >= 4 ? above : Math.min(last.bottom + 5, window.innerHeight - bar.offsetHeight - 4)
            bar.style.left = Math.max(4, Math.min(x, window.innerWidth - bar.offsetWidth - 4)) + "px"
            bar.style.top = Math.max(4, y) + "px"
        }

        return {
            oncreate({ dom, attrs }) {
                bar = dom
                editor = attrs.editor
                const options = { capture: true, signal: listeners.signal }
                document.addEventListener("pointerdown", event => {
                    if (bar.contains(event.target)) return
                    hide()
                    pointerId = event.button === 0 && event.pointerType === "mouse" && editor.domElement?.contains(event.target)
                        ? event.pointerId : null
                }, options)
                document.addEventListener("pointerup", event => {
                    if (event.pointerId !== pointerId) return
                    pointerId = null
                    place(true)
                }, options)
                document.addEventListener("pointercancel", () => { pointerId = null }, options)
                document.addEventListener("selectionchange", () => place(), options)
                document.addEventListener("scroll", () => place(), options)
                window.addEventListener("resize", () => place(), options)
                document.addEventListener("focusin", event => {
                    if (!bar.contains(event.target) && !editor.domElement?.contains(event.target)) hide()
                }, options)
                document.addEventListener("keydown", event => {
                    if (event.key === "Escape" && shown && !bar.querySelector(":popover-open")) {
                        event.preventDefault()
                        event.stopPropagation()
                        if (bar.contains(document.activeElement)) editor.focus()
                        hide()
                    }
                }, options)
            },
            onremove() { listeners.abort() },
            view({ attrs }) {
                return m(".bt-mtep-mini", { popover: "manual", role: "toolbar", "aria-label": attrs.label },
                    shown ? m(".bt-mtep-row", attrs.controls()) : null)
            },
        }
    }
}
