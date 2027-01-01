// Terminal tab keys and Maximize main view, in a browser on a desktop that says it is Windows (the platform emulated):
// next and previous switch the shown terminal, a digit jumps, focus moves between the terminal and the session input,
// close uses the pane's question while a program runs, and Maximize hides the sidebar and the side panes and Restore
// brings them back. A control key typed in the terminal stays the program's. Skipped without `PI_ROAM_BROWSER_TESTS=1`
// and `CHROMIUM_BIN`.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BROWSER_SKIP, DESKTOP } from "@earendil-works/pi-roam/v1/testing";
import { address, settledArea } from "../../../test/coding-area.ts";
import { addView } from "../../../test/page-tools.ts";
import { noErrors, PANE, screenShows, shownLive, terminalsWorld, typeLine } from "./terminals-world.ts";

/** Ctrl and Shift, in DevTools' modifier bits. */
const CTRL_SHIFT = 2 | 8;
const CTRL = 2;

type Key = { readonly key: string; readonly code: string; readonly keyCode: number };

const BRACKET_RIGHT: Key = { key: "}", code: "BracketRight", keyCode: 221 };
const BRACKET_LEFT: Key = { key: "{", code: "BracketLeft", keyCode: 219 };
const DIGIT_2: Key = { key: "@", code: "Digit2", keyCode: 50 };
const BACKQUOTE: Key = { key: "`", code: "Backquote", keyCode: 192 };
const PERIOD: Key = { key: ">", code: "Period", keyCode: 190 };
const KEY_X: Key = { key: "X", code: "KeyX", keyCode: 88 };
const KEY_M: Key = { key: "M", code: "KeyM", keyCode: 77 };
const KEY_R: Key = { key: "r", code: "KeyR", keyCode: 82 };

describe("terminal tab keys and maximize", { skip: BROWSER_SKIP }, () => {
	it("switches terminals, keeps typing, and maximizes the main view", async () => {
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
			await page.browser.click("[data-terminal-screen]");
			await page.browser.wait(`document.activeElement?.matches("[data-terminal-input]") === true`);
			await press(page.browser, BRACKET_LEFT, CTRL_SHIFT);
			await showingId(page, first);
			await press(page.browser, BRACKET_RIGHT, CTRL_SHIFT);
			await showingId(page, second);
			await press(page.browser, DIGIT_2, CTRL_SHIFT);
			await showingId(page, second);
			await page.browser.evaluate(
				`document.querySelector("[data-coding-session] [data-composer-field] textarea, [data-coding-session] [data-composer-field] [contenteditable]")?.focus()`,
			);
			await press(page.browser, BACKQUOTE, CTRL);
			await page.browser.wait(`document.activeElement?.matches("[data-terminal-input]") === true`);
			await press(page.browser, PERIOD, CTRL_SHIFT);
			await page.browser.wait(`document.activeElement?.closest("[data-composer-field]") !== null`);
			await press(page.browser, BACKQUOTE, CTRL);
			await page.browser.wait(`document.activeElement?.matches("[data-terminal-input]") === true`);
			await typeLine(w, "cat -v");
			await press(page.browser, KEY_R, CTRL);
			await screenShows(w, "^R");
			await press(page.browser, KEY_M, CTRL_SHIFT);
			await page.browser.wait(`document.querySelector("[data-coding-maximized]") !== null`);
			await page.browser.wait(`document.querySelector("[data-coding-sidebar][data-collapsed]") !== null`);
			assert.equal(
				await page.browser.evaluate<boolean>(`document.querySelector("[data-terminals-pane]") === null`),
				true,
			);
			await page.browser.screenshot("/opt/cursor/artifacts/maximized.png");
			await press(page.browser, KEY_M, CTRL_SHIFT);
			await page.browser.wait(`document.querySelector("[data-coding-maximized]") === null`);
			await page.browser.wait(`document.querySelector("[data-terminals-pane]") !== null`);
			await page.browser.screenshot("/opt/cursor/artifacts/restored.png");
			await page.browser.click("[data-terminal-screen]");
			await typeLine(w, "sleep 30");
			await press(page.browser, KEY_X, CTRL_SHIFT);
			await page.browser.wait(`document.querySelector("[data-terminals-busy]") !== null`);
			await page.browser.screenshot("/opt/cursor/artifacts/close-asks.png");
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

function showingId(
	page: { browser: { wait: (expression: string) => Promise<void> } },
	terminal: string,
): Promise<void> {
	return page.browser.wait(
		`document.querySelector("[data-terminals-shown]")?.getAttribute("data-terminals-shown") === ${JSON.stringify(terminal)}`,
	);
}
