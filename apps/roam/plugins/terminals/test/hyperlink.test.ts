// Which OSC 8 URIs a click may open (`hyperlink.ts`): http, https and mailto; never javascript, data, file, or a
// relative URI.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { allowedHyperlink } from "../hyperlink.ts";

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
