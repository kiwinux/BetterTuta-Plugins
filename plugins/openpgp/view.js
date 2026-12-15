export function glyph(api, name) {
	const { m } = api.modules.get("libs/mithril.js")
	const { Icon, IconSize } = api.modules.get("src/ui/base/Icon.ts")
	return m(Icon, { icon: name, size: IconSize.PX20, class: "pgp-icon", style: { fill: "currentColor" } })
}

export function keyHelp(api, id, label, message) {
	const { m } = api.modules.get("libs/mithril.js")
	const anchor = "--" + id
	return [
		m("button.pgp-key-help.state-bg", { type: "button", interestfor: id, popovertarget: id,
			style: { anchorName: anchor }, "aria-label": label, "aria-describedby": id }, glyph(api, "InfoOutline")),
		m("span.pgp-key-tip", { id, popover: "hint", role: "tooltip", style: { positionAnchor: anchor } }, message),
	]
}

export function fingerprint(value) {
	return value?.match(/.{1,4}/g)?.join(" ") || ""
}

export function keyChoice(key, address) {
	return [key.namesByAddress?.[address] || key.name, fingerprint(key.fingerprint.slice(-16))].filter(Boolean).join(" · ")
}

export function signatureSummary(report, text) {
	return report.signatures.length ? report.signatures.map(sig => [text[sig.state], sig.user].filter(Boolean).join(" · ")).join("\n") : text.unsigned
}

export function outcomeText(report, text) {
	const parts = []
	if (report.saved) parts.push(text.done.replace("{name}", () => report.saved))
	if (report.cancelled) parts.push(text.cancelled)
	if (report.decrypted && !report.saved) parts.push(text.decrypted)
	if (report.signatures?.length || report.decrypted) parts.push(signatureSummary(report, text))
	return parts.join("\n")
}

class KeyIdentity {
	id = "pgp-identity-" + crypto.randomUUID()

	view({ attrs: { api, text, sig } }) {
		const { m } = api.modules.get("libs/mithril.js")
		if (sig.state === "valid" && ["fully", "ultimate"].includes(sig.trust)) return m("small", text.trusted)
		return m(".pgp-key-heading", [
			m("small", text.untrusted),
			keyHelp(api, this.id, text.untrusted, text.untrustedHelp),
		])
	}
}

export function hasInvalidSignature(report) {
	return report.signatures.some(sig => sig.state === "invalid")
}

function signatureEntries(api, report, text) {
	const { m } = api.modules.get("libs/mithril.js")
	return report.signatures.map(sig => {
		const pending = report.verificationId && sig.state === "unknownKey"
		return m(".pgp-signature", [
			m(".pgp-signature-status", { "data-state": pending ? "pending" : sig.state }, [
				glyph(api, pending ? "KeyOutline" : sig.state === "valid" ? "CircleCheckOutline" : "ExclamationOutline"),
				pending ? text.lookupSenderProgress : text[sig.state],
			]),
			sig.user && m("div", sig.user),
			m("code.pgp-fingerprint", fingerprint(sig.fingerprint || sig.keyId)),
			!pending && m(KeyIdentity, { api, text, sig }),
		])
	})
}

export function signaturesView(api, report, text) {
	const { m } = api.modules.get("libs/mithril.js")
	return report.signatures?.length ? m("details.pgp-signatures", [
		m("summary", [glyph(api, "KeyOutline"), text.signatureDetails, glyph(api, "ChevronDown")]),
		...signatureEntries(api, report, text),
	]) : null
}

export function signatureStatus(report, text) {
	if (report.verificationId) return text.lookupSenderProgress
	const states = report.signatures.map(sig => sig.state)
	const state = ["invalid", "revokedKey", "expiredKey", "expiredSignature", "unverifiable", "unknownKey", "valid"].find(id => states.includes(id))
	return state ? text[state] : text.unsigned
}

export function mailSignatures(api, report, text) {
	const { m } = api.modules.get("libs/mithril.js")
	return m("section.pgp-mail-signatures", [
		m("h5", text.signatureDetails),
		report.signatures.length ? signatureEntries(api, report, text) : m("p", text.unsigned),
	])
}

export class MailNotice {
	expanded = false
	id = "pgp-info-" + crypto.randomUUID()

	onbeforeupdate(next, previous) {
		if (next.attrs.identity !== previous.attrs.identity) this.expanded = false
	}

	view({ attrs: { api, text, title, state, action, details, report } }) {
		const { m } = api.modules.get("libs/mithril.js")
		const { lang } = api.modules.get("src/ui/utils/LanguageViewModel.ts")
		const { SecondaryButton } = api.modules.get("src/ui/base/buttons/VariantButtons.ts")
		const prompt = state === "prompt"
		const invalid = report && hasInvalidSignature(report)
		const verifying = report?.verificationId
		return m("section.bt-pgp-banner", { "aria-label": text.received, "data-state": invalid ? "invalid" : state, "data-verifying": !!verifying }, [
			m(prompt ? ".pgp-decrypt-prompt" : ".pgp-notice-line", [
				verifying ? api.modules.get("src/ui/base/Icon.ts").progressIcon() :
					!prompt && glyph(api, invalid || state === "error" ? "ExclamationOutline" : state === "open" ? "LockOpenOutline" : "GenericLockOutline"),
				prompt ? m("p", { role: "status" }, title) : m("span.pgp-notice-label", { role: invalid ? "alert" : "status", title }, title),
				prompt ? m(SecondaryButton, { label: lang.makeTranslation("openpgpReaderAction", action.label),
					width: "flex", size: "sm", disabled: action.disabled, onclick: action.click }) :
					action && m("button.pgp-notice-action.state-bg", { type: "button", "data-testid": "btn:openpgpReaderAction",
						disabled: action.disabled, onclick: action.click, "aria-label": action.label, title: action.label }, text.retry),
				details && m("button.pgp-notice-action.state-bg", { type: "button", "aria-expanded": String(this.expanded), "aria-controls": this.id,
					onclick: () => { this.expanded = !this.expanded } }, [text.details, glyph(api, this.expanded ? "ChevronUp" : "ChevronDown")]),
			]),
			details && m(".pgp-notice-details", { id: this.id, hidden: !this.expanded }, this.expanded ? details() : null),
		])
	}
}

export function enclosedFiles(api, names, text) {
	if (!names?.length) return null
	const { m } = api.modules.get("libs/mithril.js")
	return m("ul.pgp-enclosed-files", { "aria-label": text.attachments }, names.map(name =>
		m("li.bubble.smaller", { title: name }, [glyph(api, "Paperclip"), m("span.text-ellipsis", name)])))
}
