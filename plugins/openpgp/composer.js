import { fingerprint, glyph, keyChoice, keyHelp } from "./view.js"
import { errorText, labels } from "./strings.js"
import { plainBody } from "./mailText.js"
import { sources } from "./keySources.js"

const editorPath = "src/applications/mail-app/mail/editor/MailEditor.ts"
const modelPath = "src/applications/common/mailFunctionality/SendMailModel.ts"
const formatControl = Symbol.for("bettertuta.mailTextEditorPlus")
const recipientsOnly = "recipients-only"

function textToHtml(text) {
	return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replace(/\r?\n/g, "<br>")
}

function recipients(model) {
	const copy = person => ({ name: person.name || "", address: person.address.trim() })
	return { to: model.toRecipients().map(copy), cc: model.ccRecipients().map(copy), bcc: model.bccRecipients().map(copy) }
}

function addresses(groups) {
	return [...new Set([...groups.to, ...groups.cc, ...groups.bcc].map(person => person.address.toLowerCase()))]
}

function matchesAddress(state, key, address) {
	return state.showOtherRecipientKeys || key.addresses.includes(address)
}

function choicesFor(state, address) {
	const choices = new Map()
	for (const key of state.keys) {
		if (matchesAddress(state, key, address)) choices.set(key.fingerprint, key)
	}
	for (const key of state.online.get(address)?.candidates || []) {
		if (key.usable && key.addresses.includes(address)) choices.set(key.fingerprint, key)
		else choices.delete(key.fingerprint)
	}
	return [...choices.values()]
}

function keyFor(state, address) {
	const selected = state.picks.has(address) ? state.picks.get(address) : state.resolved.get(address)
	return selected && choicesFor(state, address).some(key => key.fingerprint === selected) ? selected : ""
}

async function attachment(file, locator) {
	let data = file
	if (file._type === "FileReference") data = await locator.fileApp.readDataFile(file.location)
	else if (file._type !== "DataFile") data = await locator.fileController.getAsDataFile(file)
	if (!(data?.data instanceof Uint8Array)) throw new Error("draftFileUnavailable")
	return { name: file.name, mimeType: file.mimeType || data.mimeType, cid: file.cid || data.cid, data: data.data }
}

export function installComposer(api) {
	const { m } = api.modules.get("libs/mithril.js")
	const { lang } = api.modules.get("src/ui/utils/LanguageViewModel.ts")
	const { SecondaryButton, TertiaryButton } = api.modules.get("src/ui/base/buttons/VariantButtons.ts")
	const states = new WeakMap()
	function confirmFormat(state, key) {
		const { Dialog } = api.modules.get("src/ui/base/Dialog.ts")
		state.confirming = true
		return Dialog.confirm(lang.makeTranslation(key, labels(lang.code)[key])).finally(() => { state.confirming = false })
	}

	function toggle(state, active) {
		state.manual = true
		if (!active) state.lastMode = state.mode
		state.mode = active ? state.lastMode : "off"
		state.open = false
		state.review = null
		state.pasteFor = state.armor = state.feedback = ""
	}

	async function requestHtml(state) {
		if (state.confirming || state.saving || state.importing) return
		if (!await confirmFormat(state, "switchToHtml") || api.scope.signal.aborted || !state.owner) return
		toggle(state, false)
		const control = state.owner[formatControl]
		control?.select("html")
		state.owner.attrs.doShowToolbar(true)
		m.redraw()
	}

	function isHtml(state) {
		const control = state.owner[formatControl]
		return control ? control.mode === "html" : !state.owner.sendMailModel.isPlainTextMail()
	}

	function finishPlain(state) {
		const owner = state.owner
		if (state.plainText !== undefined && owner?.editor.isAttached()) {
			const model = owner.sendMailModel
			for (const file of model.getAttachments()) {
				if (file.cid) model.getNonInlineAttachmentsCids().add(file.cid)
			}
			owner.editor.setHTML(textToHtml(state.plainText))
		}
		state.plainText = undefined
	}

	function ownKeyChoice(state, text) {
		const settings = api.settings.get()
		if (state.mode !== "encrypt" || settings.encryptToSelf !== true) return null
		const fixed = settings.selfKeyMode === "fixed"
		const keys = state.keys.filter(key => key.canDecrypt && (!fixed || key.fingerprint === settings.selfKeyFingerprint))
		const selected = fixed ? settings.selfKeyFingerprint : state.ownKey
		const skip = state.ownKey === recipientsOnly
		const fingerprint = skip ? undefined : keys.find(key => key.fingerprint === selected)?.fingerprint
		const prompt = fixed || !keys.length ? text.ownKeyUnavailable : text.chooseOwnKey
		const value = skip ? recipientsOnly : fingerprint || ""
		return { keys, fixed, value, fingerprint, prompt: value ? "" : prompt }
	}

	const stateOf = model => {
		let state = states.get(model)
		if (!state) {
			state = { signerId: "openpgp-signer-" + crypto.randomUUID(), mode: "off", lastMode: "encrypt", manual: false,
				keys: [], localSigners: [], signer: "", picks: new Map(), reviewed: new Map(), resolved: new Map(), online: new Map(), pins: {},
				open: false, loading: false, saving: false, feedback: "", searching: "", pasteFor: "", armor: "", importing: false }
			states.set(model, state)
		}
		const showOther = api.settings.get().showOtherRecipientKeys === true
		if (state.showOtherRecipientKeys !== showOther) {
			state.showOtherRecipientKeys = showOther
			if (!showOther) {
				for (const [address, selected] of state.picks) {
					if (selected && !choicesFor(state, address).some(key => key.fingerprint === selected)) {
						state.picks.delete(address)
						state.reviewed.delete(address)
					}
				}
			}
		}
		state.sender = model.getSender().trim().toLowerCase()
		state.signers = state.localSigners.filter(key => matchesAddress(state, key, state.sender))
		if (state.signer && !state.signers.some(key => key.fingerprint === state.signer)) state.signer = ""
		return state
	}

	function planFor(model, state) {
		const settings = api.settings.get()
		const lookup = sources(settings)
		const targets = addresses(recipients(model))
		if (state.manual ? state.mode === "off" : settings.autoSign !== true || !lookup.length || !targets.length) return null
		return { mode: state.manual ? state.mode : "automatic", targets, lookup, draftOnly: settings.lookupStorage === "draft",
			sender: model.getSender().trim().toLowerCase(), revision: settings.gnupgRevision, showOtherRecipientKeys: settings.showOtherRecipientKeys === true }
	}

	function cancelPlan(state) {
		if (state.plan?.request && !api.scope.signal.aborted) void api.call("main", "cancelLookup", state.plan.request).catch(() => {})
		state.plan = null
		state.pending = null
		state.searching = ""
		state.loading = false
	}

	function synchronize(model, state, refresh = false) {
		if (state.saving || state.confirming) return
		const plan = planFor(model, state)
		const id = JSON.stringify(plan)
		if (!refresh && state.planId === id) return state.pending
		const changed = state.planId !== id
		const previous = state.plan
		cancelPlan(state)
		state.planId = id
		state.plan = plan
		if (!plan || refresh || !previous || plan.revision !== previous.revision || plan.draftOnly !== previous.draftOnly ||
			JSON.stringify(plan.lookup) !== JSON.stringify(previous.lookup)) state.online.clear()
		if (!state.manual && changed) {
			state.mode = "off"
			state.signer = ""
			state.open = false
		}
		state.resolved.clear()
		if (!plan) return
		for (const address of state.online.keys()) if (!plan.targets.includes(address)) state.online.delete(address)
		for (const address of state.picks.keys()) {
			if (!plan.targets.includes(address)) {
				state.picks.delete(address)
				state.reviewed.delete(address)
			}
		}
		const current = () => !api.scope.signal.aborted && state.plan === plan && JSON.stringify(planFor(model, state)) === id
		state.loading = true
		state.feedback = ""
		state.pending = (async () => {
			const keys = await api.call("main", "keys", { addresses: plan.targets, reloadDiscovery: refresh && plan.targets.length > 0 && plan.lookup.length > 0 })
			if (!current()) return
			state.keys = keys.recipients
			state.localSigners = keys.signers
			state.pins = keys.pins
			state.loading = false
			stateOf(model)
			const text = labels(lang.code)
			if (keys.discoveryError) state.feedback = errorText(new Error(keys.discoveryError), text)
			m.redraw()
			for (const address of plan.targets) {
				if (!current()) return
				const local = state.keys.filter(key => key.addresses.includes(address))
				let remembered = state.pins[address]
				const known = local.length === 1 && (remembered ? local[0].fingerprint === remembered : local[0].trustedAddresses.includes(address))
				const explicit = state.picks.get(address)
				const chosenLocally = explicit && state.keys.some(key => key.fingerprint === explicit)
				if (plan.lookup.length && !state.online.has(address) && (refresh || plan.draftOnly || (!chosenLocally && !known))) {
					state.searching = address
					plan.request = crypto.randomUUID()
					m.redraw()
					try {
						const result = await api.call("main", "lookup", { address, requested:plan.lookup, id:plan.request,
							known: [...local.map(key => key.fingerprint), ...(remembered ? [remembered] : [])] })
						if (!current()) return
						state.online.set(address, result)
						if (!result.candidates.some(key => key.usable && key.addresses.includes(address)) && result.errors.length) {
							const {source, reason} = result.errors.at(-1)
							state.feedback = text.lookupError.replace("{source}", () => source === "wkd" ? "WKD" : source)
								.replace("{reason}", () => errorText(new Error(reason), text))
						}
					} catch (error) {
						if (!current()) return
						state.feedback = errorText(error, text)
					} finally { plan.request = null }
				}
				if (!current()) return
				const matches = choicesFor(state, address).filter(key => key.addresses.includes(address))
				if (!matches.length && (!plan.lookup.length || state.online.get(address)?.errors.length === 0)) {
					state.resolved.set(address, null)
				}
				const reviewed = state.reviewed.get(address)
				if (reviewed && reviewed !== JSON.stringify(matches.map(key => key.fingerprint).sort())) {
					state.picks.set(address, "")
					state.reviewed.delete(address)
				}
				if (matches.length === 1 && !state.picks.has(address)) {
					const key = matches[0]
					const fromSource = state.online.get(address)?.candidates.some(item => item.usable && item.fingerprint === key.fingerprint && item.addresses.includes(address))
					if ((!plan.draftOnly || !plan.lookup.length || fromSource) && (!remembered || remembered === key.fingerprint) &&
						(remembered || fromSource || key.trustedAddresses.includes(address))) {
						if (!remembered) remembered = await api.call("main", "rememberRecipient", {address, fingerprint:key.fingerprint})
						if (!current()) return
						state.pins[address] = remembered
						if (remembered === key.fingerprint) state.resolved.set(address, remembered)
					}
				}
				state.searching = ""
				m.redraw()
			}
			if (plan.mode === "automatic") {
				const eligible = state.signers.some(key => key.addresses.includes(plan.sender)) && plan.targets.every(address => keyFor(state, address))
				if (eligible && state.mode === "off" && isHtml(state)) {
					const confirmed = await confirmFormat(state, "switchToPlain")
					if (!current()) return
					if (!confirmed) {
						state.manual = true
						return false
					}
				}
				state.mode = eligible ? "sign" : "off"
			}
		})().catch(error => {
			if (current()) state.feedback = errorText(error, labels(lang.code))
		}).finally(() => {
			if (state.plan === plan) {
				state.loading = false
				state.searching = ""
				m.redraw()
			}
		})
		return state.pending
	}


	async function importKey(model, state, address, armor) {
		if (state.importing) return
		state.importing = true
		try {
			const previous = keyFor(state, address)
			const imported = await api.call("main", "importKey", { address, armor, locale: lang.code })
			state.pasteFor = ""
			state.armor = ""
			if (imported) {
				state.picks.set(address, previous)
				state.planId = undefined
				await synchronize(model, state)
				if (state.plan?.targets.includes(address)) {
					const text = labels(lang.code)
					state.review = choicesFor(state, address).some(key => imported.includes(key.fingerprint)) ? { address, fingerprints: imported } : null
					state.feedback = state.review ? text.imported : text.importedNoRecipientKey.replace("{address}", () => address)
				}
			}
		} catch (error) { state.feedback = errorText(error, labels(lang.code)) }
		finally { state.importing = false; m.redraw() }
	}

	async function send(model, args, state) {
		if (state.saving) return { success: false, sendJob: null }
		state.saving = true
		const text = labels(lang.code)
		state.feedback = text.working
		m.redraw()
		let wire
		let sent = false
		let stage = "prepareInline"
		const signer = state.signer
		try {
			model.onBeforeSend()
			await model.currentSavePromise
			api.scope.assertActive()
			const groups = recipients(model)
			const signOnly = state.mode === "sign"
			const sender = model.getSender()
			const ownKey = ownKeyChoice(state, text)
			const targets = addresses(groups)
			const selections = targets.map(address => {
				const fingerprint = keyFor(state, address)
				const key = choicesFor(state, address).find(item => item.fingerprint === fingerprint)
				return { address, fingerprint, certificate: key?.certificate, automatic: !state.picks.has(address) }
			})
			let required = ""
			if (!targets.length) required = text.draftNeedsRecipients
			else if (signOnly && !signer) required = text.chooseSigner
			else if (!signOnly) {
				const missing = selections.find(item => !item.fingerprint)
				if (missing) {
					const { address } = missing
					const noMatch = state.resolved.get(address) === null
					required = (noMatch ? text.publicKeyNotFound : text.selectRecipientPublicKey).replace("{address}", () => address)
				}
			}
			if (required || ownKey?.prompt) {
				state.feedback = required
				return { success: false, sendJob: null }
			}
			const originalBody = model.getBody()
			const subject = model.getSubject()
			const files = Array.from(model.getAttachments())
			const locator = api.modules.get("src/applications/mail-app/mailLocator.ts").mailLocator
			const [body, attachments] = await Promise.all([model.getSanitizedBody(), Promise.all(files.map(file => attachment(file, locator)))])
			stage = signOnly ? "signStage" : "encryptStage"
			const { armored, files: protectedFiles } = await api.call("main", "inline", { body: plainBody(body), attachments, signOnly,
				addresses: targets, selections, signer: signer || undefined, blind: groups.bcc.length > 0, ownKey: ownKey?.fingerprint })
			api.scope.assertActive()
			if (originalBody !== model.getBody() || subject !== model.getSubject() || sender !== model.getSender() || signer !== stateOf(model).signer || ownKeyChoice(state, text)?.fingerprint !== ownKey?.fingerprint
				|| JSON.stringify(groups) !== JSON.stringify(recipients(model)) || files.length !== model.getAttachments().length
				|| files.some((f, i) => f !== model.getAttachments()[i]) || model.currentSavePromise) throw new Error("draftChanged")
			const html = textToHtml(armored)
			wire = Object.assign(Object.create(Object.getPrototypeOf(model)), model, {
				body: signOnly ? '<pre style="white-space: pre-wrap">' + html + "</pre>" : html,
				recipients: new Map([...model.recipients].map(([field, list]) => [field, [...list]])),
				attachments: [], onMailChanged: () => {}, currentSavePromise: null,
			})
			wire.attachFiles(protectedFiles)
			wire.markAsChangedIfNecessary(true)
			stage = "sendStage"
			const result = await model.send.call(wire, ...args)
			sent = result.success
			state.feedback = ""
			return result
		} catch (error) {
			state.feedback = text[stage] + " · " + errorText(error, text)
			return { success: false, sendJob: null }
		} finally {
			if (wire?.draft) {
				model.draft = wire.draft
				if (!sent) model.markAsChangedIfNecessary(true)
			}
			state.saving = false
			m.redraw()
		}
	}

	const Controls = {
		onremove({attrs: {model}}) {
			const state = stateOf(model)
			finishPlain(state)
			state.owner = null
			cancelPlan(state)
			state.planId = undefined
			state.online.clear()
			state.resolved.clear()
		},
		view({ attrs: { model } }) {
			const text = labels(lang.code)
			const state = stateOf(model)
			if (state.mode === "off") return null
			const signOnly = state.mode === "sign"
			const groups = recipients(model)
			const targets = addresses(groups)
			const addressList = JSON.stringify(targets)
			if (state.addressList !== addressList) {
				state.addressList = addressList
				state.feedback = ""
				if (!targets.includes(state.focused)) state.focused = ""
				if (!targets.includes(state.pasteFor)) { state.pasteFor = ""; state.armor = "" }
				if (!targets.includes(state.review?.address)) state.review = null
			}
			const missing = targets.filter(address => !keyFor(state, address)).length
			const ownKey = ownKeyChoice(state, text)
			const signingKey = state.signers.find(key => key.fingerprint === state.signer)
			const busy = state.loading || state.saving || state.importing
			const needsKey = signOnly ? !signingKey : missing > 0 || !targets.length || Boolean(ownKey?.prompt)
			let status = text.working
			if (!state.loading) {
				if (signOnly) status = signingKey ? text.signingAs.replace("{name}", () => signingKey.namesByAddress[state.sender] || signingKey.name) : text.chooseSigner
				else if (!targets.length) status = text.draftNeedsRecipients
				else status = (targets.length === 1 ? text.singleKeyCount : text.keyCount)
					.replace("{ready}", targets.length - missing).replace("{total}", targets.length)
			}
			function select(label, value, options, change, attrs = {}) {
				return m("select", { "aria-label": label, value, disabled: busy, onchange: event => change(event.currentTarget.value), ...attrs },
					options.map(([id, name]) => m("option", { key: id, value: id, selected: id === value }, name)))
			}
			async function pick(address, value) {
				state.feedback = ""
				state.armor = ""
				state.review = null
				state.focused = address
				state.pasteFor = value === "paste" ? address : ""
				if (value === "file") return importKey(model, state, address)
				if (value === "paste") return
				state.picks.set(address, value)
				const matches = choicesFor(state,address).filter(key => key.addresses.includes(address))
				if (value) state.reviewed.set(address, JSON.stringify(matches.map(key => key.fingerprint).sort()))
				else state.reviewed.delete(address)
				if (matches.some(key => key.fingerprint === value)) {
					try { state.pins[address] = await api.call("main", "rememberRecipient", {address, fingerprint:value, selected:true}) }
					catch (error) { state.feedback = errorText(error, text) }
					m.redraw()
				}
			}
			function keyRows() {
				const rows = targets.map(address => {
					const field = Object.keys(groups).find(group => groups[group].some(person => person.address.toLowerCase() === address))
					const selected = keyFor(state, address)
					const choices = choicesFor(state, address)
					const matching = choices.filter(key => key.addresses.includes(address))
					const recipientKeys = [["", text.selectKey], ...choices.map(key => [key.fingerprint, keyChoice(key, address)]),
						["paste", text.importPaste], ["file", text.importFile]]
					return m(".pgp-key-row.pgp-recipient", { key: address }, [
						m("small", lang.get(field + "_label")), m("span", address),
						select(address, selected, recipientKeys, value => pick(address, value),
							{ onfocus: () => { state.focused = address } }),
						state.focused === address && selected && m("code.pgp-fingerprint", fingerprint(selected)),
						!selected && (matching.length > 1 || (matching.length && state.pins[address] && state.pins[address] !== matching[0].fingerprint))
							? m("small.pgp-key-conflict", matching.length > 1 ? text.multipleRecipientKeys : text.recipientKeyChanged) : null,
					])
				})
				if (ownKey) {
					const sender = model.getSender().trim()
					const options = ownKey.keys.map(key => [key.fingerprint, keyChoice(key, sender.toLowerCase())])
					if (!ownKey.fixed || !options.length) options.unshift(["", text.selectKey])
					options.push([recipientsOnly, text.recipientsOnly])
					rows.unshift(m(".pgp-key-row", { key: "self" }, [
						m("small", text.myKey), m("span", sender),
						select(text.myKey, ownKey.value, options, value => { state.ownKey = value; state.feedback = "" }, { tabindex: 0 }),
						ownKey.fingerprint && m("code.pgp-fingerprint", fingerprint(ownKey.fingerprint)),
					]))
				}
				return rows.length ? m(".bt-pgp-recipients", { role: "group", "aria-label": text.recipients }, rows) : null
			}
			const review = state.review
			const reviewKeys = review ? choicesFor(state, review.address).filter(key => review.fingerprints.includes(key.fingerprint)) : []
			const helpId = state.signerId + "-help"
			return m("section.bt-pgp-compose", [
				m(".pgp-overview", [
					m("label.pgp-mode", [glyph(api, "KeyOutline"), m("strong", text.title),
						select(text.title, state.mode, [["encrypt", text.encrypt], ["sign", text.signOnly]], mode => {
							state.manual = true
							state.lastMode = state.mode = mode
							state.review = null
							state.pasteFor = state.armor = state.feedback = ""
						})]),
					m("span.pgp-readiness", { role: "status", "data-missing": String(!state.loading && needsKey) }, [
						!state.loading && glyph(api, needsKey ? "ExclamationOutline" : "CircleCheckOutline"), status]),
					m("button.pgp-keys-toggle.state-bg", { type: "button", "aria-expanded": String(state.open),
						onclick: () => { state.open = !state.open } }, [text.manageKeys, glyph(api, "ChevronDown")]),
				m("p.pgp-help", [text.plainText, " · ", signOnly ? text.signNotice : text.encryptNotice]),
				]),
				state.open && m(".pgp-compose-fields", [
					m("p.pgp-help", signOnly ? text.signOnlyHelp : text.composeHelp),
					!signOnly && keyRows(),
					!signOnly && state.pasteFor && m(".pgp-field", [
						m("span", text.importFor.replace("{address}", () => state.pasteFor)),
						m("textarea", { "aria-label": text.importPaste, rows: 4, value: state.armor, disabled: busy,
							oncreate: ({dom}) => dom.focus(), oninput: event => { state.armor = event.target.value } }),
						m(SecondaryButton, { label: lang.makeTranslation("openpgpImport", text.importKey), width: "flex", size: "sm",
							disabled: busy || !state.armor.trim(), onclick: () => importKey(model, state, state.pasteFor, state.armor) }),
						m(TertiaryButton, { label: "cancel_action", width: "flex", size: "sm", disabled: busy,
							onclick: () => { state.pasteFor = state.armor = "" } }),
					]),
					!signOnly && reviewKeys.length > 0 && m(".pgp-field", [
						m("span", text.reviewFor.replace("{address}", () => review.address)),
						...reviewKeys.map(key => m(".pgp-field", [
							m("span", key.namesByAddress[review.address] || key.name), m("code.pgp-fingerprint", fingerprint(key.fingerprint)),
							m(SecondaryButton, { label: lang.makeTranslation("openpgpUse", text.useKey), width: "flex", size: "sm",
								disabled: busy, onclick: () => pick(review.address, key.fingerprint) }),
						])),
					]),
					m(".pgp-field", [
						m(".pgp-key-heading", [
							m("label.pgp-field-title", { for: state.signerId }, text.composerSigningKey),
							keyHelp(api, helpId, text.signingKeyHelpLabel, text.signingKeyHelp),
						]),
						select(text.composerSigningKey, state.signer, [["", signOnly ? text.selectKey : text.noSigning], ...state.signers.map(key => [key.fingerprint, keyChoice(key, state.sender)])],
							value => { state.manual = true; state.signer = value; state.feedback = "" }, { id: state.signerId, tabindex: 0 }),
						state.signer && m("code.pgp-fingerprint", fingerprint(state.signer)),
					]),
					m(".pgp-compose-actions", m(SecondaryButton, { label: lang.makeTranslation("openpgpComposeKeys", text.refresh),
						icon: "Refresh", width: "flex", size: "sm", disabled: busy, onclick: () => synchronize(model, state, true) })),
				]),
				m("output.pgp-feedback", { role: "status" }, targets.includes(state.searching)
					? text.searching.replace("{address}", () => state.searching) : state.feedback || (!state.loading && ownKey?.prompt)),
			])
		},
	}
	api.settings.subscribe(() => m.redraw())
	api.scope.defer(() => m.redraw())
	api.patch.instead(editorPath + "#MailEditor.prototype.view", (owner, args, next) => {
		const state = stateOf(owner.sendMailModel)
		state.owner = owner
		synchronize(owner.sendMailModel, state)
		const control = owner[formatControl]
		if (state.mode === "off") finishPlain(state)
		else if (control) {
			control.select("plain", state.plainText)
			state.plainText = undefined
			control.requestHtml = () => requestHtml(state)
		}
		return next(args)
	})
	api.patch.instead(editorPath + "#MailEditor.prototype.renderToolbar", (owner, args, next) =>
		stateOf(owner.sendMailModel).mode === "off" ? next(args) : null)
	api.patch.after(editorPath + "#MailEditor.prototype.getBodyHtml", owner => {
		const text = states.get(owner.sendMailModel)?.plainText
		if (text !== undefined) return textToHtml(text)
	})
	api.patch.after(editorPath + "#MailEditor.prototype.renderExternalContentBanner", (owner, _args, banner) => {
		const model = owner.sendMailModel
		const state = stateOf(model)
		if (state.mode === "off" || owner[formatControl]) return banner
		return m("textarea.pgp-plain", {
			"aria-label": lang.get("mailBody_label"), dir: "auto",
			value: state.plainText ?? plainBody(model.getBody()),
			oninput: event => {
				state.plainText = event.currentTarget.value
				model.setBody(textToHtml(state.plainText))
			},
		})
	})
	api.patch.after(editorPath + "#MailEditor.prototype.view", (_, [{attrs: {model}}], view) => {
		const state = stateOf(model)
		const text = labels(lang.code)
		const rowIndex = view.children.findIndex(node => node?.children?.some?.(item => item?.attrs?.label === "attachFiles_action"))
		const toolbar = view.children[rowIndex].children
		const index = toolbar.findIndex(node => ["sendLater_action", "openTemplatePopup_msg", "showRichTextToolbar_action", "attachFiles_action"].includes(node?.attrs?.title ?? node?.attrs?.label))
		const { ToggleButton } = api.modules.get("src/ui/base/buttons/ToggleButton.ts")
		toolbar.splice(index, 0, m(ToggleButton, { title: lang.makeTranslation("openpgpToggle", text.title), icon: "KeyFilled",
			size: toolbar[index].attrs.size, toggled: state.mode !== "off", onToggled: async (active, event) => {
				event.stopPropagation()
				if (state.importing || state.saving || state.confirming) return
				if (active && isHtml(state) && !await confirmFormat(state, "switchToPlain")) return
				if (api.scope.signal.aborted || !state.owner) return
				toggle(state, active)
				m.redraw()
			} }))
		if (state.mode !== "off") {
			const format = toolbar.find(node => node?.attrs?.title === "showRichTextToolbar_action")
			if (format) Object.assign(format.attrs, {
				style: { opacity: .5 }, toggled: false,
				onToggled: (_, event) => { event.stopPropagation(); return requestHtml(state) },
			})
			if (!state.owner[formatControl]) {
				const body = view.children.find(node => node?.children?.some?.(child => child?.tag === state.owner.editor))
				body.attrs.className += " pgp-rich-hidden"
			}
		}
		const subject = view.children[rowIndex - 1].children.find(node => node?.attrs?.label === "subject_label")
		if (state.mode === "encrypt") subject.attrs.helpLabel = () => model.isConfidential() ? text.combinedDelivery : text.pgpDelivery
		else if (!model.isConfidential()) subject.attrs.helpLabel = () => text.noEncryption
		view.children[rowIndex + 1] = m.fragment({}, [view.children[rowIndex + 1], m(Controls, {model})])
	})
	api.patch.instead(modelPath + "#SendMailModel.prototype.send", async (model, args, next) => {
		if (!states.has(model)) return next(args)
		const state = stateOf(model)
		if (state.confirming) return { success: false, sendJob: null }
		const requestedMode = state.mode
		let pending = synchronize(model, state)
		while (pending) {
			if (await pending === false) return { success: false, sendJob: null }
			const current = synchronize(model, state)
			if (current === pending) break
			pending = current
		}
		if (requestedMode !== "off" && state.mode !== requestedMode) return { success: false, sendJob: null }
		return state.mode !== "off" ? send(model, args, state) : next(args)
	})
	m.redraw()
}

