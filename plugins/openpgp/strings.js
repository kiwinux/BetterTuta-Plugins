import ar from "./src/i18n/ar.json" with { type: "json" }
import be from "./src/i18n/be.json" with { type: "json" }
import bg from "./src/i18n/bg.json" with { type: "json" }
import ca from "./src/i18n/ca.json" with { type: "json" }
import cs from "./src/i18n/cs.json" with { type: "json" }
import da from "./src/i18n/da.json" with { type: "json" }
import de from "./src/i18n/de.json" with { type: "json" }
import de_sie from "./src/i18n/de_sie.json" with { type: "json" }
import el from "./src/i18n/el.json" with { type: "json" }
import en from "./src/i18n/en.json" with { type: "json" }
import en_gb from "./src/i18n/en_gb.json" with { type: "json" }
import es from "./src/i18n/es.json" with { type: "json" }
import et from "./src/i18n/et.json" with { type: "json" }
import fa_ir from "./src/i18n/fa_ir.json" with { type: "json" }
import fi from "./src/i18n/fi.json" with { type: "json" }
import fr from "./src/i18n/fr.json" with { type: "json" }
import gl from "./src/i18n/gl.json" with { type: "json" }
import he from "./src/i18n/he.json" with { type: "json" }
import hi from "./src/i18n/hi.json" with { type: "json" }
import hr from "./src/i18n/hr.json" with { type: "json" }
import hu from "./src/i18n/hu.json" with { type: "json" }
import id from "./src/i18n/id.json" with { type: "json" }
import it from "./src/i18n/it.json" with { type: "json" }
import ja from "./src/i18n/ja.json" with { type: "json" }
import ko from "./src/i18n/ko.json" with { type: "json" }
import lt from "./src/i18n/lt.json" with { type: "json" }
import lv from "./src/i18n/lv.json" with { type: "json" }
import nl from "./src/i18n/nl.json" with { type: "json" }
import no from "./src/i18n/no.json" with { type: "json" }
import pl from "./src/i18n/pl.json" with { type: "json" }
import pt_br from "./src/i18n/pt_br.json" with { type: "json" }
import pt_pt from "./src/i18n/pt_pt.json" with { type: "json" }
import ro from "./src/i18n/ro.json" with { type: "json" }
import ru from "./src/i18n/ru.json" with { type: "json" }
import si from "./src/i18n/si.json" with { type: "json" }
import sk from "./src/i18n/sk.json" with { type: "json" }
import sl from "./src/i18n/sl.json" with { type: "json" }
import sr_cyrl from "./src/i18n/sr_cyrl.json" with { type: "json" }
import sv from "./src/i18n/sv.json" with { type: "json" }
import tr from "./src/i18n/tr.json" with { type: "json" }
import uk from "./src/i18n/uk.json" with { type: "json" }
import vi from "./src/i18n/vi.json" with { type: "json" }
import zh from "./src/i18n/zh.json" with { type: "json" }
import zh_hant from "./src/i18n/zh_hant.json" with { type: "json" }

const translations = {
	ar, be, bg, ca, cs, da, de, de_sie, el, en, en_gb,
	es, et, fa_ir, fi, fr, gl, he, hi, hr, hu, id,
	it, ja, ko, lt, lv, nl, no, pl, pt_br, pt_pt, ro,
	ru, si, sk, sl, sr_cyrl, sv, tr, uk, vi, zh, zh_hant,
}
const variants = { fa: "fa_ir", nb: "no", nn: "no", pt: "pt_br", sr: "sr_cyrl", de_x_sie: "de_sie", zh_hk: "zh_hant", zh_tw: "zh_hant", zh_mo: "zh_hant" }

export function labels(locale) {
	let code = locale?.toLowerCase().replaceAll("-", "_")
	while (code) {
		if (Object.hasOwn(translations, code)) return translations[code]
		if (Object.hasOwn(variants, code)) return translations[variants[code]]
		const end = code.lastIndexOf("_")
		if (end < 0) break
		code = code.slice(0, end)
	}
	return en
}

export function mailLabels(locale) {
	const text = labels(locale)
	return { ...text, unknownKey: text.missingSenderKey }
}

export function errorText(error, text) {
	const message = error?.message || String(error)
	const key = message.match(/(?:^|: )([A-Za-z]+)$/)?.[1]
	return key && Object.hasOwn(text, key) ? text[key] : message
}

export function resultText(result, text) {
	const lines = []
	if (result.decrypted) lines.push(text.decrypted)
	for (const sig of result.signatures || []) {
		lines.push(text[sig.state], [sig.user, sig.fingerprint || sig.keyId].filter(Boolean).join(" · "))
		lines.push(sig.state === "valid" && ["fully", "ultimate"].includes(sig.trust) ? text.trusted : text.untrusted)
	}
	if (result.decrypted && !result.signatures.length) lines.push(text.unsigned)
	if (result.saved) lines.push(text.done.replace("{name}", () => result.saved))
	if (result.cancelled) lines.push(text.cancelled)
	return lines.filter(Boolean).join("\n")
}
