export function serverUrl(value) {
	let url
	try { url = new URL(value.trim().replace(/^https:/i, "hkps:")) } catch { throw new Error("invalidServer") }
	if (!["hkps:", "hkp:"].includes(url.protocol) || !url.hostname || url.username || url.password ||
		url.search || url.hash || (url.pathname && url.pathname !== "/") || /[,\s]/.test(url.host)) throw new Error("invalidServer")
	return url.protocol + "//" + url.host.toLowerCase()
}

export function servers(settings) {
	return settings.keyservers ?? [{ url: "hkps://keys.openpgp.org", enabled: false }]
}

export function sources(settings) {
	return [...(settings.wkd === true ? ["wkd"] : []), ...servers(settings).filter(item => item.enabled).map(item => serverUrl(item.url))]
}
