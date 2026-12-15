import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { crypt, inspectPublicKeys } from "./gnupg.mjs"

export async function encryptInline({ body, attachments, addresses, selections, signer, blind, ownKey, signOnly = false }, work, signal) {
	if (typeof body !== "string" || !Array.isArray(attachments)) throw new Error("invalidDraft")
	if (!addresses.length) throw new Error("draftNeedsRecipients")
	const keys = new Map(selections.map(item => [item.address, item]))
	const recipients = [], recipientFiles = []
	for (const address of signOnly ? [] : addresses) {
		const selected = keys.get(address)
		if (!selected?.fingerprint) throw new Error("draftMissingKey")
		if (!selected.certificate) { recipients.push(selected.fingerprint); continue }
		const file = path.join(work, "recipient-" + recipientFiles.length)
		await writeFile(file, selected.certificate, { flag: "wx", mode: 0o600 })
		const certs = await inspectPublicKeys(file, signal)
		if (certs.length !== 1 || !certs[0].usable || certs[0].fingerprint !== selected.fingerprint || !certs[0].addresses.includes(address)) throw new Error("draftMissingKey")
		recipientFiles.push(file)
	}
	if (!signOnly && ownKey && !addresses.some(address => keys.get(address).fingerprint === ownKey)) recipients.push(ownKey)
	async function protect(action, bytes, index, armor, name) {
		const input = path.join(work, "input-" + index)
		const output = path.join(work, "output-" + index)
		await writeFile(input, bytes, { flag: "wx", mode: 0o600 })
		await crypt({ action, input, output, recipients, recipientFiles, signer, armor, hideRecipients: blind, literalName: name, selectedKeys: true }, signal)
		return readFile(output)
	}
	const action = signer ? "signEncrypt" : "encrypt"
	const armored = (await protect(signOnly ? "clearSign" : action, Buffer.from(body, "utf8"), 0, true, "")).toString("utf8").trimEnd()
	const files = []
	for (const [index, file] of attachments.entries()) {
		if (!(file.data instanceof Uint8Array) || typeof file.name !== "string" || !file.name || /[\x00-\x1f\\/]/.test(file.name)) throw new Error("draftFileUnavailable")
		const bytes = await protect(signOnly ? "sign" : action, file.data, index + 1, false, file.name)
		if (signOnly) files.push({ _type: "DataFile", name: file.name, mimeType: file.mimeType, size: file.data.length, data: file.data })
		files.push({ _type: "DataFile", name: file.name + (signOnly ? ".sig" : ".gpg"),
			mimeType: signOnly ? "application/pgp-signature" : "application/octet-stream", size: bytes.length, data: new Uint8Array(bytes) })
	}
	return { armored, files }
}

export async function decryptInline(bytes, work, signal, verifySender) {
	const input = path.join(work, "packet")
	const output = path.join(work, "content")
	await writeFile(input, bytes, { flag: "wx", mode: 0o600 })
	const report = await crypt({ action: "decrypt", input, output, verifySender }, signal)
	return { report, output }
}
