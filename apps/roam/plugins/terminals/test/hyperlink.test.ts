// Which OSC 8 URIs the terminal draws and a click may open (`hyperlink.ts`): http, https and mailto in a new tab; a
// `file:` URI as a full path on the terminal's machine; never javascript, data, or a URI the browser cannot parse.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { allowedHyperlink, localFilePath, shownHyperlink } from "../hyperlink.ts";

describe("OSC 8 URIs a click may open", () => {
	it("opens http, https and mailto", () => {
		assert.equal(allowedHyperlink("https://example.com/a"), "https://example.com/a");
		assert.equal(allowedHyperlink("http://example.com"), "http://example.com/");
		assert.equal(allowedHyperlink("mailto:a@b.c"), "mailto:a@b.c");
	});

	it("never opens javascript, data, file, or a URI the browser cannot parse", () => {
		assert.equal(allowedHyperlink("javascript:alert(1)"), undefined);
		assert.equal(allowedHyperlink("data:text/html,hi"), undefined);
		assert.equal(allowedHyperlink("file:///tmp/foo"), undefined);
		assert.equal(allowedHyperlink("not a uri"), undefined);
	});
});

describe("file: URIs Files may open", () => {
	it("reads a full path from a file: URI, including one whose host is the machine name", () => {
		assert.equal(localFilePath("file:///tmp/foo"), "/tmp/foo");
		assert.equal(localFilePath("file://localhost/tmp/foo"), "/tmp/foo");
		assert.equal(localFilePath("file://cursor/etc/hostname"), "/etc/hostname");
		assert.equal(localFilePath("file:///C:/Users/a.txt"), "C:/Users/a.txt");
	});

	it("refuses a file: URI that is not a full path, and any other scheme", () => {
		assert.equal(localFilePath("file:///%zz"), undefined);
		assert.equal(localFilePath("https://example.com"), undefined);
		assert.equal(localFilePath("javascript:alert(1)"), undefined);
	});
});

describe("OSC 8 URIs drawn as links", () => {
	it("draws http, https, mailto and file:, and leaves javascript and data as ordinary text", () => {
		assert.equal(shownHyperlink("https://example.com"), true);
		assert.equal(shownHyperlink("file://cursor/etc/hostname"), true);
		assert.equal(shownHyperlink("javascript:alert(1)"), false);
		assert.equal(shownHyperlink("data:text/html,hi"), false);
	});
});
