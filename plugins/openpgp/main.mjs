import { app, BrowserWindow, dialog } from "electron"
import { randomUUID } from "node:crypto"
import { DatabaseSync } from "node:sqlite"
import { constants } from "node:fs"
import { chmod, copyFile, mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { checkGnuPG, crypt, gpgConfiguration, importPublicKey, listKeys, lookupCertificates, reloadKeyDiscovery, senderVerification, withGnuPG } from "./gnupg.mjs"
import { sources } from "./keySources.js"
import { encryptInline, decryptInline } from "./inline.mjs"
import { openMail, openReceived, protectMail } from "./mime.mjs"
import { labels } from "./strings.js"

function modal(method, options, signal) {
	signal.throwIfAborted()
	const parent = BrowserWindow.getFocusedWindow()
	const opened = parent ? dialog[method](parent, options) : dialog[method](options)
	return new Promise((resolve, reject) => {
		const abort = () => reject(signal.reason)
		signal.addEventListener("abort", abort, { once: true })
		opened.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort))
	})
}

async function saveOutput(file, suggested, inputs, text, signal) {
	const picked = await modal("showSaveDialog", { title: text.save, defaultPath: suggested, properties: ["showOverwriteConfirmation"] }, signal)
	if (picked.canceled) return null
	const target = picked.filePath
	const existing = await stat(target, { bigint: true }).catch(error => {
		if (error.code !== "ENOENT") throw error
	})
	for (const input of inputs) {
		const original = await stat(input, { bigint: true })
		if (existing && original.dev === existing.dev && original.ino === existing.ino) throw new Error("sameFile")
	}
	const stage = await mkdtemp(path.join(path.dirname(target), ".openpgp-"))
	try {
		const next = path.join(stage, "output")
		if (typeof file === "string") await copyFile(file, next, constants.COPYFILE_EXCL)
		else await writeFile(next, file, { flag: "wx", mode: 0o600 })
		await chmod(next, 0o600)
		signal.throwIfAborted()
		await rename(next, target)
	} finally { await rm(stage, { recursive: true, force: true }) }
	return path.basename(target)
}

function outputName(input, mail, action) {
	if (mail) return input.replace(/\.eml$/i, "") + "." + ({ sign: "signed", encrypt: "encrypted", signEncrypt: "signed-encrypted", open: "decrypted" })[action] + ".eml"
	if (action === "sign") return input + ".sig"
	if (action === "decrypt") {
		const plain = input.replace(/\.(?:pgp|gpg|asc)$/i, "")
		return plain === input ? input + ".decrypted" : plain
	}
	return input + ".gpg"
}

async function withWorkspace(task) {
	const work = await mkdtemp(path.join(tmpdir(), "bettertuta-openpgp-"))
	try { return await task(work, path.join(work, "result")) }
	finally { await rm(work, { recursive: true, force: true }) }
}

function checkOutputSignature(report) {
	if (report.decrypted && report.signatures.some(sig => sig.state === "invalid")) throw new Error("invalidDecryptedSignature")
}

async function processFile({ type, action, locale, recipients, signer }, signal) {
	const mail = type === "mail"
	if (type !== "file" && !mail) throw new Error("invalidAction")
	const allowed = mail ? ["sign", "encrypt", "signEncrypt", "open"] : ["sign", "encrypt", "signEncrypt", "verify", "decrypt"]
	if (!allowed.includes(action)) throw new Error("invalidAction")
	const text = labels(locale)
	const pick = async (title, filters) => {
		const result = await modal("showOpenDialog", { title, properties: ["openFile"], filters }, signal)
		return result.canceled ? null : result.filePaths[0]
	}
	const input = await pick(mail ? text.pickMail : text.pickFile, mail ? [{ name: text.emlFiles, extensions: ["eml"] }] : [])
	if (!input) return { cancelled: true }
	const signature = action === "verify" ? await pick(text.pickSignature, []) : null
	if (action === "verify" && !signature) return { cancelled: true }
	return withWorkspace(async (work, output) => {
		const options = { action, input, output, work, signer, recipients, signature }
		let report
		if (mail) report = action === "open" ? await openMail(options, signal) : await protectMail(options, signal)
		else report = await crypt(options, signal)
		if (action === "verify" || (action === "open" && (!report.decrypted || report.signatures.some(sig => sig.state === "invalid")))) return report
		checkOutputSignature(report)
		const saved = await saveOutput(output, outputName(input, mail, action), [input, signature].filter(Boolean), text, signal)
		return { ...report, saved, cancelled: !saved }
	})
}

async function readReceived(request, api, work, output, signal, check) {
	if (typeof request.armor === "string") {
		const { report, output: plain } = await decryptInline(Buffer.from(request.armor, "ascii"), work, signal, check)
		const charset = /^Charset:[ \t]*([\w.-]+)/im.exec(request.armor)?.[1] || "utf-8"
		const bytes = await readFile(plain)
		signal.throwIfAborted()
		let body
		try { body = new TextDecoder(charset, { fatal: true }).decode(bytes) } catch { throw new Error("inlineEncoding") }
		return { ...report, inline: true, plain: body }
	}
	const report = await openReceived(request, work, output, signal, check)
	signal.throwIfAborted()
	const email = new Uint8Array(await readFile(output))
	const { RFC822Parser } = api.modules.get("src/applications/common/desktop/migration/mailparser/RFC822Parser.ts")
	const parsed = await new RFC822Parser().parseSource(Buffer.from(email.buffer, email.byteOffset, email.byteLength))
	signal.throwIfAborted()
	return { ...report, email, plain: parsed.parsedBody.plaintext, html: parsed.parsedBody.plaintext ? "" : parsed.parsedBody.html,
		attachments: parsed.parsedAttachments.map(file => file.filename || file.mimeType) }
}

const operations = {
	async keys(request, api) {
		const keys = await listKeys(api.scope.signal)
		if (request?.addresses) keys.pins = Object.fromEntries(request.addresses.map(address => [address, this.pin.get(address)?.fingerprint || ""]))
		if (request?.reloadDiscovery && sources(api.settings.get()).length) {
			try { await reloadKeyDiscovery(api.scope.signal) }
			catch (error) { keys.discoveryError = error.message }
		}
		return keys
	},
	async lookup({ address, requested, known, id }, api) {
		const task = new AbortController()
		this.lookups.set(id, task)
		try {
			return await withWorkspace(work => lookupCertificates(address, requested, api.settings.get, work,
				AbortSignal.any([api.scope.signal, task.signal]), known))
		} finally { this.lookups.delete(id) }
	},
	async importKey({ armor, address, locale }, api) {
		const signal = api.scope.signal
		const text = labels(locale)
		let file
		if (armor === undefined) {
			const result = await modal("showOpenDialog", { title: text.importFile, properties: ["openFile"] }, signal)
			if (result.canceled) return false
			file = result.filePaths[0]
		} else if (typeof armor !== "string" || !armor.trim().startsWith("-----BEGIN PGP PUBLIC KEY BLOCK-----")) throw new Error("invalidPublicKey")
		return withWorkspace(async (work, input) => {
			if (file) await copyFile(file, input, constants.COPYFILE_EXCL)
			else await writeFile(input, armor.trim(), { mode: 0o600 })
			return importPublicKey(input, signal, async candidates => {
				const detail = candidates.map(key => [
					key.name || text.key, ...key.addresses.filter(email => !key.name.toLowerCase().includes(email)),
					key.fingerprint.match(/.{1,4}/g).join(" "),
				].join("\n")).join("\n\n")
				const result = await modal("showMessageBox", {
					type: "question", title: text.importKey, message: text.confirmKeySave.replace("{address}", () => address),
					detail, buttons: [text.saveToGnuPG, text.cancelImport], defaultId: 1, cancelId: 1, noLink: true, signal,
				}, signal)
				return result.response === 0
			})
		})
	},
	text({ action, value, recipients, signer }, api) {
		if (typeof value !== "string" || !value.length || !["encrypt", "decrypt", "sign", "signEncrypt", "verify"].includes(action)) throw new Error("invalidAction")
		return withWorkspace(async (work, output) => {
			const input = path.join(work, "text")
			await writeFile(input, value, { mode: 0o600 })
			const report = await crypt({ action: action === "sign" ? "clearSign" : action, recipients, signer,
				input, output, armor: true, literalName: "", selectedKeys: true }, api.scope.signal)
			if (action === "verify") return report
			checkOutputSignature(report)
			const bytes = await readFile(output)
			return { ...report, value: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes) }
		})
	},
	inline(request, api) {
		for (const item of request.signOnly ? [] : request.selections) {
			if (item.automatic && this.pin.get(item.address)?.fingerprint !== item.fingerprint) throw new Error("recipientKeyChanged")
		}
		return withWorkspace(work => encryptInline(request, work, api.scope.signal))
	},
	decryptAttachment({ bytes, name, locale, sender }, api) {
		if (!(bytes instanceof Uint8Array) || typeof name !== "string") throw new Error("invalidMail")
		return withWorkspace(async work => {
			const verify = senderVerification(sender, api.settings.get, work, api.scope.signal)
			const { report, output } = await decryptInline(bytes, work, api.scope.signal, verify)
			checkOutputSignature(report)
			const base = path.basename(name).replace(/\.(gpg|pgp|asc)$/i, "").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
			const saved = await saveOutput(output, base || "attachment", [], labels(locale), api.scope.signal)
			return { ...report, saved, cancelled: !saved }
		})
	},
	run(request, api) { return processFile(request, api.scope.signal) },
	async received(request, api) {
		const id = request.operationId ?? Symbol()
		if (this.decryptions.has(id)) throw new Error("invalidAction")
		const task = { controller: new AbortController() }
		const signal = AbortSignal.any([task.controller.signal, api.scope.signal])
		this.decryptions.set(id, task)
		const preview = Promise.withResolvers()
		const finished = withWorkspace(async (work, output) => {
			const verify = senderVerification(request.sender, api.settings.get, work, signal)
			const checks = []
			const check = verify && ((signed, input, signature) => {
				if (signed.some(sig => sig.state === "unknownKey")) checks.push(() => verify(signed, input, signature))
			})
			const report = await readReceived(request, api, work, output, signal, check)
			if (!checks.length || report.signatures.some(sig => sig.state === "invalid")) return report
			if (request.operationId) {
				task.verification = finished
				preview.resolve({ ...report, verificationId: id })
			}
			for (const verifySignature of checks) await verifySignature()
			signal.throwIfAborted()
			return request.operationId ? { signatures: report.signatures } : report
		})
		try { return await Promise.race([preview.promise, finished]) }
		finally { if (!task.verification) this.decryptions.delete(id) }
	},
}

export default {
	async start(api) {
		this.decryptions = new Map()
		this.lookups = new Map()
		const pinsFile = path.join(app.getPath("userData"), "bettertuta-openpgp-recipients.sqlite")
		const db = new DatabaseSync(pinsFile)
		api.scope.defer(() => db.close())
		await chmod(pinsFile, 0o600)
		db.exec("CREATE TABLE IF NOT EXISTS recipients (address TEXT PRIMARY KEY, fingerprint TEXT NOT NULL)")
		this.pin = db.prepare("SELECT fingerprint FROM recipients WHERE address = ?")
		this.firstPin = db.prepare("INSERT OR IGNORE INTO recipients VALUES (?, ?)")
		this.selectedPin = db.prepare("INSERT INTO recipients VALUES (?, ?) ON CONFLICT(address) DO UPDATE SET fingerprint = excluded.fingerprint")
		this.configFile = path.join(app.getPath("userData"), "bettertuta-openpgp-gnupg.json")
		this.gnupg = gpgConfiguration()
		try { this.gnupg = gpgConfiguration(JSON.parse(await readFile(this.configFile, "utf8"))) }
		catch (error) { if (error.code !== "ENOENT") this.configError = "invalidGpgSettings" }
	},
	messages: {
		...Object.fromEntries(Object.entries(operations).map(([name, handle]) => [name, function(value, api) {
			if (this.configError) throw new Error(this.configError)
			return withGnuPG(this.gnupg, () => handle.call(this, value, api))
		}])),
		gnupgSettings() { return { config: this.gnupg, error: this.configError || "" } },
		cancelLookup(id) { this.lookups.get(id)?.abort() },
		rememberRecipient({ address, fingerprint, selected }) {
			if (typeof address !== "string" || !/^[^@<>\s\x00-\x1f]+@[^@<>\s\x00-\x1f]+$/.test(address) ||
				typeof fingerprint !== "string" || !/^(?:[A-F0-9]{40}|[A-F0-9]{64})$/.test(fingerprint)) throw new Error("invalidPublicKey")
			const statement = selected ? this.selectedPin : this.firstPin
			statement.run(address, fingerprint)
			return this.pin.get(address).fingerprint
		},
		async pickGnuPG({ field, locale }, api) {
			const text = labels(locale)
			if (!["home", "executable"].includes(field)) throw new Error("invalidGpgSettings")
			const picked = await modal("showOpenDialog", {
				title: field === "home" ? text.gpgHome : text.gpgExecutable,
				properties: [field === "home" ? "openDirectory" : "openFile"],
			}, api.scope.signal)
			return picked.canceled ? null : picked.filePaths[0]
		},
		checkGnuPG(value, api) { return checkGnuPG(gpgConfiguration(value), api.scope.signal) },
		async saveGnuPG(value, api) {
			const config = gpgConfiguration(value)
			if (config.executable || config.home || config.environment.trim()) await checkGnuPG(config, api.scope.signal)
			const revision = randomUUID()
			const temporary = this.configFile + "." + revision + ".tmp"
			try {
				await writeFile(temporary, JSON.stringify(config), { flag: "wx", mode: 0o600 })
				api.scope.assertActive()
				await rename(temporary, this.configFile)
			} finally { await rm(temporary, { force: true }) }
			this.gnupg = config
			this.configError = ""
			await api.settings.set("gnupgRevision", revision)
			return config
		},
		async verifyReceived(id) {
			const task = this.decryptions.get(id)
			if (!task?.verification) throw new Error("invalidAction")
			try { return await task.verification }
			finally { this.decryptions.delete(id) }
		},
		cancelDecryption(id) {
			this.decryptions.get(id)?.controller.abort()
			this.decryptions.delete(id)
		},
		async saveMail({ email, locale }, api) {
			if (!(email instanceof Uint8Array)) throw new Error("invalidMail")
			const saved = await saveOutput(email, "decrypted.eml", [], labels(locale), api.scope.signal)
			return { saved, cancelled: !saved }
		},
	},
}
