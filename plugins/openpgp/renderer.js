import { enclosedFiles, fingerprint, glyph, hasInvalidSignature, keyChoice, keyHelp, MailNotice, mailSignatures, outcomeText, signatureStatus, signaturesView } from "./view.js"
import { errorText, labels, mailLabels, resultText } from "./strings.js"
import { attachmentType, cancelDecryption, finishVerification, installReader, readFromMenu } from "./reader.js"
import { installComposer } from "./composer.js"
import { KeySettings } from "./keySettings.js"
import { GnuPGSettings } from "./gnupgSettings.js"

function language(api) {
	return api.modules.get("src/ui/utils/LanguageViewModel.ts").lang
}

async function showReceived(api, report, lang, text) {
	const { m } = api.modules.get("libs/mithril.js")
	const { Dialog } = api.modules.get("src/ui/base/Dialog.ts")
	const { Keys } = api.modules.get("src/ui/utils/KeyboardKeys.ts")
	api.scope.assertActive()
	let feedback = "", saving = false, closed = false
	const save = async () => {
		if (saving) return
		saving = true
		try { feedback = resultText(await api.call("main", "saveMail", { email: report.email, locale: lang.code }), text) }
		catch (error) { feedback = errorText(error, text) }
		finally { saving = false; m.redraw() }
	}
	const close = () => {
		closed = true
		cancelDecryption(api, report.verificationId)
		api.scope.signal.removeEventListener("abort", close)
		dialog.close()
	}
	const dialog = Dialog.largeDialog({
		middle: lang.makeTranslation("openpgpRead", text.readMail),
		right: () => [
			...(report.email && !report.verificationId && !hasInvalidSignature(report) ? [{ label: lang.makeTranslation("openpgpSaveMail", text.saveMail), click: save, type: "secondary" }] : []),
			{ label: "close_alt", click: close, type: "secondary" },
		],
	}, { view: () => m(".pgp-dialog.selectable", [
		m(MailNotice, { api, text, identity: report, state: "open", report, title: text.openStatus + " · " + signatureStatus(report, text),
			details: () => [m("p", text.decrypted), mailSignatures(api, report, text)] }),
		m("div.text-prewrap.text-break", report.plain),
		enclosedFiles(api, report.attachments, text),
		m("output", { role: "status" }, feedback),
	]) }).setCloseHandler(close).addShortcut({ key: Keys.ESC, exec: close, help: "close_alt" })
	api.scope.signal.addEventListener("abort", close, { once: true })
	dialog.show()
	if (report.verificationId) {
		try { await finishVerification(api, report); m.redraw() }
		catch (error) {
			if (closed) return
			close()
			throw error
		}
	}
}

function receivedAction(api, model, lang, text, reveal) {
	return async () => {
		if (reveal(model)) return
		const { Dialog } = api.modules.get("src/ui/base/Dialog.ts")
		let message
		try {
			const report = await readFromMenu(api, model)
			if (!report) return
			if (report.email || report.inline) {
				await showReceived(api, report, lang, text)
				return
			}
			message = resultText(report, text)
		} catch (error) { message = errorText(error, text) }
		if (!api.scope.signal.aborted) await Dialog.message(lang.makeTranslation("openpgpResult", message))
	}
}

export default {
	async start(api) {
		await Promise.all(["libs/mithril.js", "src/ui/utils/LanguageViewModel.ts", "src/ui/base/buttons/VariantButtons.ts"].map(id => api.modules.wait(id)))
		const reveal = installReader(api)
		installComposer(api)
		api.patch.after("src/applications/mail-app/mail/view/MailViewerUtils.ts#singleMailViewerMoreActions", (_, [model], actions) => {
			const files = model.getAttachments()
			if (!files.some(file => ["application/pgp-encrypted", "application/pgp-signature"].includes(attachmentType(file)))) return
			const lang = language(api)
			const text = mailLabels(lang.code)
			return [{ label: lang.makeTranslation("openpgpReceived", text.received), icon: "KeyFilled", click: receivedAction(api, model, lang, text, reveal) }, ...actions]
		})
	},

	getSettingsPanel(api) {
		const { m } = api.modules.get("libs/mithril.js")
		const { PrimaryButton, SecondaryButton } = api.modules.get("src/ui/base/buttons/VariantButtons.ts")
		const lang = language(api)
		const text = labels(lang.code)
		const root = (api.document || document).createElement("div")
		root.className = "bt-openpgp"
		const panelWindow = root.ownerDocument.defaultView
		let frame = null
		const redraw = () => {
			if (frame !== null || api.scope.signal.aborted) return
			frame = panelWindow.requestAnimationFrame(() => {
				frame = null
				m.render(root, m(panel), redraw)
			})
		}
		let type = "text", action = "encrypt", signer = "", busy = false, status = "", inputText = ""
		let outcome = null
		let keys = { recipients: [], signers: [] }
		let keyRequest = 0
		const recipients = new Set()
		const savePreference = async (key, value) => {
			try { await api.settings.set(key, value) }
			catch (error) { status = errorText(error, text) }
			redraw()
		}
		const preference = key => m("label.pgp-source-check", [
			m("input[type=checkbox]", { checked: api.settings.get()[key] === true, onchange: event => savePreference(key, event.target.checked) }),
			text[key],
		])
		const withHelp = (key, id, help, label = text[key]) => m(".pgp-key-heading", [
			preference(key), keyHelp(api, id, label, help),
		])
		const refresh = async () => {
			const request = ++keyRequest
			const loaded = await api.call("main", "keys")
			if (request !== keyRequest) return
			keys = loaded
			for (const key of recipients) if (!keys.recipients.some(item => item.fingerprint === key)) recipients.delete(key)
			if (!keys.signers.some(item => item.fingerprint === signer)) signer = ""
		}
		const perform = async task => {
			if (busy) return
			busy = true
			outcome = null
			status = text.working
			redraw()
			try { outcome = await task(); status = outcome ? outcomeText(outcome, text) : "" }
			catch (error) { status = errorText(error, text) }
			finally { busy = false; redraw() }
		}
		const select = (label, list, value, change) => m("label.pgp-field", [
			m("span.pgp-label", text[label]),
			m(".pgp-native-select", [
				m("select", { value, "aria-label": text[label], disabled: busy, onchange: event => { status = ""; outcome = null; change(event.target.value) } },
					list.map(([id, name]) => m("option", { key: id, value: id, selected: value === id }, name))),
				glyph(api, "ChevronDown"),
			]),
		])
		const panel = {
			view: () => {
				const settings = api.settings.get()
				const fixed = settings.selfKeyMode === "fixed"
				const ownKeys = keys.recipients.filter(key => key.canDecrypt)
				const chosen = ownKeys.find(key => key.fingerprint === settings.selfKeyFingerprint)
				const encrypt = action === "encrypt" || action === "signEncrypt"
				const sign = action === "sign" || action === "signEncrypt"
				const actions = ["encrypt", "decrypt", "sign", "signEncrypt", "verify"]
				const actionName = id => type === "text" && id === "verify" ? text.verifyText : text[id]
				const selectedSigner = keys.signers.find(key => key.fingerprint === signer)
				let needed = ""
				if (type === "text" && !inputText.length) needed = text.enterText
				else if (encrypt && !recipients.size) needed = keys.recipients.length ? text.chooseRecipients : text.noRecipients
				else if (sign && !signer) needed = keys.signers.length ? text.chooseSigner : text.noSigners
				return [
					m(GnuPGSettings, { api, text, redraw, refreshKeys: async () => {
						keys = { recipients: [], signers: [] }
						recipients.clear()
						signer = ""
						outcome = null
						status = ""
						await refresh()
					} }),
					m("section.pgp-section", [
						m("h2.h4", text.outgoing),
						m(".pgp-preference", [
							withHelp("autoSign", "pgp-outgoing-help", text.autoSignHelp),
							withHelp("encryptToSelf", "pgp-self-key-help", text.encryptToSelfHelp, text.myKey),
							settings.encryptToSelf === true && m("fieldset.pgp-self-key", [
								m("legend.pgp-field-title", text.myKey),
								...["ask", "fixed"].map(mode => m("label.pgp-source-check", [
									m("input[type=radio]", { name: "pgp-self-key-mode", value: mode, checked: fixed === (mode === "fixed"),
										onchange: () => savePreference("selfKeyMode", mode) }),
									mode === "ask" ? text.askEachMessage : text.fixedKey,
								])),
								fixed && m(".pgp-native-select", [
									m("select", { "aria-label": text.myKey, value: chosen?.fingerprint || "", disabled: busy || !ownKeys.length,
										onchange: event => savePreference("selfKeyFingerprint", event.target.value) }, [
										m("option", { value: "", disabled: true }, text.selectKey),
										...ownKeys.map(key => m("option", { value: key.fingerprint }, keyChoice(key))),
									]),
									glyph(api, "ChevronDown"),
								]),
								fixed && chosen && m("code.pgp-fingerprint", fingerprint(chosen.fingerprint)),
								fixed && !chosen && !busy && (!ownKeys.length || settings.selfKeyFingerprint) && m("p.pgp-help", text.ownKeyUnavailable),
							]),
							preference("showOtherRecipientKeys"),
						]),
					]),
					m("section.pgp-section", [
						m("h2.h4", text.readerSettings),
						m(".pgp-preference", [
							preference("autoDecrypt"),
							withHelp("autoLookupSender", "pgp-sender-help", text.autoLookupSenderHelp),
						]),
					]),
					m(KeySettings, { api, text, redraw }),
					m("section.pgp-section", [
						m("h2.h4", text.fileTools),
						m(".pgp-workspace", [
							m("fieldset.pgp-segments", [m("legend.pgp-sr", text.source), ...["text", "file"].map(value =>
								m("label", [
									m("input[type=radio]", { name: "pgp-source", value, checked: type === value, disabled: busy, onchange: () => {
										type = value; action = "encrypt"; status = ""; outcome = null
									} }),
									m("span", [glyph(api, value === "file" ? "FolderOutline" : "TextHeight"), text[value]]),
								]))]),
							select("operation", actions.map(id => [id, actionName(id)]), action, value => { action = value }),
							type === "text" && m("label.pgp-field", [m("span.pgp-label", text.inputText),
								m("textarea", { rows: 5, value: inputText, disabled: busy, oninput: event => {
									inputText = event.target.value; status = ""; outcome = null
								} })]),
							(encrypt || sign) && m(".pgp-key-area", [
								m(".pgp-field-head", [m("h3", text.keys),
									m(SecondaryButton, { label: lang.makeTranslation("openpgpRefresh", text.refresh), width: "flex", size: "sm",
										disabled: busy, onclick: () => perform(refresh) })]),
								encrypt && m("fieldset.pgp-key-list", [
									m("legend.pgp-label", text.recipients),
									m("div", keys.recipients.map(key => m("label.pgp-key-item", { key: key.fingerprint }, [
										m("input[type=checkbox]", { checked: recipients.has(key.fingerprint), disabled: busy, onchange: event => {
											outcome = null; status = ""
											if (event.target.checked) recipients.add(key.fingerprint)
											else recipients.delete(key.fingerprint)
										} }),
										m("span.pgp-key-identity", [m("span", key.name || text.key), m("code.pgp-fingerprint", fingerprint(key.fingerprint))]),
									]))),
									!keys.recipients.length && m("p.pgp-help", text.noRecipients),
								]),
								sign && select("signer", [["", keys.signers.length ? text.selectKey : text.noSigners],
									...keys.signers.map(key => [key.fingerprint, keyChoice(key) + (key.card ? " · " + text.card : "")])], signer, value => { signer = value }),
								selectedSigner && sign && m("code.pgp-fingerprint", fingerprint(signer)),
							]),
							m(".pgp-footer", m(PrimaryButton, { label: lang.makeTranslation("openpgpRun", type === "text" ? actionName(action) : text.run), width: "flex", size: "sm",
								disabled: busy || (type === "file" && Boolean(needed)), onclick: () => {
									if (needed) { status = needed; return }
									return perform(() => type === "text" ? api.call("main", "text", { action, value: inputText, signer, recipients: [...recipients] }) :
										api.call("main", "run", { type, action, signer, recipients: [...recipients], locale: lang.code }))
								} })),
							type === "text" && outcome?.value !== undefined && m("label.pgp-field", [m("span.pgp-label", text.resultText),
								m("textarea", { rows: 6, readonly: true, value: outcome.value })]),
						]),
					]),
					m("output.pgp-feedback", { role: "status", "aria-live": "polite" }, status),
					outcome && signaturesView(api, outcome, text),
				]
			},
		}
		api.scope.defer(api.settings.subscribe(redraw))
		m.render(root, m(panel), redraw)
		api.scope.defer(() => {
			if (frame !== null) panelWindow.cancelAnimationFrame(frame)
			m.render(root, [])
		})
		void perform(refresh)
		return root
	},
}
