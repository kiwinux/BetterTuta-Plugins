import { randomUUID } from "node:crypto"
import { readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs"
import { extname, isAbsolute, join, relative, sep } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../", import.meta.url))
const repository = "https://github.com/kiwinux/BetterTuta-Plugins"
const pluginsDir = join(root, "plugins")
const listFields = ["id", "name", "displayName", "summary", "author", "version", "category", "categoryLabel", "compatible", "strictCompatibility"]
const mediaTypes = new Map([
    [".png", "image/png"], [".jpg", "image/jpeg"], [".jpeg", "image/jpeg"],
    [".webp", "image/webp"], [".gif", "image/gif"], [".ico", "image/x-icon"],
])

function isText(value) {
    return typeof value === "string" && value.trim().length > 0
}

function localizedValues(value) {
    if (typeof value === "string") return [value]
    if (value && typeof value === "object" && Object.hasOwn(value, "en")) return Object.values(value)
    return []
}

function readBlockRules() {
    const { blockedPlugins } = JSON.parse(readFileSync(join(root, "blacklist.json"), "utf8"))
    if (!Array.isArray(blockedPlugins)) throw new Error("blacklist.json must contain a blockedPlugins array")
    for (const rule of blockedPlugins) {
        if (!isText(rule?.id)) throw new Error("Expected a plugin ID in blacklist.json")
        const reasons = localizedValues(rule.reason)
        if (!reasons.length || !reasons.every(isText)) throw new Error(`Missing block reason for ${rule.id}`)
        if (rule.versions !== undefined && !(Array.isArray(rule.versions) && rule.versions.every(isText))) {
            throw new Error(`Invalid blocked versions for ${rule.id}`)
        }
    }
    return blockedPlugins
}

function packageFile(directory, name) {
    const filename = realpathSync(join(directory, name))
    const local = relative(directory, filename)
    if (!local || local === ".." || local.startsWith(".." + sep) || isAbsolute(local)) {
        throw new Error(`File outside plugin folder: ${name}`)
    }
    return filename
}

function catalogIcon(directory, name) {
    const type = mediaTypes.get(extname(name).toLowerCase())
    if (!type) throw new Error(`Unsupported plugin icon: ${name}`)
    try {
        const data = readFileSync(packageFile(directory, name))
        return `data:${type};base64,${data.toString("base64")}`
    } catch (error) {
        if (error.code !== "ENOENT") throw error
    }
}

function catalogEntry(id, rules) {
    const directory = realpathSync(join(pluginsDir, id))
    const plugin = JSON.parse(readFileSync(packageFile(directory, "plugin.json"), "utf8"))
    if (plugin.id !== id || !isText(plugin.name)) throw new Error(`Invalid catalog identity for ${id}`)
    if (!statSync(packageFile(directory, "README.md")).isFile()) throw new Error(`Expected README.md for ${id}`)
    if (plugin.summary !== undefined) {
        const summaries = localizedValues(plugin.summary)
        if (!summaries.length || !summaries.every(text => isText(text) && !/[\r\n]/.test(text))) {
            throw new Error(`Expected a single-line summary for ${id}`)
        }
    }
    const entry = {}
    for (const field of listFields) {
        if (Object.hasOwn(plugin, field)) entry[field] = plugin[field]
    }
    if (plugin.icon) entry.icon = catalogIcon(directory, plugin.icon)
    if (plugin.deprecated === true) entry.deprecated = true
    if (rules.some(rule => rule.id === id && (rule.versions === undefined || rule.versions.includes(plugin.version)))) {
        entry.securityBlocked = true
    }
    return entry
}

const rules = readBlockRules()
const ids = readdirSync(pluginsDir, { withFileTypes: true }).filter(item => item.isDirectory()).map(item => item.name).sort()
const plugins = ids.map(id => catalogEntry(id, rules))
const catalog = join(root, "catalog.json")
const temporary = catalog + "." + randomUUID() + ".tmp"
try {
    writeFileSync(temporary, JSON.stringify({ repository, plugins }, null, 2) + "\n", { flag: "wx" })
    renameSync(temporary, catalog)
} finally {
    rmSync(temporary, { force: true })
}
