// The Terminals list order in a browser on a desktop that says it is Windows (the platform emulated): a row's context
// menu moves a terminal, Go to terminal 2 (Ctrl+Shift+2) follows that order, and the order is still there after a
// reload. The key is pressed with the focus outside the terminal: Ctrl+Shift+2 types `@`, a control character a focused
// terminal keeps. A full page: the order is kept in browser storage over a reload. Skipped without
// `PI_ROAM_BROWSER_TESTS=1`.
// roam-test: service worker (the reload)

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BROWSER_SKIP, DESKTOP } from "@earendil-works/pi-roam/v1/testing";
import { address, settledArea } from "../../../test/coding-area.ts";
import { addView } from "../../../test/page-tools.ts";
import { noErrors, PANE, shownLive, terminalsWorld } from "./terminals-world.ts";

/** Ctrl and Shift, in DevTools' modifier bits. */
const CTRL_SHIFT = 2 | 8;

const DIGIT_2: Key = { key: "@", code: "Digit2", keyCode: 50 };

type Key = { readonly key: string; readonly code: string; readonly keyCode: number };

describe("the terminals list order", { skip: BROWSER_SKIP }, () => {
	it("moves a terminal, follows that order with Go to terminal, and keeps it over a reload", async () => {
		const w = await terminalsWorld(DESKTOP);
		try {
			const { page } = w;
			const userAgent = await page.browser.evaluate<string>("navigator.userAgent");
			await page.browser.call("Emulation.setUserAgentOverride", { userAgent, platform: "Win32" });
			await page.open(address(w.path));
			await page.browser.wait(`navigator.platform === "Win32"`);
			await settledArea(page);
			await addView(page, PANE);
			await page.browser.click("[data-terminals-new]");
			const first = await shownLive(w);
			await page.browser.click("[data-terminals-new]");
			const second = await shownLive(w, first);
			await page.browser.wait(
				`document.querySelectorAll("[data-terminals-list] [data-terminals-item]").length === 2`,
			);
			assert.deepEqual(await listOrder(page), [first, second]);
			await rightClick(page.browser, `[data-terminals-item="${second}"]`);
			await page.browser.wait(`document.querySelector("[data-terminals-menu='${second}'][data-open]") !== null`);
			await page.browser.click(`[data-terminals-move-up="${second}"]`);
			await page.browser.wait(
				`[...document.querySelectorAll("[data-terminals-list] [data-terminals-item]")].map((e) => e.dataset.terminalsItem).join() === ${JSON.stringify(`${second},${first}`)}`,
			);
			assert.deepEqual(await listOrder(page), [second, first]);
			await page.browser.evaluate(
				`document.querySelector("[data-coding-session] [data-composer-field] textarea, [data-coding-session] [data-composer-field] [contenteditable]")?.focus()`,
			);
			await page.browser.wait(`document.activeElement?.closest("[data-composer-field]") !== null`);
			await press(page.browser, DIGIT_2, CTRL_SHIFT);
			await showingId(page, first);
			await page.open(address(w.path));
			await page.browser.wait(
				`document.querySelectorAll("[data-terminals-list] [data-terminals-item]").length === 2`,
			);
			assert.deepEqual(await listOrder(page), [second, first]);
			noErrors(w);
		} finally {
			await w.close();
		}
	});
});

async function press(
	browser: { call: (method: string, params: object) => Promise<unknown> },
	key: Key,
	modifiers: number,
): Promise<void> {
	const event = { key: key.key, code: key.code, windowsVirtualKeyCode: key.keyCode, modifiers };
	await browser.call("Input.dispatchKeyEvent", { type: "keyDown", ...event });
	await browser.call("Input.dispatchKeyEvent", { type: "keyUp", ...event });
}

async function rightClick(
	browser: {
		box: (selector: string) => Promise<{ x: number; y: number; width: number; height: number }>;
		call: (method: string, params: object) => Promise<unknown>;
	},
	selector: string,
): Promise<void> {
	const box = await browser.box(selector);
	const x = box.x + box.width / 2;
	const y = box.y + box.height / 2;
	await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
	await browser.call("Input.dispatchMouseEvent", {
		type: "mousePressed",
		x,
		y,
		button: "right",
		buttons: 2,
		clickCount: 1,
	});
	await browser.call("Input.dispatchMouseEvent", {
		type: "mouseReleased",
		x,
		y,
		button: "right",
		buttons: 0,
		clickCount: 1,
	});
}

function listOrder(page: { browser: { evaluate: <T>(expression: string) => Promise<T> } }): Promise<string[]> {
	return page.browser.evaluate<string[]>(
		`[...document.querySelectorAll("[data-terminals-list] [data-terminals-item]")].map((e) => e.dataset.terminalsItem)`,
	);
}

function showingId(
	page: { browser: { wait: (expression: string) => Promise<void> } },
	terminal: string,
): Promise<void> {
	return page.browser.wait(
		`document.querySelector("[data-terminals-shown]")?.getAttribute("data-terminals-shown") === ${JSON.stringify(terminal)}`,
	);
}
