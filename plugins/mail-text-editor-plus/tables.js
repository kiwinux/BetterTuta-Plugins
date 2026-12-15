const cellStyle = "border:1px solid #888;padding:6px 8px;vertical-align:top"
const side = 8
const limit = 100

function placeCaret(editor, node) {
    const range = new Range()
    range.setStart(node, 0)
    range.collapse(true)
    editor.focus()
    editor.setSelection(range)
}

function focusCell(editor, cell) {
    placeCaret(editor, cell)
    const table = cell.closest("table")
    const fits = table.offsetHeight + 48 <= table.closest(".dialog-container").clientHeight
    const target = fits ? table : cell
    target.scrollIntoView({ block: "nearest", inline: "nearest" })
}

function deleteEmptyTable(editor, event) {
    if (event.key !== "Backspace" || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
    const root = editor.domElement
    if (event.target !== root || !editor.isEditable()) return
    const range = editor.squire.getSelection()
    if (!range.collapsed) return
    const { startContainer, startOffset } = range
    const element = startContainer.nodeType === Node.TEXT_NODE ? startContainer.parentElement : startContainer
    let table = element.closest("table")
    if (!table) {
        let node = startContainer
        if (startOffset) table = node.childNodes[startOffset - 1]
        else {
            while (node !== root && !node.previousSibling) node = node.parentNode
            table = node.previousSibling
        }
    }
    if (table?.nodeName !== "TABLE" || !root.contains(table) || table.rows.length !== 1 || table.rows[0].cells.length !== 1) return
    if (table.textContent.replaceAll("\u200b", "") || table.querySelector("img,hr,table,audio,video")) return
    event.preventDefault()
    editor.squire.saveUndoState(range)
    const next = table.nextElementSibling
    if (next?.matches("div,p")) {
        table.remove()
        placeCaret(editor, next)
    } else {
        const block = editor.squire.createDefaultBlock()
        table.replaceWith(block)
        placeCaret(editor, block)
    }
}

function insertTable(editor, rows, columns) {
    const root = editor.getDOM()
    const existing = new Set(root.querySelectorAll("table"))
    const cell = '<td style="' + cellStyle + '"><br></td>'
    const row = "<tr>" + cell.repeat(columns) + "</tr>"
    editor.insertHTML('<table style="border-collapse:collapse;width:100%;table-layout:fixed;margin:24px 0"><tbody>' + row.repeat(rows) + "</tbody></table>")
    const table = Array.from(root.querySelectorAll("table")).find(node => !existing.has(node))
    if (table) focusCell(editor, table.rows[0].cells[0])
}

function editTable(editor, cell, row, remove, append) {
    const table = cell.closest("table")
    if (!editor.getDOM().contains(table)) return
    const rows = table.rows
    const width = rows[0].cells.length
    let y = cell.parentElement.rowIndex
    let x = cell.cellIndex
    editor.squire.saveUndoState()
    function addCell(target, index) {
        const added = target.insertCell(index)
        added.style.cssText = cellStyle
        added.append(document.createElement("br"))
    }
    if (row) {
        if (remove) table.deleteRow(y)
        else {
            y = append ? rows.length : y + 1
            const added = table.insertRow(y)
            for (let i = 0; i < width; i++) addCell(added, i)
        }
    } else if (remove) {
        for (const target of rows) target.deleteCell(x)
    } else {
        x = append ? width : x + 1
        for (const target of rows) addCell(target, x)
    }
    const target = rows[Math.min(y, rows.length - 1)]
    focusCell(editor, target.cells[Math.min(x, target.cells.length - 1)])
}

export function createTableTools(m, lang) {
    function TablePicker() {
        const id = "bt-mtep-table-" + crypto.randomUUID()
        let panel, opener, range, rows, columns
        function preview(y, x) {
            rows = y
            columns = x
        }
        function open(anchor, selection, event) {
            event.preventDefault()
            if (panel.matches(":popover-open")) return panel.hidePopover()
            opener = anchor
            range = selection
            preview(2, 3)
            m.redraw.sync()
            panel.showPopover({ source: anchor })
            panel.querySelector('[tabindex="0"]').focus({ preventScroll: true })
        }
        return {
            view({ attrs: { editor, text, icon, button, run } }) {
                function insert(y, x, selection) {
                    panel.hidePopover()
                    run(() => insertTable(editor, y, x), selection)
                }
                const valid = n => Number.isInteger(n) && n >= 1 && n <= limit
                const ready = () => valid(rows) && valid(columns)
                function field(label, row) {
                    return m("label", [label, m("input", {
                        type: "number", required: true, min: 1, max: limit, value: row ? rows : columns,
                        onfocus: event => event.target.select(),
                        oninput: event => {
                            const n = event.target.value === "" ? "" : event.target.valueAsNumber
                            if (row) rows = n
                            else columns = n
                        },
                        onkeydown: event => {
                            if (row && ["x", "X", "×", "*"].includes(event.key)) {
                                event.preventDefault()
                                panel.querySelectorAll("input")[1].focus()
                            }
                        },
                    })])
                }
                function square(index) {
                    const y = Math.floor(index / side) + 1, x = index % side + 1
                    return m("button", {
                        type: "button", "aria-label": y + " × " + x,
                        class: ready() && y <= rows && x <= columns ? "selected" : "",
                        tabindex: y === Math.min(rows || 1, side) && x === Math.min(columns || 1, side) ? 0 : -1,
                        onpointerenter: event => {
                            preview(y, x)
                            if (event.target.parentElement.contains(document.activeElement)) event.target.focus({ preventScroll: true })
                        },
                        onfocus: () => preview(y, x),
                        onclick: () => insert(y, x, range),
                        onkeydown: event => {
                            if (/^\d$/.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
                                panel.querySelector("input").focus()
                                return
                            }
                            const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -side, ArrowDown: side }[event.key]
                            if (!delta) return
                            event.preventDefault()
                            event.stopPropagation()
                            if ((delta === -1 && x === 1) || (delta === 1 && x === side)) return
                            event.target.parentElement.children[index + delta]?.focus()
                        },
                    })
                }
                const trigger = button(text.tableSize, icon("ChevronDown"), open)
                Object.assign(trigger.attrs, { popovertarget: id, "aria-haspopup": "dialog", "aria-controls": id, "aria-expanded": String(!!range) })
                return m("span.bt-mtep-table", { style: { anchorName: "--" + id } }, [
                    button(text.table, [icon("GridOutline"), text.table], (_, selection) => insert(2, 3, selection)),
                    trigger,
                    m(".bt-mtep-size-panel", {
                        id, popover: "auto", role: "dialog", "aria-label": text.tableSize,
                        style: { positionAnchor: "--" + id },
                        oncreate: vnode => { panel = vnode.dom },
                        ontoggle: () => { if (!panel.matches(":popover-open")) range = null },
                        onkeydown: event => {
                            if (event.key === "Escape") {
                                event.preventDefault()
                                event.stopPropagation()
                                panel.hidePopover()
                                opener.focus({ preventScroll: true })
                            } else if (event.key === "Enter") {
                                event.preventDefault()
                                event.stopPropagation()
                                if (ready()) insert(rows, columns, range)
                            }
                        },
                    }, range && [
                        m(".bt-mtep-size-title", [text.tableSize, m("output", ready() ? rows + " × " + columns : "1 – " + limit)]),
                        m(".bt-mtep-grid", Array.from({ length: side * side }, (_, i) => square(i))),
                        m(".bt-mtep-dimensions", [field(text.rows, true), m("span", "×"), field(text.columns, false),
                            m("button", { type: "button", disabled: !ready(), onclick: () => insert(rows, columns, range) }, lang.get("add_action"))]),
                    ]),
                ])
            },
        }
    }

    function TableEdges() {
        const listeners = new AbortController()
        let bar, editor, cell
        const observer = new ResizeObserver(place)
        function hide() {
            if (!cell) return
            observer.disconnect()
            cell = null
            bar.hidePopover()
        }
        function place() {
            if (!cell) return
            const table = cell.closest("table")
            if (!table?.isConnected || !editor.isAttached() || !editor.isEditable()) return hide()
            const rect = table.getBoundingClientRect()
            const box = cell.getBoundingClientRect()
            const clip = bar.closest(".dialog-container").getBoundingClientRect()
            if (box.bottom <= clip.top || box.top >= clip.bottom || !rect.width) return hide()
            Object.assign(bar.style, { left: rect.left + "px", top: rect.top + "px", width: rect.width + "px", height: rect.height + "px" })
            bar.style.clipPath = "inset(" + (clip.top - rect.top) + "px -24px " + (rect.bottom - clip.bottom) + "px -24px)"
            bar.style.setProperty("--row-center", (box.top + box.bottom) / 2 - rect.top + "px")
            bar.style.setProperty("--column-center", (box.left + box.right) / 2 - rect.left + "px")
            if (!bar.matches(":popover-open")) bar.showPopover()
        }
        function show(node) {
            if (bar.contains(node)) return
            const target = (node?.nodeType === Node.TEXT_NODE ? node.parentElement : node)?.closest?.("td,th")
            if (!target || !editor.domElement?.contains(target)) return hide()
            if (target === cell) return
            const table = target.closest("table")
            if (table !== cell?.closest("table")) {
                if (table.querySelector("[rowspan],[colspan]") || Array.from(table.rows).some(row => row.cells.length !== target.parentElement.cells.length)) return hide()
                observer.disconnect()
                observer.observe(table)
            }
            cell = target
            place()
        }
        return {
            oncreate({ dom, attrs }) {
                bar = dom
                editor = attrs.editor
                const options = { capture: true, signal: listeners.signal }
                bar.closest("#mail-editor").addEventListener("keydown", event => deleteEmptyTable(editor, event), options)
                document.addEventListener("pointerover", event => show(event.target), options)
                document.addEventListener("selectionchange", () => show(document.getSelection().anchorNode), options)
                document.addEventListener("scroll", place, options)
                window.addEventListener("resize", place, options)
            },
            onremove() {
                listeners.abort()
                observer.disconnect()
            },
            view({ attrs: { text, icon, createDropdown, run } }) {
                function control(row, append) {
                    const add = row ? text.addRow : text.addColumn
                    const label = append ? add : row ? text.rows : text.columns
                    const axis = row ? "row" : "column"
                    function click(event) {
                        const target = cell
                        const change = remove => run(() => editTable(editor, target, row, remove, append))
                        if (append) return change(false)
                        const count = row ? target.closest("table").rows.length : target.parentElement.cells.length
                        const buttons = [{ label: lang.makeTranslation("mtep-add-" + axis, add), icon: "Plus", click: () => change(false) }]
                        if (count > 1) buttons.push({ label: lang.makeTranslation("mtep-delete-" + axis, row ? text.deleteRow : text.deleteColumn),
                            icon: "TrashOutline", click: () => change(true) })
                        createDropdown({ width: 210, lazyButtons: () => buttons })(null, event.currentTarget)
                    }
                    return m("button", { type: "button", class: axis + (append ? " append" : " handle"), title: label,
                        "aria-label": label, "aria-haspopup": append ? undefined : "menu",
                        onmousedown: event => event.preventDefault(), onclick: click }, icon(append ? "Plus" : "More"))
                }
                return m(".bt-mtep-edges", { popover: "manual", role: "group", "aria-label": text.table }, [
                    control(true, false), control(false, false), control(true, true), control(false, true),
                ])
            },
        }
    }
    return { TablePicker, TableEdges }
}
