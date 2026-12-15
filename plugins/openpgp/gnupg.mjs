import { spawn } from "node:child_process"
import { AsyncLocalStorage } from "node:async_hooks"
import { Buffer } from "node:buffer"
import { access, constants, mkdir, readFile, stat } from "node:fs/promises"
import path from "node:path"
import { sources } from "./keySources.js"

const fingerprint = /^(?:[A-F0-9]{40}|[A-F0-9]{64})$/i
const outcome = new Map([
	["GOODSIG", "unverifiable"], ["BADSIG", "invalid"], ["EXPSIG", "expiredSignature"],
	["EXPKEYSIG", "expiredKey"], ["REVKEYSIG", "revokedKey"], ["ERRSIG", "unverifiable"],
])

const operationSettings = new AsyncLocalStorage()
export function withGnuPG(config, operation) {
	return operationSettings.run(config, operation)
}

export function gpgConfiguration(input = {}) {
	if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("invalidGpgSettings")
	const { executable = "", home = "", environment = "" } = input
	if (![executable, home, environment].every(value => typeof value === "string" && !value.includes("\0"))) throw new Error("invalidGpgSettings")
	const config = { executable: executable.trim(), home: home.trim(), environment }
	if (config.executable && !path.isAbsolute(config.executable)) throw new Error("invalidGpgExecutable")
	if (config.home && !path.isAbsolute(config.home)) throw new Error("invalidGpgHome")
	childEnvironment(config)
	return config
}

function childEnvironment(config) {
	const variable = name => process.platform === "win32" ? name.toUpperCase() : name
	const env = Object.create(null)
	for (const [name, value] of Object.entries(process.env)) env[variable(name)] = value
	for (const line of (config.environment || "").split(/\r?\n/)) {
		if (!line.trim()) continue
		const separator = line.indexOf("=")
		const name = line.slice(0, separator).trim()
		if (separator < 1 || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error("invalidGpgEnvironment")
		env[variable(name)] = line.slice(separator + 1)
	}
	if (config.home) env.GNUPGHOME = config.home
	return env
}

async function isExecutable(file) {
	try {
		await access(file, constants.X_OK)
		return (await stat(file)).isFile()
	} catch (error) {
		if (["ENOENT", "ENOTDIR", "EACCES", "EPERM"].includes(error.code)) return false
		throw error
	}
}

async function findProgram(program, directories) {
	const name = program + (process.platform === "win32" ? ".exe" : "")
	for (const entry of directories) {
		const directory = entry.replace(/^"|"$/g, "")
		if (!path.isAbsolute(directory)) continue
		const candidate = path.join(directory, name)
		if (await isExecutable(candidate)) return candidate
	}
}

async function launchOptions(config) {
	const env = childEnvironment(config)
	if (config.home && !(await stat(config.home).catch(() => null))?.isDirectory()) throw new Error("invalidGpgHome")
	let binary = config.executable
	if (binary) {
		if (!await isExecutable(binary)) throw new Error("invalidGpgExecutable")
	} else {
		binary = await findProgram("gpg", (env.PATH || "").split(path.delimiter))
		if (!binary) throw new Error("gpgMissing")
	}
	return { binary, env }
}

function execute(binary, args, env, signal, cwd) {
	signal?.throwIfAborted()
	return new Promise((resolve, reject) => {
		const child = spawn(binary, args, {
			env, cwd, stdio: ["ignore", "pipe", "pipe"], windowsHide: true, signal,
		})
		const output = []
		let diagnostic = ""
		child.stdout.on("data", chunk => output.push(chunk))
		child.stderr.setEncoding("utf8").on("data", chunk => { diagnostic = (diagnostic + chunk).slice(-4096) })
		let processError
		child.once("error", error => { processError = error })
		child.once("close", (code, termination) => {
			if (processError) reject(processError.code === "ENOENT" ? new Error("gpgMissing") : processError)
			else if (termination || code === null) reject(new Error("gpgInterrupted"))
			else resolve({ binary, code, text: Buffer.concat(output).toString("utf8"), diagnostic: diagnostic.trim() })
		})
	})
}

async function run(args, signal, config = operationSettings.getStore() || {}) {
	signal?.throwIfAborted()
	const { binary, env } = await launchOptions(config)
	const homeArgs = config.home ? ["--homedir", config.home] : []
	return execute(binary, ["--no-options", "--batch", "--no-tty", "--no-auto-key-retrieve", ...homeArgs, ...args], env, signal)
}

export async function reloadKeyDiscovery(signal) {
	const config = operationSettings.getStore() || {}
	const { binary, env } = await launchOptions(config)
	const helper = await findProgram("gpgconf", [path.dirname(binary), ...(env.PATH || "").split(path.delimiter)])
	if (!helper) throw new Error("gpgconfMissing")
	const homeArgs = config.home ? ["--homedir", config.home] : []
	const timeout = AbortSignal.timeout(12000)
	try {
		const result = await execute(helper, [...homeArgs, "--reload", "dirmngr"], env, AbortSignal.any([signal, timeout]))
		if (result.code) throw new Error(result.diagnostic || "reloadDiscoveryFailed")
	} catch (error) {
		if (timeout.aborted) throw new Error("reloadDiscoveryFailed")
		throw error
	}
}

export async function checkGnuPG(config, signal) {
	const timeout = AbortSignal.timeout(10000)
	const checkSignal = signal ? AbortSignal.any([signal, timeout]) : timeout
	let result
	try { result = await run(["--version"], checkSignal, config) }
	catch (error) {
		if (timeout.aborted) throw new Error("gpgCheckTimeout")
		throw error
	}
	const version = result.text.split(/\r?\n/, 1)[0]
	if (result.code || !/^gpg2? \(GnuPG[^)]*\) \S+/.test(version)) throw new Error("invalidGpgExecutable")
	return { binary: result.binary, version }
}

function keyName(value) {
	return Buffer.from(value.replace(/\\x([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))), "latin1").toString("utf8")
}

function displayIdentity(value) {
	return value.replace(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g, " ")
}

function keyRecords(text, secret) {
	const keys = []
	let key
	for (const line of Buffer.from(text, "utf8").toString("latin1").split(/\r?\n/)) {
		const row = line.split(":")
		if (row[0] === "pub" || row[0] === "sec") {
			key = { fingerprint: "", name: "", addresses: [], namesByAddress: {}, trustedAddresses: [], card: false, usable: row[11].includes(secret ? "S" : "E") && !/[reid]/.test(row[1]) }
			keys.push(key)
		}
		if (!key) continue
		if (row[0] === "fpr" && !key.fingerprint) key.fingerprint = row[9]
		if (row[0] === "uid" && !/[rei]/.test(row[1])) {
			const uid = displayIdentity(keyName(row[9]))
			if (!key.name) key.name = uid
			const address = (/<([^<>\s]+@[^<>\s]+)>$/.exec(uid)?.[1] || (/^[^<>\s]+@[^<>\s]+$/.test(uid) ? uid : "")).toLowerCase()
			if (address && !key.addresses.includes(address)) {
				key.addresses.push(address)
				key.namesByAddress[address] = uid
			}
			if (address && ["u", "f"].includes(row[1])) key.trustedAddresses.push(address)
		}
		if (secret && (row[0] === "sec" || row[0] === "ssb")) {
			const card = /^[A-F0-9]{8,}$/i.test(row[14] || "")
			if (card && row[11].includes("s")) key.card = true
			if ((card || row[14] === "+") && row[11].includes("e") && !/[reid]/.test(row[1])) key.canDecrypt = true
		}
	}
	return keys
}

async function keys(secret, signal) {
	const result = await run(["--with-colons", "--fixed-list-mode", secret ? "--list-secret-keys" : "--list-keys"], signal)
	if (result.code) throw new Error(result.diagnostic || "gpgFailed")
	return keyRecords(result.text, secret).filter(key => fingerprint.test(key.fingerprint))
}

export async function listKeys(signal) {
	const [publicKeys, secretKeys] = await Promise.all([keys(false, signal), keys(true, signal)])
	const recipients = publicKeys.filter(key => key.usable)
	const decryptionKeys = new Set(secretKeys.filter(key => key.canDecrypt).map(key => key.fingerprint))
	for (const key of recipients) key.canDecrypt = decryptionKeys.has(key.fingerprint)
	return { recipients, signers: secretKeys.filter(key => key.usable) }
}

export async function inspectPublicKeys(input, signal, config) {
	const preview = await run(["--with-colons", "--fixed-list-mode", "--show-keys", "--", input], signal, config)
	if (preview.code || /^(sec|ssb):/m.test(preview.text)) throw new Error("invalidPublicKey")
	const candidates = keyRecords(preview.text, false)
	if (!candidates.length || candidates.some(key => !fingerprint.test(key.fingerprint))) throw new Error("invalidPublicKey")
	return candidates
}

async function storePublicFile(input, signal, config) {
	const result = await run([...(config ? ["--no-autostart"] : []), "--status-fd", "1", "--import-options", "only-pubkeys", "--import", "--", input], signal, config)
	if (result.code || !result.text.includes("[GNUPG:] IMPORT_OK ")) throw new Error("invalidPublicKey")
	return [...new Set(Array.from(result.text.matchAll(/^\[GNUPG:\] IMPORT_OK \d+ ([A-F0-9]+)\r?$/gm), match => match[1]))]
}

export async function importPublicKey(input, signal, confirm) {
	const candidates = await inspectPublicKeys(input, signal)
	return await confirm(candidates) ? storePublicFile(input, signal) : false
}

async function discoverCertificates(address, requested, getSettings, work, signal, known = []) {
	if (typeof address !== "string" || !/^[^@<>\s\x00-\x1f\x7f]+@[^@<>\s\x00-\x1f\x7f]+$/.test(address)) throw new Error("invalidDraft")
	const config = operationSettings.getStore() || {}
	const { binary, env } = await launchOptions(config)
	const helper = await findProgram("gpg-connect-agent", [path.dirname(binary), ...(env.PATH || "").split(path.delimiter)])
	if (!helper) throw new Error("lookupHelperMissing")
	const homeArgs = config.home ? ["--homedir", config.home] : []
	const scratch = { ...config, home: path.join(work, "certificates") }
	await mkdir(scratch.home, {mode: 0o700})
	const observed = new Set()
	const errors = []
	let index = 0
	for (const source of requested) {
		if (!sources(getSettings()).includes(source)) continue
		signal.throwIfAborted()
		const file = "source-" + index++
		const commands = source === "wkd" ? ["WKD_GET -- " + address] : ["KEYSERVER --clear " + source, "KS_GET -- <" + address + ">"]
		const timeout = AbortSignal.timeout(12000)
		try {
			const result = await execute(helper, [...homeArgs, "--dirmngr", "/datafile " + file, ...commands, "/datafile", "/bye"],
				env, AbortSignal.any([signal, timeout]), work)
			const failure = /^ERR (\d+) ([^\r\n]+)/m.exec(result.text)
			if (failure && [9, 27, 58].includes(Number(failure[1]) % 65536)) continue
			if (result.code || failure) throw new Error(displayIdentity(failure?.[2] || result.diagnostic) || "lookupFailed")
			const input = path.join(work, file)
			const records = await inspectPublicKeys(input, signal, scratch)
			const matches = records.filter(key => key.addresses.includes(address) || known.includes(key.fingerprint) || observed.has(key.fingerprint))
			if (!matches.length) continue
			await storePublicFile(input, signal, scratch)
			for (const key of matches) observed.add(key.fingerprint)
		} catch (error) {
			signal.throwIfAborted()
			errors.push({source, reason: timeout.aborted ? "lookupTimeout" : error.message})
		}
	}
	const candidates = []
	if (observed.size) {
		const local = path.join(work, "local-updates.pgp")
		const merged = await run(["--output", local, "--export", "--", ...observed], signal)
		if (merged.code) throw new Error(merged.diagnostic || "gpgFailed")
		if ((await stat(local).catch(error => { if (error.code !== "ENOENT") throw error }))?.size) {
			await storePublicFile(local, signal, scratch)
		}
		const listed = await run(["--no-autostart", "--with-colons", "--fixed-list-mode", "--list-keys"], signal, scratch)
		if (listed.code) throw new Error(listed.diagnostic || "gpgFailed")
		for (const key of keyRecords(listed.text, false)) {
			if (!observed.has(key.fingerprint) || !fingerprint.test(key.fingerprint)) continue
			const output = path.join(work, key.fingerprint + ".asc")
			const exported = await run(["--no-autostart", "--armor", "--output", output, "--export", "--", key.fingerprint], signal, scratch)
			if (exported.code) throw new Error(exported.diagnostic || "gpgFailed")
			candidates.push({ key, output })
		}
	}
	return { candidates, errors, scratch }
}

export async function lookupCertificates(address, requested, getSettings, work, signal, known) {
	const keep = getSettings().lookupStorage !== "draft"
	const { candidates, errors } = await discoverCertificates(address, requested, getSettings, work, signal, known)
	for (const { key, output } of candidates) {
		if (keep && getSettings().lookupStorage !== "draft") await storePublicFile(output, signal)
		else key.certificate = await readFile(output, "utf8")
	}
	return { candidates: candidates.map(item => item.key), errors }
}

export function senderVerification(sender, getSettings, work, signal) {
	const settings = getSettings()
	if (settings.autoLookupSender !== true || typeof sender !== "string" || !sender.trim()) return
	const requested = sources(settings)
	if (!requested.length) return
	const address = sender.trim().toLowerCase()
	const enabledSettings = () => {
		const current = getSettings()
		return current.autoLookupSender === true ? current : {}
	}
	let lookup
	return async (signed, input, signature) => {
		if (!signed.some(sig => sig.state === "unknownKey")) return
		try {
			lookup ??= discoverCertificates(address, requested, enabledSettings, work, signal)
			const { candidates, scratch } = await lookup
			if (!candidates.length || !enabledSettings().autoLookupSender) return
			const verified = await withGnuPG(scratch, () => crypt({ action: "verify", input, signature }, signal))
			for (const [index, original] of signed.entries()) {
				const checked = verified.signatures[index]
				if (original.state !== "unknownKey" || !checked || checked.keyId !== original.keyId) continue
				if (checked.state === "invalid") {
					Object.assign(original, checked)
					continue
				}
				const match = candidates.find(({ key }) => key.fingerprint === checked.fingerprint && key.addresses.includes(address))
				if (!match) continue
				Object.assign(original, checked)
				const current = enabledSettings()
				if (checked.state === "valid" && current.autoLookupSender && settings.lookupStorage !== "draft" && current.lookupStorage !== "draft") {
					await storePublicFile(match.output, signal)
				}
			}
		} catch {
			signal.throwIfAborted()
		}
	}
}

function signatures(records) {
	const found = []
	let sig
	for (const [tag, ...fields] of records) {
		if (tag === "NEWSIG") {
			sig = { state: "unverifiable", trust: "unknown", fingerprint: "", keyId: "", user: "" }
			found.push(sig)
		}
		if (!sig) continue
		if (outcome.has(tag)) {
			sig.state = outcome.get(tag)
			sig.keyId = fields[0]
			if (tag !== "ERRSIG") sig.user = displayIdentity(fields.slice(1).join(" ").replace(/%([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))))
		} else if (tag === "NO_PUBKEY") {
			sig.state = "unknownKey"
		} else if (tag === "VALIDSIG") {
			sig.fingerprint = fields[9] || fields[0]
			if (sig.state === "unverifiable" && fingerprint.test(sig.fingerprint)) sig.state = "valid"
		} else if (tag.startsWith("TRUST_")) {
			sig.trust = tag.slice(6).toLowerCase()
		}
	}
	return found
}

function statusRecords(result) {
	return result.text.split(/\r?\n/).filter(line => line.startsWith("[GNUPG:] ")).map(line => line.slice(9).split(" "))
}

function checkDecryption(records, unwrapped) {
	const protection = records.filter(row => row[0] === "DECRYPTION_INFO")
	const start = records.findIndex(row => row[0] === "BEGIN_DECRYPTION")
	const end = records.findIndex(row => row[0] === "END_DECRYPTION")
	const plaintext = records.flatMap((row, index) => row[0] === "PLAINTEXT" ? [index] : [])
	const protectedData = protection.length === 1 && (Number(protection[0][1]) > 0 || Number(protection[0][3]) > 0)
	const content = unwrapped ? !plaintext.length : plaintext.length === 1 && plaintext[0] > start && plaintext[0] < end
	if (!records.some(row => row[0] === "DECRYPTION_OKAY") || !protectedData || !content || start < 0 || end <= start
		|| records.some(row => ["BADMDC", "DECRYPTION_FAILED", "NODATA"].includes(row[0]))) {
		throw new Error(records.some(row => row[0] === "NO_SECKEY") ? "noSecretKey" : "decryptionFailed")
	}
}

export async function crypt({ action, input, output, signature, recipients = [], recipientFiles = [], signer, armor = false, hideRecipients = false, literalName, selectedKeys = false, verifySender }, signal) {
	const args = ["--status-fd", "1"]
	if (action === "decrypt" && verifySender) {
		const packet = output + ".pgp"
		const outer = await run([...args, "--unwrap", "--output", packet, "--decrypt", "--", input], signal)
		checkDecryption(statusRecords(outer), true)
		if (outer.code) throw new Error("decryptionFailed")
		input = packet
	}
	if (["sign", "signEncrypt", "clearSign"].includes(action)) {
		if (typeof signer !== "string" || !fingerprint.test(signer)) throw new Error("chooseSigner")
		args.push("--local-user", signer)
	}
	if (action === "encrypt" || action === "signEncrypt") {
		if (!Array.isArray(recipients) || (!recipients.length && !recipientFiles.length) || !recipients.every(id => typeof id === "string" && fingerprint.test(id))) throw new Error("chooseRecipients")
		if (hideRecipients) args.push("--throw-keyids")
		if (selectedKeys) args.push("--trust-model", "always")
		for (const id of new Set(recipients)) args.push("--recipient", id)
		for (const file of recipientFiles) args.push("--recipient-file", file)
	}
	if (armor) args.push("--armor")
	if (literalName !== undefined) args.push("--set-filename", literalName)
	if (action !== "verify") args.push("--output", output)
	const commands = { sign: ["--detach-sign"], clearSign: ["--clear-sign"], signEncrypt: ["--sign", "--encrypt"], encrypt: ["--encrypt"], decrypt: ["--decrypt"], verify: ["--verify"] }
	if (!Object.hasOwn(commands, action)) throw new Error("invalidAction")
	args.push(...commands[action], "--")
	if (action === "verify" && signature) args.push(signature)
	args.push(input)
	const result = await run(args, signal)
	const records = statusRecords(result)
	const has = tag => records.some(row => row[0] === tag)
	const signed = signatures(records)
	const report = { decrypted: false, signatures: signed }
	const created = records.find(row => row[0] === "SIG_CREATED")
	if (created) report.digestId = Number(created[3])
	const processed = result.code === 0 || (signed.some(sig => sig.state !== "valid") && !has("ERROR"))
	if (action === "verify" && signed.length && !has("NODATA") && (result.code === 0 || signed.some(sig => sig.state !== "valid"))) {
		await verifySender?.(signed, input, signature)
		return report
	}
	if (action === "decrypt") {
		if (verifySender) {
			if (has("BEGIN_DECRYPTION") || has("NODATA") || records.filter(row => row[0] === "PLAINTEXT").length !== 1) throw new Error("decryptionFailed")
			if (processed) await verifySender(signed, input)
		} else checkDecryption(records, false)
		report.decrypted = true
		if (processed) return report
	}
	if (result.code || action === "verify"
		|| (["sign", "signEncrypt", "clearSign"].includes(action) && !has("SIG_CREATED"))
		|| ((action === "encrypt" || action === "signEncrypt") && !has("END_ENCRYPTION"))) {
		throw new Error(result.diagnostic || "gpgFailed")
	}
	return report
}
