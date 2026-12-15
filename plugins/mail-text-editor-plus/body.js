export function textToHtml(text) {
    return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replace(/\r\n?|\n/g, "<br>")
}

export function htmlToText(html) {
    const template = document.createElement("template")
    template.innerHTML = html
    function children(parent) {
        let result = ""
        let afterBlock = false
        for (const node of parent.childNodes) {
            const value = render(node)
            if (!value) continue
            const block = /^(DIV|P|PRE|BLOCKQUOTE|LI|UL|OL|TABLE|TR|H[1-6])$/.test(node.nodeName)
            if ((block || afterBlock) && result && !result.endsWith("\n")) result += "\n"
            result += value
            afterBlock = block
        }
        return result
    }
    function render(node) {
        if (node.nodeType === Node.TEXT_NODE) return node.data
        const tag = node.tagName
        if (!tag || node.hidden || ["SCRIPT", "STYLE", "TEMPLATE"].includes(tag)) return ""
        if (tag === "BR") return "\n"
        if (tag === "IMG") return node.alt
        const value = children(node)
        if (tag === "BLOCKQUOTE") return value.replace(/\n$/, "").split("\n").map(line => "> " + line).join("\n")
        if (tag === "LI") {
            const list = node.parentElement
            const index = Array.from(list.children).indexOf(node)
            return (list.tagName === "OL" ? (list.start + index) + ". " : "- ") + value
        }
        if (tag === "A") {
            const url = node.getAttribute("href") || ""
            if (/^(https?:\/\/|mailto:)/i.test(url) && url !== value.trim()) return value + " (" + url + ")"
        }
        if ((tag === "TD" || tag === "TH") && node.nextElementSibling) return value + "\t"
        return value
    }
    return children(template.content).replaceAll("\u00a0", " ").replaceAll("\u200b", "")
}
