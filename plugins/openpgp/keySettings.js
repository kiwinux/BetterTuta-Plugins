import { servers, serverUrl } from "./keySources.js"
import { keyHelp } from "./view.js"

export class KeySettings {
	address = ""
	error = ""
	busy = false

	async save(api, key, value, redraw) {
		this.busy = true
		this.error = ""
		try {
			await api.settings.set(key, value)
			return true
		} catch (error) {
			this.error = error.message
			return false
		} finally { this.busy = false; redraw() }
	}

	view({ attrs: { api, text, redraw } }) {
		const { m } = api.modules.get("libs/mithril.js")
		const { TertiaryButton } = api.modules.get("src/ui/base/buttons/VariantButtons.ts")
		const { lang } = api.modules.get("src/ui/utils/LanguageViewModel.ts")
		const settings = api.settings.get()
		const entries = servers(settings)
		const save = (key, value) => this.save(api, key, value, redraw)
		const check = (label, checked, change) => m("label.pgp-source-check", [
			m("input[type=checkbox]", { checked, disabled: this.busy, onchange: event => change(event.target.checked) }), label,
		])
		const button = (id, label, click, disabled) => m(TertiaryButton, { label: lang.makeTranslation(id, label),
			width: "flex", size: "sm", disabled: this.busy || disabled, onclick: click })
		const add = async () => {
			let url
			try { url = serverUrl(this.address) } catch { this.error = text.invalidServer; return }
			if (entries.some(item => item.url === url)) { this.error = text.duplicateServer; return }
			if (await save("keyservers", [...entries, { url, enabled: true }])) this.address = ""
		}
		const storage = m("section.pgp-section", [
			m("h2.h4", text.lookupStorage),
			m(".pgp-preference.pgp-key-heading", [
				check(text.saveDiscovered, settings.lookupStorage !== "draft", checked => save("lookupStorage", checked ? "save" : "draft")),
				keyHelp(api, "pgp-storage-help", text.lookupStorage, text.lookupStorageHelp),
			]),
		])
		const discovery = m("section.pgp-section", [
			m("h2.h4.pgp-key-heading", [
				text.discovery, keyHelp(api, "pgp-discovery-help", text.discovery, text.lookupHelp),
			]),
			m(".pgp-workspace", [
				check(text.wkd, settings.wkd === true, checked => save("wkd", checked)),
				m("fieldset.pgp-key-list", [m("legend.pgp-label", text.keyservers), m("div", entries.map((entry, index) =>
					m(".pgp-server-row", { key: entry.url }, [
						check(entry.url, entry.enabled, enabled => save("keyservers", entries.map((e, i) => i === index ? { ...e, enabled } : e))),
						button("openpgpRemove", text.remove, () => save("keyservers", entries.filter((_, i) => index !== i))),
					])))]),
				m("label.pgp-field", [m("span.pgp-label", text.serverUrl), m("input[type=text]", { value: this.address, placeholder: "hkps://keys.openpgp.org",
					disabled: this.busy, oninput: event => { this.address = event.target.value } })]),
				button("openpgpAdd", text.addServer, add, !this.address.trim()),
				this.error && m("output", { role: "alert" }, this.error),
			]),
		])
		return [storage, discovery]
	}
}
