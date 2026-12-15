import { createColorTools } from "./colors.js"
import { createSelectionToolbar } from "./selectionToolbar.js"

const blockTags = "div,p,h1,h2,h3,h4,h5,h6"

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

function insertTable(editor, rows, columns) {
    const cell = '<td style="border:1px solid #888;padding:4px 8px"><br></td>'
    const row = "<tr>" + cell.repeat(columns) + "</tr>"
    editor.insertHTML('<table style="border-collapse:collapse"><tbody>' + row.repeat(rows) + "</tbody></table>")
}

export function createRibbon(api, m, lang) {
    const selections = new WeakMap()
    const ColorTools = createColorTools(m)
    const SelectionToolbar = createSelectionToolbar(m)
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
            onclick: event => action(event.currentTarget, takeSelection(event.currentTarget)),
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
        const colors = () => m(ColorTools, { text, squire, icon, info, rememberSelection, takeSelection, run, editable: editor.isEditable() })
        const link = graphic => command(text.link, graphic, () => editor.hasStyle("a") ? squire.removeLink() : editor.makeLink())
        const mini = m(SelectionToolbar, { editor, label: text.selectionTools,
            controls: () => [...textStyles(), divider(), colors(), divider(), link(icon("Chainlink"))] })
        if (!expanded) return [null, mini]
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
                menu(text.table, [icon("GridOutline"), text.table], ["2×2", "2×3", "3×2", "3×3", "4×4"].map(size => [size, size]), size => {
                    const [rows, columns] = size.split("×").map(Number)
                    insertTable(editor, rows, columns)
                }), divider(),
                command(text.clear, icon("FormatClear"), () => squire.removeAllFormatting()),
            ]),
        ])
        return [full, mini]
    }
}

