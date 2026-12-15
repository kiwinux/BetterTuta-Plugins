import { createColorTools } from "./colors.js"
import { createSelectionToolbar } from "./selectionToolbar.js"
import { createTableTools } from "./tables.js"

const blockTags = "div,p,h1,h2,h3,h4,h5,h6"
const formatBlocks = blockTags + ",pre,li,td,th,blockquote"

function restoreCaret(block, offset) {
    const caret = new Range()
    caret.selectNodeContents(block)
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
        const node = walker.currentNode
        if (offset <= node.length) {
            caret.setStart(node, offset)
            break
        }
        offset -= node.length
    }
    caret.collapse(true)
    return caret
}

export function clearFormatting(editor, selection) {
    if (!editor.isAttached() || !editor.isEditable()) return
    const root = editor.getDOM()
    if (!root.contains(selection.commonAncestorContainer)) return
    editor.focus()
    const { squire } = editor
    squire.saveUndoState(selection)
    const range = selection.cloneRange()
    let caretBlock, caretOffset
    if (range.collapsed) {
        const node = range.startContainer
        const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : node
        caretBlock = element.closest("td,th") ?? element.closest(formatBlocks)
        if (!caretBlock || caretBlock === root || !root.contains(caretBlock)) return
        range.setStart(caretBlock, 0)
        caretOffset = range.toString().length
        range.selectNodeContents(caretBlock)
    }
    const blocks = Array.from(root.querySelectorAll(formatBlocks)).filter(block => range.intersectsNode(block))
    const result = new Range()
    let first = true
    for (const block of blocks) {
        const part = new Range()
        part.selectNodeContents(block)
        if (block.contains(range.startContainer)) part.setStart(range.startContainer, range.startOffset)
        if (block.contains(range.endContainer)) part.setEnd(range.endContainer, range.endOffset)
        if (part.collapsed && block.textContent) continue
        const whole = part.toString() === block.textContent
        if (whole) {
            for (const prop of ["color", "background-color", "font", "font-family", "font-size", "font-weight", "font-style",
                "text-decoration", "text-align", "margin-inline-start"]) block.style.removeProperty(prop)
        }
        if (block.querySelector(formatBlocks + ",table")) continue
        squire.removeAllFormatting(part)
        if (whole && block.matches("h1,h2,h3,h4,h5,h6,pre")) {
            const paragraph = squire.createDefaultBlock(Array.from(block.childNodes))
            block.replaceWith(paragraph)
            if (block === caretBlock) caretBlock = paragraph
            part.selectNodeContents(paragraph)
        }
        if (first) result.setStart(part.startContainer, part.startOffset)
        result.setEnd(part.endContainer, part.endOffset)
        first = false
    }
    if (caretBlock) editor.setSelection(restoreCaret(caretBlock, caretOffset))
    else if (!first) editor.setSelection(result)
}

function setHeading(squire, tag) {
    squire.modifyBlocks(fragment => {
        const candidates = blockTags + ",li,td,th"
        for (const block of fragment.querySelectorAll(candidates)) {
            if (block.querySelector(candidates + ",table,ol,ul,blockquote") || block.localName === tag) continue
            const replacement = document.createElement(tag)
            if (block.hasAttribute("dir")) replacement.dir = block.dir
            if (block.hasAttribute("style")) replacement.style.cssText = block.style.cssText
            replacement.append(...block.childNodes)
            if (block.matches("li,td,th")) block.append(replacement)
            else block.replaceWith(replacement)
        }
        return fragment
    })
}

function indent(squire, step) {
    if (squire.hasFormat("LI")) {
        if (step > 0) squire.increaseListLevel()
        else squire.decreaseListLevel()
    } else {
        squire.forEachBlock(block => {
            const amount = Math.max(0, (parseInt(block.style.marginInlineStart, 10) || 0) + step * 24)
            block.style.marginInlineStart = amount ? amount + "px" : ""
        }, true)
    }
}

export function createRibbon(api, m, lang) {
    const selections = new WeakMap()
    const ColorTools = createColorTools(m)
    const SelectionToolbar = createSelectionToolbar(m)
    const { TablePicker, TableEdges } = createTableTools(m, lang)
    return (owner, text, expanded) => {
        const { Icon, IconSize } = api.modules.get("src/ui/base/Icon.ts")
        const { createDropdown } = api.modules.get("src/ui/base/Dropdown.ts")
        const { Dialog } = api.modules.get("src/ui/base/Dialog.ts")
        const { editor } = owner
        const squire = editor.squire
        const info = squire?.getFontInfo() ?? {}
        const icon = name => m(Icon, { icon: name, size: IconSize.PX20, style: { fill: "currentColor" } })
        const divider = () => m("span.bt-mtep-rule", { "aria-hidden": "true" })
        const selection = () => {
            const current = document.getSelection()
            const range = current?.rangeCount ? current.getRangeAt(0) : null
            return (range && editor.getDOM().contains(range.commonAncestorContainer) ? range : squire.getSelection()).cloneRange()
        }
        const rememberSelection = event => { if (squire) selections.set(event.currentTarget, selection()) }
        const takeSelection = control => {
            const range = selections.get(control) ?? selection()
            selections.delete(control)
            return range
        }
        const run = (action, range) => {
            if (api.scope.signal.aborted || !editor.isAttached() || !editor.isEditable()) return
            editor.focus()
            if (range && editor.getDOM().contains(range.commonAncestorContainer)) editor.setSelection(range)
            action()
            m.redraw()
        }
        const button = (label, graphic, action, pressed) => m("button", {
            type: "button", title: label, "aria-label": label, "aria-pressed": pressed,
            disabled: !squire || !editor.isEditable(),
            onpointerdown: rememberSelection, onmousedown: event => event.preventDefault(),
            onclick: event => action(event.currentTarget, takeSelection(event.currentTarget), event),
        }, graphic)
        const command = (label, graphic, action, pressed) => button(label, graphic, (_anchor, range) => run(action, range), pressed)
        const toggle = (label, graphic, tag, enable, disable) => {
            const pressed = squire?.hasFormat(tag) ?? false
            return command(label, graphic, () => squire[pressed ? disable : enable](), pressed)
        }
        const select = (label, value, options, apply) => m("select", {
            title: label, "aria-label": label, value, disabled: !squire, onpointerdown: rememberSelection,
            onchange: event => { const value = event.currentTarget.value; run(() => apply(value), takeSelection(event.currentTarget)) },
        }, options.map(([id, name]) => m("option", { value: id }, name)))
        const menu = (label, graphic, choices, apply) => button(label, graphic, (anchor, range) => {
            createDropdown({ width: 180, lazyButtons: () => choices.map(([id, name]) => ({
                label: lang.makeTranslation("mtep-" + id, name), click: () => run(() => apply(id), range),
            })) })(null, anchor)
        })
        const heading = squire?.getPath().split(">").find(segment => /^H[1-4](?:$|[.#])/.test(segment))?.slice(0, 2).toLowerCase() || "div"
        const family = info.fontFamily?.split(",")[0].replace(/['"]/g, "").trim() || "sans-serif"
        const fonts = [["sans-serif", text.sans], ["serif", text.serif], ["monospace", text.mono], ["Arial", "Arial"], ["Georgia", "Georgia"]]
        if (!fonts.some(([name]) => name === family)) fonts.push([family, family])
        const size = parseFloat(info.fontSize) || 16
        const sizes = [...new Set([10, 12, 14, 16, 18, 20, 24, 32, 48, size])].sort((a, b) => a - b)
        const list = (type, label, graphic, method) => {
            const pressed = squire?.hasFormat(type) ?? false
            return command(label, icon(graphic), () => pressed ? squire.removeList() : squire[method](), pressed)
        }
        const textStyles = () => [
            toggle(text.bold, icon("Bold"), "B", "bold", "removeBold"),
            toggle(text.italic, icon("Italic"), "I", "italic", "removeItalic"),
            toggle(text.underline, icon("Underline"), "U", "underline", "removeUnderline"),
        ]
        const colors = (table = false) => m(ColorTools, { text, squire, icon, info, rememberSelection, takeSelection, run, table, editable: editor.isEditable() })
        const link = graphic => command(text.link, graphic, () => editor.hasStyle("a") ? squire.removeLink() : editor.makeLink())
        const clear = graphic => button(text.clear, graphic, (_anchor, range) => clearFormatting(editor, range))
        const mini = m(SelectionToolbar, { editor, label: text.selectionTools,
            controls: () => [...textStyles(), divider(), colors(), divider(), link(icon("Chainlink")), clear(icon("FormatClear"))] })
        const edges = m(TableEdges, { editor, text, icon, createDropdown, run })
        if (!expanded) return [null, mini, edges]
        const full = m(".bt-mtep-ribbon", [
            m(".bt-mtep-row", { role: "toolbar", "aria-label": text.text }, [
                m("span.bt-mtep-caption", text.text),
                select(text.font, family, fonts, family => squire.setFontFace(family)),
                select(text.size, size, sizes.map(n => [n, n + " px"]), size => squire.setFontSize(size + "px")), divider(),
                ...textStyles(),
                toggle(text.strike, m("s", "S"), "S", "strikethrough", "removeStrikethrough"), divider(),
                colors(), divider(),
                toggle(text.sup, ["x", m("sup", "2")], "SUP", "superscript", "removeSuperscript"),
                toggle(text.sub, ["x", m("sub", "2")], "SUB", "subscript", "removeSubscript"),
                divider(), clear([icon("FormatClear"), text.clear]),
            ]),
            m(".bt-mtep-row", { role: "toolbar", "aria-label": text.layout }, [
                m("span.bt-mtep-caption", text.layout),
                select(text.paragraph, heading, [["div", text.paragraph], ...[1, 2, 3, 4].map(n => ["h" + n, text.heading + " " + n])], tag => setHeading(squire, tag)),
                command(text.quote, "❝", () => squire.hasFormat("BLOCKQUOTE") ? squire.decreaseQuoteLevel() : squire.increaseQuoteLevel(), squire?.hasFormat("BLOCKQUOTE") ?? false),
                command(text.code, icon("Code"), () => squire.toggleCode()), divider(),
                list("UL", text.bullets, "UnorderedList", "makeUnorderedList"), list("OL", text.numbers, "OrderedList", "makeOrderedList"),
                command(text.outdent, "⇤", () => indent(squire, -1)), command(text.indent, "⇥", () => indent(squire, 1)),
                menu(text.align, icon("TextAlignLeft"), ["left", "center", "right", "justify"].map(id => [id, text[id]]), id => squire.setTextAlignment(id)), divider(),
                link([icon("Chainlink"), text.link]),
                button(text.image, icon("PictureOutline"), anchor => owner.imageButtonClickHandler(owner.sendMailModel, anchor.getBoundingClientRect())),
                button(text.video, icon("VideoOutline"), async (_anchor, range) => {
                    const url = (await Dialog.showTextInputDialog({ title: lang.makeTranslation("mtepVideo", text.video), label: "url_label", textFieldType: "url" })).trim()
                    if (URL.canParse(url) && ["http:", "https:"].includes(new URL(url).protocol)) run(() => squire.makeLink(url), range)
                    else await Dialog.message("invalidLink_msg")
                }),
                m(TablePicker, { editor, text, icon, button, run }), colors(true),
            ]),
        ])
        return [full, mini, edges]
    }
}

