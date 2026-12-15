export function plainBody(html, ignoreQuotes = false) {
	const template = document.createElement("template")
	template.innerHTML = html
	const lines = []
	let line = ""
	const flush = () => { lines.push(line); line = "" }
	const blocks = new Set(["DIV", "P", "PRE", "BLOCKQUOTE", "LI", "TR", "H1", "H2", "H3", "H4", "H5", "H6"])
	function visit(node) {
		if (node.nodeType === 3) { line += node.data; return }
		if (node.nodeType !== 1 || node.hidden || ["SCRIPT", "STYLE", "TEMPLATE"].includes(node.tagName)) return
		if (ignoreQuotes && (node.tagName === "BLOCKQUOTE" || node.classList.contains("tutanota_quote"))) { line += "\uFFFC"; return }
		if (node.tagName === "BR") { flush(); return }
		if (node.tagName === "IMG") { line += ignoreQuotes ? "\uFFFC" : node.getAttribute("alt") || ""; return }
		const block = blocks.has(node.tagName)
		if (block && line) flush()
		for (const child of node.childNodes) visit(child)
		if (!ignoreQuotes && node.tagName === "A") {
			const href = node.getAttribute("href") || ""
			if (/^(https?:\/\/|mailto:)/i.test(href) && href !== node.textContent.trim()) line += " <" + href + ">"
		}
		if (node.tagName === "TD" || node.tagName === "TH") line += "\t"
		if (block && line) flush()
	}
	for (const child of template.content.childNodes) visit(child)
	if (line) flush()
	return lines.join("\n").replace(/\u00a0/g, " ")
}

export function inlineArmor(html) {
	if (!html?.includes("-----BEGIN PGP MESSAGE-----")) return null
	const lines = plainBody(html, true).trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean)
	if (lines.shift() !== "-----BEGIN PGP MESSAGE-----" || lines.pop() !== "-----END PGP MESSAGE-----") return null
	const headers = []
	while (lines.length && /^[\w-]+: /.test(lines[0])) headers.push(lines.shift())
	if (!lines.length || !lines.every(line => /^[A-Za-z0-9+/=]+$/.test(line))) return null
	return ["-----BEGIN PGP MESSAGE-----", ...headers, "", ...lines, "-----END PGP MESSAGE-----"].join("\n")
}
