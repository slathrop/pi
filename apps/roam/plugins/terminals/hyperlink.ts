// OSC 8 hyperlinks the terminal shows: which URIs are drawn as links, which a click may open, and the path a
// `file:` URI names on the terminal's machine.

import { fileUrlPath, isFullPath } from "@earendil-works/pi-roam/v1";

/** Schemes a click opens in a new tab. */
const OPEN = new Set(["http:", "https:", "mailto:"]);

/**
 * The URI a click may open in a new tab, or `undefined` when it must not: `javascript:`, `data:`, `file:`, a
 * relative URI, or one the browser cannot parse. The URI is the program's output, a trust boundary.
 */
export function allowedHyperlink(uri: string): string | undefined {
	const parsed = parseUri(uri);
	return parsed !== undefined && OPEN.has(parsed.protocol) ? parsed.href : undefined;
}

/**
 * The full path a `file:` URI names, for Files on the terminal's machine. The URI host is not contacted: `ls
 * --hyperlink` writes the machine's hostname there (`file://host/path`). A malformed URI or a path that is not
 * full is refused. The URI is the program's output, a trust boundary.
 */
export function localFilePath(uri: string): string | undefined {
	const parsed = parseUri(uri);
	if (parsed === undefined || parsed.protocol !== "file:") return undefined;
	try {
		const path = fileUrlPath(parsed);
		return isFullPath(path) ? path : undefined;
	} catch {
		// Trust boundary: a `file:` path that does not decode is refused.
		return undefined;
	}
}

/** Whether the terminal draws `uri` as a link: a tab URI, or a `file:` path Files can open. */
export function shownHyperlink(uri: string): boolean {
	return allowedHyperlink(uri) !== undefined || localFilePath(uri) !== undefined;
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

/** `uri` as a URL, or `undefined` when the browser cannot parse it. */
function parseUri(uri: string): URL | undefined {
	try {
		return new URL(uri);
	} catch {
		// Trust boundary: an OSC 8 URI is whatever the program wrote.
		return undefined;
	}
}
