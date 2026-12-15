import { randomBytes } from "node:crypto"
import { MIMEType } from "node:util"
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { crypt } from "./gnupg.mjs"

const crlf = "\r\n"
const digestNames = { 1: "md5", 2: "sha1", 3: "ripemd160", 8: "sha256", 9: "sha384", 10: "sha512", 11: "sha224", 12: "sha3-256", 14: "sha3-512" }
const obsoleteHeaders = new Set(["mime-version", "dkim-signature", "arc-seal", "arc-message-signature", "arc-authentication-results", "authentication-results", "content-length"])

function splitEntity(bytes) {
	const source = bytes.toString("latin1")
	const separator = /\r?\n\r?\n/.exec(source)
	if (!separator) throw new Error("invalidMail")
	const headers = []
	for (const line of source.slice(0, separator.index).split(/\r?\n/)) {
		if (/[\x00-\x08\x0A-\x1F\x7F]/.test(line)) throw new Error("invalidMail")
		if (/^[ \t]/.test(line) && headers.length) {
			headers[headers.length - 1].raw += crlf + line
		} else {
			const name = /^([!-9;-~]+):/.exec(line)?.[1]
			if (!name) throw new Error("invalidMail")
			headers.push({ name: name.toLowerCase(), raw: line })
		}
	}
	return { headers, body: bytes.subarray(separator.index + separator[0].length) }
}

function field(headers, name) {
	const entries = headers.filter(row => row.name === name)
	if (entries.length > 1) throw new Error("invalidMail")
	return entries[0]?.raw.replace(/^[^:]+:/, "").replace(/\r?\n[ \t]+/g, " ").trim()
}

function media(entity) {
	try { return new MIMEType(field(entity.headers, "content-type") || "text/plain") }
	catch { throw new Error("invalidMail") }
}

function entityBytes(headers, body) {
	return Buffer.concat([Buffer.from(headers.join(crlf) + crlf + crlf, "latin1"), body])
}

function partRanges(body, boundary) {
	if (!boundary || boundary.length > 70 || /[\r\n\0]/.test(boundary)) throw new Error("invalidMail")
	const escaped = boundary.replace(/[.*+?^$()|[\]\\]/g, "\\$&")
	const delimiter = new RegExp("(?:^|\\r?\\n)--" + escaped + "(--)?[ \\t]*(?=\\r?\\n|$)", "g")
	const source = body.toString("latin1")
	const result = []
	let start
	for (const match of source.matchAll(delimiter)) {
		if (start !== undefined) result.push([start, match.index])
		if (match[1]) {
			if (result.length) return result
			break
		}
		const after = match.index + match[0].length
		start = after + (source.startsWith(crlf, after) ? 2 : 1)
	}
	throw new Error("invalidMail")
}

function decodedPart(part) {
	const encoding = (field(part.headers, "content-transfer-encoding") || "7bit").toLowerCase()
	if (["7bit", "8bit", "binary"].includes(encoding)) return part.body
	const source = part.body.toString("latin1")
	if (encoding === "base64") {
		const compact = source.replace(/[ \t\r\n]/g, "")
		if (compact.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(compact)) throw new Error("invalidMail")
		return Buffer.from(compact, "base64")
	}
	if (encoding === "quoted-printable") {
		if (/=(?!\r?\n|[A-F0-9]{2})/i.test(source)) throw new Error("invalidMail")
		return Buffer.from(source.replace(/=\r?\n/g, "").replace(/=([A-F0-9]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), "latin1")
	}
	throw new Error("invalidMail")
}

function contentHeaders(headers) {
	const selected = headers.filter(row => row.name.startsWith("content-") && !obsoleteHeaders.has(row.name)).map(row => row.raw)
	if (!field(headers, "content-type")) selected.unshift("Content-Type: text/plain; charset=us-ascii")
	return selected
}

function canonical(bytes) {
	return Buffer.from(bytes.toString("latin1").replace(/\r?\n/g, crlf), "latin1")
}

function transportSafe(bytes) {
	return !/[^\t\r\n\x20-\x7E]|[ \t](?:\r?\n|$)|\r(?!\n)|(?:^|\n)From |[^\r\n]{999}/.test(bytes.toString("latin1"))
}

function transportEntity(entity, headers) {
	const type = media(entity)
	if (!transportSafe(Buffer.from(headers.join(crlf), "latin1"))) throw new Error("transferEncoding")
	if (type.essence === "multipart/signed" || type.essence === "multipart/encrypted") {
		if (!transportSafe(entity.body) || /(?<!\r)\n/.test(entity.body.toString("latin1"))) throw new Error("transferEncoding")
		return entityBytes(headers, entity.body)
	}
	const transfer = (field(entity.headers, "content-transfer-encoding") || "7bit").toLowerCase()
	if (type.essence === "message/rfc822") {
		const nested = splitEntity(decodedPart(entity))
		return entityBytes(headers.filter(line => !/^content-transfer-encoding:/i.test(line)), transportEntity(nested, nested.headers.map(row => row.raw)))
	}
	if (type.type === "multipart") {
		const pieces = []
		let offset = 0
		for (const [start, end] of partRanges(entity.body, type.params.get("boundary"))) {
			pieces.push(canonical(entity.body.subarray(offset, start)))
			const child = splitEntity(entity.body.subarray(start, end))
			pieces.push(transportEntity(child, child.headers.map(row => row.raw)))
			offset = end
		}
		pieces.push(canonical(entity.body.subarray(offset)))
		const body = Buffer.concat(pieces)
		if (!transportSafe(body)) throw new Error("transferEncoding")
		return entityBytes(headers.filter(line => !/^content-transfer-encoding:/i.test(line)), body)
	}
	const wire = canonical(entity.body)
	if (transfer !== "binary" && transfer !== "8bit" && transportSafe(wire)) return entityBytes(headers, wire)
	const decoded = decodedPart(entity)
	const content = type.type === "text" && transfer !== "binary" ? canonical(decoded) : decoded
	const base64 = content.toString("base64").match(/.{1,76}/g)?.join(crlf) || ""
	const encodedHeaders = headers.filter(line => !/^content-transfer-encoding:/i.test(line))
	encodedHeaders.push("Content-Transfer-Encoding: base64")
	return entityBytes(encodedHeaders, Buffer.from(base64))
}

function envelopeHeaders(entity) {
	return entity.headers.filter(row => !row.name.startsWith("content-") && !obsoleteHeaders.has(row.name)).map(row => row.raw)
}

function outerMail(original, type, sections) {
	const boundary = "=_OpenPGP_" + randomBytes(20).toString("hex")
	const headers = envelopeHeaders(original).filter(line => !/^(?:resent-)?bcc:/i.test(line))
	headers.push("MIME-Version: 1.0", "Content-Type: " + type + ";" + crlf + ' boundary="' + boundary + '"')
	const pieces = []
	for (const section of sections) pieces.push(Buffer.from("--" + boundary + crlf), section, Buffer.from(crlf))
	pieces.push(Buffer.from("--" + boundary + "--" + crlf))
	return entityBytes(headers, Buffer.concat(pieces))
}

export async function protectMail(options, signal) {
	return protectEntity(splitEntity(await readFile(options.input)), options, signal)
}

async function protectEntity(original, options, signal) {
	const { action, output, work } = options
	const entity = transportEntity(original, contentHeaders(original.headers))
	const plain = path.join(work, "entity")
	const pgp = path.join(work, "packet")
	await writeFile(plain, entity, { flag: "wx", mode: 0o600 })
	const hideRecipients = original.headers.some(row => ["bcc", "resent-bcc"].includes(row.name))
	const report = await crypt({ ...options, input: plain, output: pgp, armor: true, hideRecipients }, signal)
	const packet = canonical(await readFile(pgp))
	const signed = action === "sign"
	if (signed && !digestNames[report.digestId]) throw new Error("unknownDigest")
	const type = signed ? 'multipart/signed; protocol="application/pgp-signature"; micalg=pgp-' + digestNames[report.digestId] : 'multipart/encrypted; protocol="application/pgp-encrypted"'
	const first = signed ? entity : entityBytes(["Content-Type: application/pgp-encrypted"], Buffer.from("Version: 1"))
	const last = entityBytes(["Content-Type: " + (signed ? "application/pgp-signature" : "application/octet-stream")], packet)
	await writeFile(output, outerMail(original, type, [first, last]), { flag: "wx", mode: 0o600 })
	return report
}

async function inspectEntity(bytes, work, signal, nested = false, verifySender) {
	const entity = splitEntity(bytes)
	const type = media(entity)
	const protocol = type.params.get("protocol")?.toLowerCase()
	const signed = type.essence === "multipart/signed" && protocol === "application/pgp-signature"
	const encrypted = type.essence === "multipart/encrypted" && protocol === "application/pgp-encrypted"
	if (!signed && !encrypted) {
		if (nested) return { body: bytes, report: { decrypted: false, signatures: [] } }
		throw new Error("notPgpMail")
	}
	if (nested && encrypted) throw new Error("nestedEncryption")
	const sections = partRanges(entity.body, type.params.get("boundary")).map(([start, end]) => entity.body.subarray(start, end))
	if (sections.length !== 2) throw new Error("invalidMail")
	const last = splitEntity(sections[1])
	if (signed) {
		if (media(last).essence !== protocol) throw new Error("invalidMail")
		const input = path.join(work, "signed-content")
		const signature = path.join(work, "signature")
		await writeFile(input, sections[0], { flag: "wx", mode: 0o600 })
		await writeFile(signature, decodedPart(last), { flag: "wx", mode: 0o600 })
		return { body: bytes, report: await crypt({ action: "verify", input, signature, verifySender }, signal) }
	}
	const control = splitEntity(sections[0])
	if (media(control).essence !== protocol || !versionOne(decodedPart(control)) || media(last).essence !== "application/octet-stream") throw new Error("invalidMail")
	return decryptPacket(decodedPart(last), work, signal)
}

function versionOne(bytes) {
	return /^Version:[ \t]*1[ \t]*(?:\r?\n)?$/i.test(bytes.toString("latin1"))
}

async function decryptPacket(packet, work, signal, verifySender) {
	const input = path.join(work, "ciphertext")
	const output = path.join(work, "clear-content")
	await writeFile(input, packet, { flag: "wx", mode: 0o600 })
	const report = await crypt({ action: "decrypt", input, output, verifySender }, signal)
	const inner = await inspectEntity(await readFile(output), work, signal, true, verifySender)
	return { body: inner.body, report: { decrypted: true, signatures: [...report.signatures, ...inner.report.signatures] } }
}

export async function openMail({ input, output, work }, signal) {
	const source = await readFile(input)
	const entity = await inspectEntity(source, work, signal)
	if (entity.report.signatures.some(sig => sig.state === "invalid")) return entity.report
	return saveClearEntity(splitEntity(source), entity, output)
}

export async function openReceived({ headers, control, packet }, work, output, signal, verifySender) {
	const original = splitEntity(Buffer.from(headers.replace(/[\r\n]+$/, "") + crlf + crlf, "utf8"))
	const type = media(original)
	if (type.essence === "multipart/signed" && type.params.get("protocol")?.toLowerCase() === "application/pgp-signature") throw new Error("originalNeeded")
	if (type.essence !== "multipart/encrypted" || type.params.get("protocol")?.toLowerCase() !== "application/pgp-encrypted") throw new Error("notPgpMail")
	if (!(control instanceof Uint8Array) || !versionOne(Buffer.from(control))
		|| !(packet instanceof Uint8Array) || !packet.length) throw new Error("missingParts")
	return saveClearEntity(original, await decryptPacket(packet, work, signal, verifySender), output)
}

async function saveClearEntity(original, { body, report }, output) {
	if (report.decrypted) {
		const inner = splitEntity(body)
		const headers = [...envelopeHeaders(original), "MIME-Version: 1.0", ...contentHeaders(inner.headers)]
		await writeFile(output, entityBytes(headers, inner.body), { flag: "wx", mode: 0o600 })
	}
	return report
}
