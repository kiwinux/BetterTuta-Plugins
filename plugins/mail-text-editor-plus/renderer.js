import { htmlToText, textToHtml } from "./body.js"
import { clearFormatting, createRibbon } from "./ribbon.js"
import { labels } from "./strings.js"

const editorPath = "src/applications/mail-app/mail/editor/MailEditor.ts"
const mailMethod = editorPath + "#MailEditor.prototype."
const modelMethod = "src/applications/common/mailFunctionality/SendMailModel.ts#SendMailModel.prototype."
const savedKey = id => "mail-text-editor-plus/format/" + JSON.stringify(id)
const formatControl = Symbol.for("bettertuta.mailTextEditorPlus")
const isFormat = value => value === "html" || value === "plain"

export default {
    async start(api) {
        const { m } = await api.modules.wait("libs/mithril.js")
        const { lang } = await api.modules.wait("src/ui/utils/LanguageViewModel.ts")
        const ribbon = createRibbon(api, m, lang)
        const active = new Map()
        const states = new WeakMap()
        const dialogs = new WeakMap()
        const recovered = new WeakMap()
        let editorClass
        api.modules.on(editorPath, module => { editorClass = module.MailEditor })

        let context
        api.scope.on(document, "contextmenu", event => {
            context = null
            for (const owner of active.keys()) {
                const { editor, sendMailModel } = owner
                if (states.get(sendMailModel).mode !== "html" || !editor.domElement?.contains(event.target) || !editor.isEditable()) continue
                context = { owner, range: editor.squire.getSelection().cloneRange(), id: crypto.randomUUID() }
                break
            }
        }, { capture: true })
        this.messages = {
            formatAction: () => context && { id: context.id, label: labels(lang.code).clear },
            clearFormatting: id => {
                if (context?.id !== id) return
                const { owner, range } = context
                context = null
                if (states.get(owner.sendMailModel).mode === "html") clearFormatting(owner.editor, range)
                m.redraw()
            },
        }

        function remember(id, mode) {
            try {
                if (mode) localStorage.setItem(savedKey(id), mode)
                else localStorage.removeItem(savedKey(id))
            } catch (error) {
                api.log.warn("Could not save the draft format preference", error)
            }
        }

        function synchronizeHtml(owner, state) {
            if (!state.edited || !owner.editor.isAttached()) return
            const model = owner.sendMailModel
            for (const file of model.getAttachments()) {
                if (file.cid) model.getNonInlineAttachmentsCids().add(file.cid)
            }
            owner.editor.setHTML(textToHtml(state.text))
            state.edited = false
        }

        function attach(owner, attrs) {
            if (active.has(owner)) return
            const model = attrs.model
            let state = states.get(model)
            if (!state) {
                const id = model.getDraft()?._id
                const saved = recovered.get(model) ?? (id && localStorage.getItem(savedKey(id)))
                const mode = isFormat(saved) ? saved : model.isPlainTextMail() ? "plain" : "html"
                state = { group: crypto.randomUUID(), mode, text: mode === "plain" ? htmlToText(model.getBody()) : "", edited: false }
                states.set(model, state)
            }
            const mail = model.mailFacade
            const autosave = model.autosaveFacade
            const sending = Object.create(mail, {
                sendDraft: { value: async (draft, recipients, language, sendAt, undo) => {
                    const result = await mail.sendDraft(draft, recipients, language, sendAt, undo, state.mode)
                    if (!sendAt && !(undo && result.sendJob)) remember(draft._id, null)
                    return result
                } },
            })
            const saving = Object.create(autosave, {
                setAutosavedDraftData: { value: data =>
                    autosave.setAutosavedDraftData({ ...data, mailTextEditorPlusFormat: state.mode }) },
            })
            model.mailFacade = sending
            model.autosaveFacade = saving
            const originalExpanded = attrs.doShowToolbar()
            active.set(owner, (restoreEditor = false) => {
                if (context?.owner === owner) context = null
                delete owner[formatControl]
                if (model.mailFacade === sending) model.mailFacade = mail
                if (model.autosaveFacade === saving) model.autosaveFacade = autosave
                if (restoreEditor && state.mode === "plain") synchronizeHtml(owner, state)
                attrs.doShowToolbar(originalExpanded)
                active.delete(owner)
            })
            attrs.doShowToolbar(true)
        }

        function select(owner, mode, plainText) {
            const model = owner.sendMailModel
            const state = states.get(model)
            if (plainText !== undefined) {
                state.text = plainText
                state.edited = true
            } else if (mode === state.mode) return
            else if (mode === "plain") {
                const body = owner.editor.isAttached() ? owner.getBodyHtml(owner.editor.getDOM()) : model.getBody()
                model.setBody(body)
                state.text = htmlToText(body)
                state.edited = false
            } else {
                synchronizeHtml(owner, state)
            }
            state.mode = mode
            if (model.getDraft()) remember(model.getDraft()._id, mode)
            model.markAsChangedIfNecessary(true)
        }

        api.patch.before(mailMethod + "view", (owner, [vnode]) => {
            attach(owner, vnode.attrs)
            const state = states.get(vnode.attrs.model)
            owner[formatControl] = {
                get mode() { return state.mode },
                select: (mode, text) => select(owner, mode, text),
            }
        })
        api.patch.instead(mailMethod + "renderToolbar", () => null)
        api.patch.after(mailMethod + "renderExternalContentBanner", (owner, [attrs], banner) => {
            const model = attrs.model
            const state = states.get(model)
            if (!state) return banner
            const text = labels(lang.code)
            const tabs = ["html", "plain"].map(mode => {
                const request = mode === "html" && owner[formatControl].requestHtml
                return m("label", [
                    m("input", { type: "radio", name: "bt-mtep-format-" + state.group, value: mode, checked: state.mode === mode,
                        onclick: request ? event => { event.preventDefault(); return request() } : undefined,
                        onchange: request ? undefined : () => select(owner, mode) }),
                    m("span", { class: request ? "bt-mtep-restricted" : "" }, text[mode]),
                ])
            })
            return [
                m("section.bt-mtep", { onremove: () => active.get(owner)?.() }, [
                    m(".bt-mtep-format", { role: "radiogroup", "aria-label": text.sendAs }, [m("span", text.sendAs), ...tabs]),
                    state.mode === "html" ? ribbon(owner, text, attrs.doShowToolbar()) : null,
                ]),
                banner,
                state.mode === "plain" ? m("textarea.bt-mtep-plain", {
                    "aria-label": text.body, value: state.text, dir: "auto",
                    oninput: event => {
                        state.text = event.currentTarget.value
                        state.edited = true
                        model.setBody(textToHtml(state.text))
                    },
                }) : null,
            ]
        })
        api.patch.after(mailMethod + "view", (owner, _args, view) => {
            if (states.get(owner.sendMailModel)?.mode !== "plain") return
            const body = view.children.find(child => child?.children?.some?.(vnode => vnode?.tag === owner.editor))
            if (body) body.attrs.className += " bt-mtep-rich-hidden"
        })
        api.patch.after(mailMethod + "getBodyHtml", (owner, _args, html) => {
            const state = states.get(owner.sendMailModel)
            return state?.mode === "plain" && state.edited ? textToHtml(state.text) : html
        })
        api.patch.after(modelMethod + "getSanitizedBody", (model, _args, result) => {
            const state = states.get(model)
            if (state?.mode === "plain") {
                const body = textToHtml(state.text)
                return result.then(() => body)
            }
        })
        for (const method of ["createDraft", "updateDraft"]) {
            api.patch.after(modelMethod + method, (model, _args, result) => {
                const state = states.get(model)
                if (state) return result.then(draft => {
                    remember(draft._id, state.mode)
                    return draft
                })
            })
        }
        api.patch.after("src/ui/base/Dialog.ts#Dialog.editDialog", (_class, [, child, attrs], dialog) => {
            if (child === editorClass) dialogs.set(dialog, attrs.model)
        })
        for (const [method, index] of [["newMailEditorFromLocalDraftData", 2], ["newMailEditorFromDraft", 6]]) {
            api.patch.after(editorPath + "#" + method, (_receiver, args, result) => {
                const mode = args[index]?.mailTextEditorPlusFormat
                if (isFormat(mode)) return result.then(dialog => {
                    const model = dialogs.get(dialog)
                    if (model) recovered.set(model, mode)
                    return dialog
                })
            })
        }
        api.scope.defer(() => {
            for (const release of active.values()) release(true)
            m.redraw()
        })
        m.redraw()
    },
}
