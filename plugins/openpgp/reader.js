import { enclosedFiles, hasInvalidSignature, MailNotice, mailSignatures, outcomeText, signatureStatus } from "./view.js"
import { errorText, mailLabels, resultText } from "./strings.js"
import { inlineArmor } from "./mailText.js"

export function attachmentType(file) {
	return (file.mimeType || "").split(";", 1)[0].trim().toLowerCase()
}

function originalHeaders(model) {
	const stored = model.mailDetails?.headers
	return stored?.compressedHeaders ?? stored?.headers ?? ""
}

function encryptedType(headers) {
	const type = /^Content-Type:[ \t]*([^\r\n]*)/im.exec(headers.replace(/\r?\n[ \t]+/g, " "))?.[1]
	return !!type && /^multipart\/encrypted(?:\s*;|$)/i.test(type) && /;\s*protocol\s*=\s*(?:"application\/pgp-encrypted"|application\/pgp-encrypted)(?:\s*;|\s*$)/i.test(type)
}

function detect(model, files) {
	const armor = inlineArmor(model.getMailBody?.())
	if (armor) return { armor }
	const headers = originalHeaders(model)
	const control = files.find(file => attachmentType(file) === "application/pgp-encrypted")
	if (!encryptedType(headers) && (headers || !control)) return null
	return { headers, control, packet: files.find(file => attachmentType(file) === "application/octet-stream") }
}

function sameFile(left, right) {
	return left === right || (Array.isArray(left._id) && Array.isArray(right._id) &&
		left._id[0] === right._id[0] && left._id[1] === right._id[1] && left.size === right.size && attachmentType(left) === attachmentType(right))
}

function lookupSender(api, model) {
	if (api.settings.get().autoLookupSender === true && model.isReceivedMail()) return model.getSender().address
}

export async function readMessage(api, model, source, operationId, current) {
	const sender = lookupSender(api, model)
	if (source.armor) return api.call("main", "received", { armor: source.armor, operationId, sender })
	const headers = source.headers || await model.getHeaders()
	if (!current()) return
	if (!headers) throw new Error("noHeaders")
	if (!encryptedType(headers)) throw new Error("notPgpMail")
	const request = { headers, operationId, sender }
	if (source.control && source.packet && model.getAttachments().length === 2) {
		const [version, ciphertext] = await Promise.all([source.control, source.packet].map(file => model.fileController.getAsDataFile(file)))
		if (!current()) return
		request.control = version.data
		request.packet = ciphertext.data
	}
	const report = await api.call("main", "received", request)
	if (!current()) return
	if (report.html && !report.plain) {
		const { getHtmlSanitizer } = await api.modules.wait("src/applications/common/misc/HtmlSanitizer.ts")
		if (!current()) return
		report.plain = getHtmlSanitizer().sanitizeFragment(report.html, { blockExternalContent: true }).fragment.textContent
	}
	return report
}

export async function readFromMenu(api, model) {
	const files = model.getAttachments()
	const source = detect(model, files)
	if (!source) throw new Error("originalNeeded")
	return readMessage(api, model, source, crypto.randomUUID(), () => !api.scope.signal.aborted)
}

export async function finishVerification(api, report) {
	const { signatures } = await api.call("main", "verifyReceived", report.verificationId)
	report.signatures = signatures
	report.verificationId = null
}

export function cancelDecryption(api, id) {
	if (id && !api.scope.signal.aborted) void api.call("main", "cancelDecryption", id).catch(() => {})
}

export function installReader(api) {
	const { m } = api.modules.get("libs/mithril.js")
	const { lang } = api.modules.get("src/ui/utils/LanguageViewModel.ts")
	const notify = message => api.modules.get("src/ui/base/SnackBar.ts").showInfoSnackbar(lang.makeTranslation("openpgpFileResult", message))
	const cache = new WeakMap()
	const visible = new WeakMap()
	class ProtectedBody {
		phase = "prompt"
		request = null
		report = null
		feedback = ""
		saving = false
		automatic = false
		fileResults = new Map()

		oncreate(vnode) { visible.set(vnode.attrs.model, this); this.sync(vnode) }
		onbeforeupdate(next, previous) {
			if (next.attrs.model !== previous.attrs.model || next.attrs.source !== previous.attrs.source) {
				this.cancel()
				visible.delete(previous.attrs.model)
				visible.set(next.attrs.model, this)
				this.report = null
				this.fileResults.clear()
				this.phase = "prompt"
				this.feedback = ""
			}
		}
		onupdate(vnode) { this.sync(vnode) }
		onremove({ attrs }) {
			if (visible.get(attrs.model) === this) visible.delete(attrs.model)
			this.cancel()
		}

		cancel() {
			const pending = this.request
			this.request = null
			cancelDecryption(api, pending)
		}

		sync({ attrs, dom }) {
			this.attrs = attrs
			this.dom = dom
			if (api.scope.signal.aborted) return
			const enabled = api.settings.get().autoDecrypt === true
			if (this.automatic && !enabled && this.phase === "working") {
				this.cancel()
				this.phase = "prompt"
				m.redraw()
			}
			if (enabled && attrs.ready && this.phase === "prompt") void this.decrypt(attrs, true)
		}

		async decrypt({ model, source }, automatic) {
			if (this.phase === "working") return
			this.automatic = automatic
			this.phase = "working"
			this.feedback = ""
			const id = this.request = crypto.randomUUID()
			const current = () => !api.scope.signal.aborted && this.request === id
			m.redraw()
			try {
				const result = await readMessage(api, model, source, id, current)
				if (!current()) return
				this.report = result
				this.phase = result.decrypted && (result.email || result.inline) ? "open" : "error"
				if (this.phase === "error") this.feedback = resultText(result, mailLabels(lang.code))
				if (result.verificationId) {
					m.redraw()
					await finishVerification(api, result)
				}
			} catch (error) {
				if (!current()) return
				cancelDecryption(api, id)
				this.phase = this.report?.verificationId ? "verificationFailed" : "error"
				this.report = null
				this.feedback = errorText(error, mailLabels(lang.code))
			} finally {
				if (current()) { this.request = null; m.redraw() }
			}
		}

		async save(text) {
			if (this.saving) return
			this.saving = true
			try { this.feedback = resultText(await api.call("main", "saveMail", { email: this.report.email, locale: lang.code }), text) }
			catch (error) { this.feedback = errorText(error, text) }
			finally { this.saving = false; m.redraw() }
		}

		async openAttachment(model, file, text) {
			if (this.saving) return
			this.saving = true
			try {
				const { data } = await model.fileController.getAsDataFile(file)
				if (visible.get(model) !== this || api.scope.signal.aborted) return
				const result = await api.call("main", "decryptAttachment", { bytes: data, name: file.name, locale: lang.code, sender: lookupSender(api, model) })
				if (visible.get(model) === this) {
					this.fileResults.set(file, { result })
					notify(result.saved ? text.done.replace("{name}", () => result.saved) : text.cancelled)
				}
			} catch (error) {
				if (visible.get(model) === this) {
					this.fileResults.set(file, { error: errorText(error, text) })
					notify(errorText(error, text))
				}
			}
			finally { this.saving = false; m.redraw() }
		}

		view({ attrs }) {
			const text = mailLabels(lang.code)
			const opened = this.phase === "open"
			const working = this.phase === "working"
			const queued = this.phase === "prompt" && api.settings.get().autoDecrypt === true
			const failing = this.phase === "error" || this.phase === "verificationFailed"
			const state = working || queued ? "working" : failing ? "error" : this.phase
			const title = opened ? text.openStatus + " · " + signatureStatus(this.report, text) :
				this.phase === "verificationFailed" ? this.feedback :
				failing ? [text.readFailed, this.feedback].filter(Boolean).join(" · ") : state === "prompt" ? text.detected : text.decrypting
			const action = state === "prompt" || failing ? {
				label: failing ? text.retryDecrypt : text.decryptMessage,
				disabled: !attrs.ready, click: () => this.decrypt(attrs, false),
			} : null
			return m(".bt-pgp-message", [
				m(MailNotice, { api, text, identity: attrs.source, title, state, action, report: this.report,
					details: opened ? () => [
						m("p", text.decrypted),
						mailSignatures(api, this.report, text),
						this.report.email && !hasInvalidSignature(this.report) && m("button.pgp-notice-action.state-bg", { type: "button", disabled: this.saving || !!this.report.verificationId,
							onclick: () => this.save(text) }, text.saveMail),
						this.feedback && m("output.pgp-feedback", { role: "status" }, this.feedback),
						...Array.from(this.fileResults, ([file, item]) => m("section.pgp-file-result", [
							m("strong", file.name), m("output.pgp-feedback", item.error || outcomeText(item.result, text)),
							item.result && mailSignatures(api, item.result, text),
						])),
					] : null,
				}),
				opened && m(".bt-pgp-clear.selectable", [
					m(".text-prewrap.text-break", this.report.plain),
					enclosedFiles(api, this.report.attachments, text),
				]),
				m("div", { hidden: opened }, attrs.original),
			])
		}
	}
	api.patch.after("src/applications/mail-app/mail/view/MailViewerHeader.ts#MailViewerHeader.prototype.renderAttachmentContainer", (_, [model], bubbles) => {
		const reader = visible.get(model)
		if (reader?.phase !== "open" || !reader.report.inline || reader.report.verificationId) return
		const text = mailLabels(lang.code)
		return bubbles.map(bubble => {
			const file = bubble.attrs?.attachment
			if (!file || !/\.(?:gpg|pgp|asc)$/i.test(file.name)) return bubble
			return m(bubble.tag, { ...bubble.attrs, attachmentExtensionButton: [...bubble.attrs.attachmentExtensionButton, {
				label: text.decryptSave,
				attachmentButtonClicked: () => {
					if (visible.get(model) === reader && !api.scope.signal.aborted) return reader.openAttachment(model, file, text)
				},
			}] }, bubble.children)
		})
	})
	api.patch.after("src/applications/mail-app/mail/view/MailViewer.ts#MailViewer.prototype.renderMailBodySection", (_, [attrs], original) => {
		const model = attrs.mailViewerViewModel
		if (model.didErrorsOccur()) return
		const files = model.getAttachments()
		const headers = originalHeaders(model)
		const body = model.getMailBody?.() || ""
		let entry = cache.get(model)
		if (!entry || body !== entry.body || headers !== entry.headers || files.length !== entry.files.length || !files.every((file, i) => sameFile(file, entry.files[i]))) {
			entry = { files: files.slice(), headers, body, source: detect(model, files) }
			cache.set(model, entry)
		}
		if (!entry.source) return
		return m(ProtectedBody, { key: JSON.stringify(model.getMailId()), model, source: entry.source,
			ready: !model.isLoading() && !model.isLoadingAttachments() && !model.shouldDelayRendering(), original })
	})
	api.settings.subscribe(() => m.redraw())
	api.scope.defer(() => m.redraw())
	return model => {
		const reader = visible.get(model)
		if (!reader) return false
		reader.dom.scrollIntoView({ block: "nearest" })
		if (reader.attrs.ready && ["prompt", "error", "verificationFailed"].includes(reader.phase)) void reader.decrypt(reader.attrs, false)
		return true
	}
}
