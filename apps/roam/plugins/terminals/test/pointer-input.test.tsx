// A terminal's pointer (`pointer-input.ts`) in a page: a click on an OSC 8 link opens it, a drag does not, mouse
// tracking needs Ctrl or Cmd, a refused scheme is inert, and a file: link opens its path through Files.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Cell, Frame, VtTerminal } from "../ghostty.ts";
import "@earendil-works/pi-roam/v1/testing/component";
import { PointerInput } from "../pointer-input.ts";
import { Screen } from "../screen.ts";

/** A row of cells spelling `text`, linked to `href` when given. */
const cells = (text: string, href?: string): Cell[] =>
	[...text].map((char) => ({
		text: char,
		width: 1,
		fg: -1,
		bg: -1,
		flags: 0,
		...(href === undefined ? {} : { href }),
	}));

/** A one-row frame of `cells`. */
const frame = (row: Cell[]): Frame => ({
	dirty: "full",
	cols: row.length,
	rows: 1,
	foreground: 0xffffff,
	background: 0,
	changed: [{ y: 0, cells: row, wrapped: false }],
});

describe("opening an OSC 8 link", () => {
	let area: HTMLElement;
	let content: HTMLElement;
	let screen: Screen;
	let pointer: PointerInput;
	let tracking = false;
	const opened: string[] = [];
	const files: string[] = [];
	const click = HTMLAnchorElement.prototype.click;

	beforeEach(() => {
		area = document.createElement("div");
		content = document.createElement("div");
		area.append(content);
		document.body.append(area);
		screen = new Screen(content);
		screen.measure();
		tracking = false;
		opened.length = 0;
		files.length = 0;
		pointer = new PointerInput(area, {
			vt: () => ({ mouseTracking: () => tracking }) as unknown as VtTerminal,
			screen,
			content,
			input: { kind: "watch" },
			selected: () => false,
			pans: () => false,
			scrolled: () => {},
			openFile: (path) => {
				files.push(path);
				return true;
			},
		});
		HTMLAnchorElement.prototype.click = function click() {
			opened.push(this.href);
		};
	});

	afterEach(() => {
		pointer.stop();
		HTMLAnchorElement.prototype.click = click;
		area.remove();
	});

	/** The centre of the first cell. */
	const at = () => {
		const box = screen.rows.getBoundingClientRect();
		const { width, height } = screen.shownCell;
		return { clientX: box.left + width / 2, clientY: box.top + height / 2 };
	};

	/** A press, optional move, and release of the left button at `from`, ending at `to`. */
	const gesture = (from: { clientX: number; clientY: number }, to = from, mods: { ctrlKey?: boolean } = {}) => {
		const base = { bubbles: true, button: 0, pointerType: "mouse", ...mods };
		area.dispatchEvent(new PointerEvent("pointerdown", { ...base, ...from }));
		if (to !== from) area.dispatchEvent(new PointerEvent("pointermove", { ...base, ...to }));
		area.dispatchEvent(new PointerEvent("pointerup", { ...base, ...to }));
		area.dispatchEvent(new MouseEvent("click", { ...base, ...to }));
	};

	it("opens an https link on click", () => {
		screen.draw(
			frame(cells("ab", "https://example.com")),
			{ scrollbar: () => ({ total: 1, offset: 0, length: 1 }) } as unknown as VtTerminal,
			() => {},
		);
		gesture(at());
		assert.deepEqual(opened, ["https://example.com/"]);
	});

	it("does not open a link after a drag", () => {
		screen.draw(
			frame(cells("ab", "https://example.com")),
			{ scrollbar: () => ({ total: 1, offset: 0, length: 1 }) } as unknown as VtTerminal,
			() => {},
		);
		const from = at();
		gesture(from, { clientX: from.clientX + 20, clientY: from.clientY });
		assert.deepEqual(opened, []);
	});

	it("opens a link under mouse tracking only with Ctrl or Cmd", () => {
		tracking = true;
		screen.draw(
			frame(cells("ab", "https://example.com")),
			{ scrollbar: () => ({ total: 1, offset: 0, length: 1 }) } as unknown as VtTerminal,
			() => {},
		);
		gesture(at());
		assert.deepEqual(opened, []);
		gesture(at(), at(), { ctrlKey: true });
		assert.deepEqual(opened, ["https://example.com/"]);
	});

	it("does not open a javascript: link", () => {
		screen.draw(
			frame(cells("js", "javascript:alert(1)")),
			{ scrollbar: () => ({ total: 1, offset: 0, length: 1 }) } as unknown as VtTerminal,
			() => {},
		);
		gesture(at());
		assert.deepEqual(opened, []);
	});

	it("opens a file: link through Files on the terminal's machine", () => {
		screen.draw(
			frame(cells("hn", "file://cursor/etc/hostname")),
			{ scrollbar: () => ({ total: 1, offset: 0, length: 1 }) } as unknown as VtTerminal,
			() => {},
		);
		gesture(at());
		assert.deepEqual(files, ["/etc/hostname"]);
		assert.deepEqual(opened, []);
	});
});
