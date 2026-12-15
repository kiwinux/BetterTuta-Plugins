const swatches = [
    "000000 444444 666666 999999 CCCCCC EEEEEE F3F3F3 FFFFFF",
    "FF0000 FF9900 FFFF00 00FF00 00FFFF 0000FF 9900FF FF00FF",
    "F4CCCC FCE5CD FFF2CC D9EAD3 D0E0E3 CFE2F3 D9D2E9 EAD1DC",
    "EA9999 F9CB9C FFE599 B6D7A8 A2C4C9 9FC5E8 B4A7D6 D5A6BD",
    "E06666 F6B26B FFD966 93C47D 76A5AF 6FA8DC 8E7CC3 C27BA0",
    "CC0000 E69138 F1C232 6AA84F 45818E 3D85C6 674EA7 A64D79",
    "990000 B45F06 BF9000 38761D 134F5C 0B5394 351C75 741B47",
    "660000 783F04 7F6000 274E13 0C343D 073763 20124D 4C1130",
].flatMap(row => row.split(" ").map(hex => "#" + hex))

function hexColor(value) {
    if (/^#[a-f\d]{6}$/i.test(value)) return value.toUpperCase()
    const rgb = value?.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/)
    return rgb ? "#" + rgb.slice(1).map(channel => Number(channel).toString(16).padStart(2, "0")).join("").toUpperCase() : null
}

function selectionColors(editor, range) {
    const colors = {}
    const read = node => {
        const caret = document.createRange()
        caret.selectNodeContents(node)
        caret.collapse(true)
        const info = editor.getFontInfo(caret)
        for (const prop of ["color", "backgroundColor"]) {
            const value = hexColor(info[prop])
            if (!Object.hasOwn(colors, prop)) colors[prop] = value
            else if (colors[prop] !== value) colors[prop] = undefined
        }
    }
    const root = range.commonAncestorContainer
    if (range.collapsed || root.nodeType === Node.TEXT_NODE) {
        const info = editor.getFontInfo(range)
        return { color: hexColor(info.color), backgroundColor: hexColor(info.backgroundColor) }
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
        const node = walker.currentNode
        if (range.intersectsNode(node) && node.data.length &&
            !(node === range.startContainer && range.startOffset === node.length) &&
            !(node === range.endContainer && !range.endOffset)) read(node)
    }
    return colors
}

function tableCell(range) {
    const node = range?.startContainer
    return (node?.nodeType === Node.TEXT_NODE ? node.parentElement : node)?.closest("td,th")
}

function tableCells(cell, scope) {
    if (scope === "cell") return [cell]
    if (scope === "row") return Array.from(cell.parentElement.cells)
    const rows = Array.from(cell.closest("table").rows)
    if (scope === "column") return rows.map(row => row.cells[cell.cellIndex]).filter(Boolean)
    return rows.flatMap(row => Array.from(row.cells))
}

function tableColors(cells) {
    const common = prop => cells.every(cell => cell.style[prop] === cells[0].style[prop]) ? hexColor(cells[0].style[prop]) : undefined
    return { color: common("color"), backgroundColor: common("backgroundColor") }
}

function navigateGrid(event) {
    const buttons = Array.from(event.currentTarget.children)
    const index = buttons.indexOf(event.target)
    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[event.key]
    let next
    if (offset) next = Math.max(0, Math.min(buttons.length - 1, index + offset))
    else if (event.key === "Home") next = 0
    else if (event.key === "End") next = buttons.length - 1
    else return
    event.preventDefault()
    event.stopPropagation()
    buttons[index].tabIndex = -1
    buttons[next].tabIndex = 0
    buttons[next].focus()
}

export function createColorTools(m) {
    return function ColorTools() {
        const id = "bt-mtep-colors-" + crypto.randomUUID()
        let panel, opener, range, colors
        let scope = "cell"
        return {
            view({ attrs }) {
                const { text, squire, icon, info, rememberSelection, takeSelection, run, table } = attrs
                const cell = table && tableCell(range ?? squire?.getSelection())
                const title = table ? text.tableColors : text.colors
                function open(event, prop) {
                    event.preventDefault()
                    const trigger = event.currentTarget
                    if (panel.matches(":popover-open")) {
                        panel.hidePopover()
                        if (opener === trigger) return
                    }
                    opener = trigger
                    range = takeSelection(trigger)
                    colors = table ? tableColors(tableCells(tableCell(range), scope)) : selectionColors(squire, range)
                    m.redraw.sync()
                    panel.showPopover({ source: trigger })
                    panel.querySelector('[data-color-group="' + prop + '"] .bt-mtep-swatches [tabindex="0"]').focus({ preventScroll: true })
                }
                function apply(prop, value) {
                    panel.hidePopover()
                    run(() => {
                        if (table) {
                            squire.saveUndoState()
                            for (const target of tableCells(cell, scope)) target.style[prop] = value
                        } else if (prop === "color") squire.setTextColor(value)
                        else squire.setHighlightColor(value)
                    }, range)
                }
                function trigger(prop, label, glyph, fallback) {
                    return m("button.bt-mtep-color", {
                        type: "button", title: label, "aria-label": label, "aria-haspopup": "dialog", "aria-controls": id, popovertarget: id,
                        "aria-expanded": String(!!colors && opener?.getAttribute("aria-label") === label),
                        disabled: !squire || !attrs.editable || (table && !cell), onpointerdown: rememberSelection,
                        onmousedown: event => event.preventDefault(), onclick: event => open(event, prop),
                    }, m("span", { style: { borderColor: (table ? cell?.style.backgroundColor : info[prop]) || fallback } }, glyph))
                }
                function group(prop, label, fallback) {
                    const current = colors[prop]
                    const selectedIndex = Math.max(0, swatches.indexOf(current))
                    return m("section.bt-mtep-color-group", { role: "group", "aria-label": label, "data-color-group": prop }, [
                        m("div.bt-mtep-color-title", label),
                        m(".bt-mtep-swatches", { onkeydown: navigateGrid }, swatches.map((color, index) =>
                            m("button", { type: "button", title: color, "aria-label": color, "aria-pressed": String(current === color),
                                tabindex: index === selectedIndex ? 0 : -1, style: { backgroundColor: color },
                                onclick: () => apply(prop, color) }, current === color ? "✓" : ""))),
                        m(".bt-mtep-color-actions", [
                            m("button", { type: "button", "aria-pressed": String(current === null), onclick: () => apply(prop, null) }, text.noColor),
                            m("label.bt-mtep-custom", [
                                m("span.bt-mtep-custom-chip", { style: { backgroundColor: current || fallback } }),
                                text.customColor,
                                m("input", { type: "color", "aria-label": text.customColor, value: current || fallback,
                                    onchange: event => apply(prop, event.currentTarget.value) }),
                            ]),
                        ]),
                    ])
                }
                return m("span.bt-mtep-colors", { style: { anchorName: "--" + id } }, [
                    table ? trigger("backgroundColor", title, icon("GridFilled"), "currentColor") : [
                        trigger("color", text.color, "A", "currentColor"),
                        trigger("backgroundColor", text.highlight, icon("ColorpaletteOutline"), "#ffdf80"),
                    ],
                    m("div.bt-mtep-color-panel", { id, popover: "auto", role: "dialog", "aria-label": title,
                        style: { positionAnchor: "--" + id },
                        oncreate: vnode => { panel = vnode.dom },
                        ontoggle: () => {
                            if (!panel.matches(":popover-open")) {
                                colors = null
                                range = null
                                opener = null
                            }
                        },
                        onkeydown: event => {
                            if (event.key === "Escape") {
                                event.preventDefault()
                                event.stopPropagation()
                                panel.hidePopover()
                                opener.focus({ preventScroll: true })
                            }
                        },
                    }, colors && [
                        table && m(".bt-mtep-color-scope", { role: "group", "aria-label": title },
                            ["cell", "row", "column", "table"].map(key => m("button", {
                                type: "button", "aria-pressed": String(key === scope),
                                onclick: () => {
                                    scope = key
                                    colors = tableColors(tableCells(cell, scope))
                                },
                            }, text[key]))),
                        group("color", text.color, "#000000"),
                        group("backgroundColor", text.background, "#FFFFFF"),
                    ]),
                ])
            },
        }
    }
}
