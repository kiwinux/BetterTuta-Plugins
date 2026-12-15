import { errorText } from "./strings.js"

export class GnuPGSettings {
	config = { executable: "", home: "", environment: "" }
	busy = false
	dirty = false
	status = ""

	oninit({ attrs: { api, text, redraw } }) {
		void this.perform(redraw, text, async () => {
			const { config, error } = await api.call("main", "gnupgSettings")
			this.config = config
			this.status = error ? text[error] : ""
			this.dirty = Boolean(error)
		})
	}

	async perform(redraw, text, action) {
		this.busy = true
		this.status = ""
		try { await action() }
		catch (error) { this.status = errorText(error, text) }
		finally {
			this.busy = false
			redraw()
		}
	}

	view({ attrs: { api, text, redraw, refreshKeys } }) {
		const { m } = api.modules.get("libs/mithril.js")
		const { lang } = api.modules.get("src/ui/utils/LanguageViewModel.ts")
		const { TertiaryButton, SecondaryButton } = api.modules.get("src/ui/base/buttons/VariantButtons.ts")
		const edit = (field, value) => { this.config = { ...this.config, [field]: value }; this.dirty = true; this.status = "" }
		const perform = action => this.perform(redraw, text, action)
		const button = (component, id, label, action, disabled = false) => m(component, {
			label: lang.makeTranslation(id, label), width: "flex", size: "sm", disabled: this.busy || disabled, onclick: () => perform(action),
		})
		const pathField = (field, label, placeholder) => m(".pgp-path-row", [
			m("label.pgp-field", [m("span.pgp-label", label), m("input[type=text]", { value: this.config[field], placeholder,
				disabled: this.busy, spellcheck: false, oninput: event => edit(field, event.target.value) })]),
			button(TertiaryButton, "openpgpBrowse" + field, text.browse, async () => {
				const selected = await api.call("main", "pickGnuPG", { field, locale: lang.code })
				if (selected) edit(field, selected)
			}),
		])
		return m("section.pgp-section", [
			m("h2.h4", text.gpgSettings),
			m(".pgp-workspace", [
				m("p.pgp-help", text.gpgDefaultsHelp),
				pathField("executable", text.gpgExecutable, text.gpgFindOnPath),
				pathField("home", text.gpgHome, text.gpgDefaultHome),
				m("label.pgp-field", [m("span.pgp-label", text.gpgEnvironment), m("textarea", {
					rows: 3, spellcheck: false, value: this.config.environment, disabled: this.busy,
					oninput: event => edit("environment", event.target.value),
				})]),
				m("p.pgp-help", text.gpgEnvironmentHelp),
				m(".pgp-config-actions", [
					button(TertiaryButton, "openpgpTestGpg", text.testGpg, async () => {
						const { version, binary } = await api.call("main", "checkGnuPG", this.config)
						this.status = version + "\n" + binary
					}),
					button(SecondaryButton, "openpgpSaveGpg", text.saveGpg, async () => {
						this.config = await api.call("main", "saveGnuPG", this.config)
						this.dirty = false
						this.status = text.gpgSaved
						await refreshKeys()
					}, !this.dirty),
				]),
				this.status && m("output.pgp-feedback", { role: "status" }, this.status),
			]),
		])
	}
}
