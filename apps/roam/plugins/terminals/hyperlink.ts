// OSC 8 hyperlinks the terminal shows: which URIs a click may open, and opening one in a new browsing context.

/** Schemes a click may open. `file:` stays hover-only: the page cannot open a local path, and Pi Roam has no file-URL policy. */
const OPEN = new Set(["http:", "https:", "mailto:"]);

/**
 * The URI a click may open, or `undefined` when it must not: `javascript:`, `data:`, `file:`, a relative URI, or one
 * the browser cannot parse. The URI is the program's output, a trust boundary.
 */
export function allowedHyperlink(uri: string): string | undefined {
	let parsed: URL;
	try {
		parsed = new URL(uri);
	} catch {
		// Trust boundary: an OSC 8 URI is whatever the program wrote.
		return undefined;
	}
	return OPEN.has(parsed.protocol) ? parsed.href : undefined;
}

/** Opens `uri` in a new tab when `allowedHyperlink` accepts it; whether it did. */
export function openHyperlink(uri: string): boolean {
	const href = allowedHyperlink(uri);
	if (href === undefined) return false;
	const link = document.createElement("a");
	link.href = href;
	link.target = "_blank";
	link.rel = "noopener noreferrer";
	link.click();
	return true;
}
