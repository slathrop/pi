// A terminal's mouse, wheel and fingers, as in a terminal (Shift keeps the browser's text selection; scrolling is
// Ghostty's). A long press on output text is the browser's own (word selection, handles, Copy); on a blank spot the
// hidden field goes under the finger first, so the browser offers Paste into it. Never cancel a touch's pointerdown or
// contextmenu: that takes the long press's selection and menus away. Mouse reports are sent at the terminal's size now
// (a person's press is no typing that resizes first: it is encoded on the grid shown), and the mouse merely moving goes
// out only from the page that drives the size. For a person who only watches nothing goes to the program: no mouse
// reports, no field under a finger; the wheel and fingers scroll the page's own scrollback, or pan a screen larger
// than its box. An OSC 8 hyperlink opens on click; while the program tracks the mouse, Ctrl or Cmd must be held so a
// plain click still reaches vim or tmux. A press on a link does not start a selection; a move of more than a few
// pixels is a drag that selects and does not open. Hover shows the URI and highlights every cell of that URI. The
// pointer cursor shows only while a click would open the link.

import type { MouseInput, VtTerminal } from "./ghostty.ts";
import { localFilePath, openHyperlink } from "./hyperlink.ts";
import type { Screen } from "./screen.ts";

/** How a person with Use reaches the program: the hidden field, and how input goes out. */
export type PointerActing = {
	readonly kind: "act";
	readonly field: HTMLTextAreaElement;
	/** Sends a mouse report the person made (a press, a release, a drag, the wheel), at the terminal's size now. */
	readonly report: (bytes: Uint8Array) => void;
	/** Sends a report of the mouse merely moving (no button held): only while this page drives the size. */
	readonly hover: (bytes: Uint8Array) => void;
	/** Sends an arrow key, for a full-screen program's scrolling. */
	readonly arrow: (code: "ArrowUp" | "ArrowDown") => void;
};

/** What the pointer acts on: the shown terminal, its screen, the person's input (or none), and how scrolls go out. */
export type PointerSink = {
	readonly vt: () => VtTerminal | undefined;
	readonly screen: Screen;
	/** The element the terminal's content is drawn in (mouse positions are relative to it). */
	readonly content: HTMLElement;
	readonly input: PointerActing | { readonly kind: "watch" };
	/** Whether output is selected now (a touch leaves it to the browser's Copy). */
	readonly selected: () => boolean;
	/** Whether the browser scrolls the screen itself (a watcher's, larger than its box): the wheel is then its. */
	readonly pans: () => boolean;
	/** The viewport moved in the scrollback, or the person scrolled: draw (and stop holding a selection). */
	readonly scrolled: () => void;
	/**
	 * Opens a `file:` path in Files on the terminal's machine; `false` when Files cannot (no session area), so the
	 * link stays hover-only.
	 */
	readonly openFile?: (path: string) => boolean;
};

/** A mouse move of at most this many pixels from the press is still a click on a link. */
const LINK_SLOP = 4;

/** A press on a link: where it went down, and whether it has moved far enough to be a drag. */
type LinkPress = {
	readonly x: number;
	readonly y: number;
	dragged: boolean;
};

/** A touch held this long without moving is a long press (before Chrome's own, about 400 to 500 ms). */
const LONG_PRESS_MS = 350;

/** A finger moving less than this many pixels is still a tap or a long press. */
const TAP_SLOP = 8;

/** At most this many rows scroll per event (a fast fling sends many). */
const MAX_STEPS = 10;

/** The finger on the screen: where it went down, whether it moved or long-pressed, its last place and speed. */
type Touch = {
	readonly id: number;
	readonly start: { readonly x: number; readonly y: number };
	moved: boolean;
	longPressed: boolean;
	x: number;
	y: number;
	time: number;
	/** Pixels per millisecond, positive while moving up. */
	velocity: number;
};

/** Modifier keys held during a scroll. */
type Mods = { readonly shift: boolean; readonly ctrl: boolean; readonly alt: boolean };

const NO_MODS: Mods = { shift: false, ctrl: false, alt: false };

/** The pointer of one terminal view, listening on its `area` (the screen with the field). */
export class PointerInput {
	readonly #area: HTMLElement;
	readonly #sink: PointerSink;
	readonly #removers: (() => void)[] = [];
	/** The mouse button held down in the program (presses it was sent). */
	#pressed: MouseInput["button"];
	#touch: Touch | undefined;
	#longPress: ReturnType<typeof setTimeout> | undefined;
	#fling = 0;
	/** Pixels scrolled short of a row. */
	#scrolled = 0;
	/** The press on a link that a click may open, until the button lifts. */
	#linkPress: LinkPress | undefined;
	/** The last pointerup already opened a link: the click that follows must not open it again. */
	#openedLink = false;
	/** The last mouse place, so a Ctrl/Cmd press can update the pointer cursor without a move. */
	#hoverAt:
		| { readonly clientX: number; readonly clientY: number; readonly ctrlKey: boolean; readonly metaKey: boolean }
		| undefined;

	constructor(area: HTMLElement, sink: PointerSink) {
		this.#area = area;
		this.#sink = sink;
		this.#on("pointerdown", (event) => this.#down(event as PointerEvent));
		this.#on("pointermove", (event) => this.#move(event as PointerEvent));
		this.#on("pointerup", (event) => this.#up(event as PointerEvent));
		this.#on("pointercancel", () => this.#cancel());
		this.#on("pointerleave", () => {
			this.#hoverAt = undefined;
			this.#sink.screen.hover(undefined);
			this.#area.style.cursor = "";
		});
		this.#on("click", (event) => this.#click(event as MouseEvent));
		const keys = (event: Event) => this.#modifier(event as KeyboardEvent);
		window.addEventListener("keydown", keys);
		window.addEventListener("keyup", keys);
		this.#removers.push(() => {
			window.removeEventListener("keydown", keys);
			window.removeEventListener("keyup", keys);
		});
		this.#on("contextmenu", (event) => this.#contextMenu(event as PointerEvent));
		this.#on("wheel", (event) => {
			const wheel = event as WheelEvent;
			if (this.#sink.pans()) return;
			// Fingers and the wheel scroll the terminal itself, never the page.
			wheel.preventDefault();
			this.scroll(
				wheel.deltaY,
				{ x: wheel.clientX, y: wheel.clientY },
				{
					shift: wheel.shiftKey,
					ctrl: wheel.ctrlKey,
					alt: wheel.altKey,
				},
			);
		});
	}

	/** Whether the field sits under a finger for the browser's Paste menu (it then doesn't follow the cursor). */
	get menu(): boolean {
		const { input } = this.#sink;
		return input.kind === "act" && input.field.hasAttribute("data-native-menu");
	}

	/** Stops a fling (typing returns to the bottom). */
	stopFling(): void {
		cancelAnimationFrame(this.#fling);
		this.#fling = 0;
	}

	/** Removes the listeners and stops what runs. */
	stop(): void {
		clearTimeout(this.#longPress);
		this.stopFling();
		for (const remove of this.#removers) remove();
	}

	/** Scrolls by `pixels` (up is negative) at the point `at` of the window (see the file's head). */
	scroll(pixels: number, at: { readonly x: number; readonly y: number }, mods: Mods): void {
		const vt = this.#sink.vt();
		if (vt === undefined) return;
		const height = this.#sink.screen.shownCell.height;
		this.#scrolled += pixels;
		const rows = Math.trunc(this.#scrolled / height);
		this.#sink.scrolled();
		if (rows === 0) return;
		this.#scrolled -= rows * height;
		const steps = Math.min(Math.abs(rows), MAX_STEPS);
		const { input } = this.#sink;
		if (input.kind === "act" && vt.mouseTracking()) {
			const button = rows < 0 ? "wheelUp" : "wheelDown";
			for (let step = 0; step < steps; step++)
				this.#mouse({ action: "press", button }, { clientX: at.x, clientY: at.y, ...modsOf(mods) });
			return;
		}
		if (input.kind === "act" && vt.alternateScreen() && vt.mode(1007)) {
			for (let step = 0; step < steps; step++) input.arrow(rows < 0 ? "ArrowUp" : "ArrowDown");
			return;
		}
		vt.scroll(rows);
	}

	#on(type: string, listener: (event: Event) => void): void {
		const options = type === "wheel" ? { passive: false } : undefined;
		this.#area.addEventListener(type, listener, options);
		this.#removers.push(() => this.#area.removeEventListener(type, listener));
	}

	/** Sends a mouse event at a point of the window to a program tracking the mouse; whether it tracks it. */
	#mouse(
		input: Pick<MouseInput, "action" | "button">,
		at: {
			readonly clientX: number;
			readonly clientY: number;
			readonly shiftKey: boolean;
			readonly ctrlKey: boolean;
			readonly altKey: boolean;
		},
	): boolean {
		const vt = this.#sink.vt();
		const acting = this.#sink.input;
		if (vt === undefined || acting.kind !== "act" || !vt.mouseTracking()) return false;
		const box = this.#sink.content.getBoundingClientRect();
		const cell = this.#sink.screen.shownCell;
		// libghostty takes the cell in whole pixels, so a fractional one (any font, or scaled down) would drift by a
		// column every few: the pointer's cell is found here and handed over at its middle, in a grid of whole pixels.
		const column = Math.min(vt.cols - 1, Math.max(0, Math.floor((at.clientX - box.left) / cell.width)));
		const row = Math.min(vt.rows - 1, Math.max(0, Math.floor((at.clientY - box.top) / cell.height)));
		const grid = { width: Math.max(1, Math.round(cell.width)), height: Math.max(1, Math.round(cell.height)) };
		const bytes = vt.encodeMouse({
			...input,
			x: (column + 0.5) * grid.width,
			y: (row + 0.5) * grid.height,
			width: vt.cols * grid.width,
			height: vt.rows * grid.height,
			cellWidth: grid.width,
			cellHeight: grid.height,
			shift: at.shiftKey,
			ctrl: at.ctrlKey,
			alt: at.altKey,
		});
		if (bytes === undefined) return true;
		// Passing over another person's terminal is no taking it: the server makes whoever sends input its driver.
		if (input.action === "motion" && input.button === undefined) acting.hover(bytes);
		else acting.report(bytes);
		return true;
	}

	#down(event: PointerEvent): void {
		if (event.pointerType === "touch") {
			this.#touchDown(event);
			return;
		}
		if (event.shiftKey) return;
		// A program tracking the mouse gets the press, unless Ctrl/Cmd is held over a link: then the click opens it
		// (Ghostty: Ctrl/Cmd, and Shift is already the selection override). Without tracking, a click opens the link.
		if (this.#opensLink(event)) {
			if (event.button === 0) {
				// No selection starts on the press: a small jitter is still a click. A later drag selects (`#move`).
				event.preventDefault();
				this.#linkPress = { x: event.clientX, y: event.clientY, dragged: false };
			}
			return;
		}
		if (this.#sink.input.kind !== "act" || this.#sink.vt()?.mouseTracking() !== true) return;
		const button = (["left", "middle", "right"] as const)[event.button];
		if (button === undefined) return;
		// No text selection while the program has the mouse.
		event.preventDefault();
		this.#sink.content.setPointerCapture(event.pointerId);
		this.#pressed = button;
		this.#mouse({ action: "press", button }, event);
	}

	#touchDown(event: PointerEvent): void {
		this.stopFling();
		clearTimeout(this.#longPress);
		this.#endMenu();
		// A second finger ends the scroll; an output selection is the browser's (its Copy menu and handles).
		if (!event.isPrimary || this.#sink.selected()) {
			this.#touch = undefined;
			return;
		}
		this.#scrolled = 0;
		const { clientX: x, clientY: y } = event;
		const touch: Touch = {
			id: event.pointerId,
			start: { x, y },
			moved: false,
			longPressed: false,
			x,
			y,
			time: event.timeStamp,
			velocity: 0,
		};
		this.#touch = touch;
		// On output text the long press is the browser's: the field must not be there, or it selects in the (empty)
		// field and offers only Paste. On a blank spot the field goes under the finger before the browser's long-press
		// deadline.
		const text = this.#sink.screen.textAt(x, y);
		const { input } = this.#sink;
		if (!text && input.kind === "act") this.#menuAt(input.field, x, y);
		// A long press neither scrolls when the finger then moves (it extends the selection) nor taps on lifting.
		this.#longPress = setTimeout(() => {
			if (this.#touch !== touch || touch.moved || this.#sink.selected()) return;
			touch.longPressed = true;
			if (!text && input.kind === "act") input.field.focus({ preventScroll: true });
		}, LONG_PRESS_MS);
	}

	#move(event: PointerEvent): void {
		if (event.pointerType !== "touch") {
			this.#hover(event);
			const press = this.#linkPress;
			if (press !== undefined) {
				if (!press.dragged && Math.hypot(event.clientX - press.x, event.clientY - press.y) > LINK_SLOP) {
					press.dragged = true;
					this.#selectFrom(press, event);
				} else if (press.dragged) this.#selectFrom(press, event);
				return;
			}
			if (this.#opensLink(event) && this.#pressed === undefined) return;
			this.#mouse({ action: "motion", ...(this.#pressed === undefined ? {} : { button: this.#pressed }) }, event);
			return;
		}
		const touch = this.#touch;
		if (touch === undefined || event.pointerId !== touch.id || touch.longPressed) return;
		if (!touch.moved && Math.hypot(event.clientX - touch.start.x, event.clientY - touch.start.y) <= TAP_SLOP) return;
		clearTimeout(this.#longPress);
		this.#endMenu();
		// Captured only once it moves: rows can be replaced while scrolling, but a capture during a still long press
		// interferes with Chrome's text menu.
		if (!touch.moved) this.#area.setPointerCapture(event.pointerId);
		touch.moved = true;
		const pixels = touch.y - event.clientY;
		// Mostly the latest movement, so a finger that slows down before lifting doesn't fling.
		touch.velocity = 0.8 * (pixels / Math.max(1, event.timeStamp - touch.time)) + 0.2 * touch.velocity;
		touch.x = event.clientX;
		touch.y = event.clientY;
		touch.time = event.timeStamp;
		this.scroll(pixels, touch, NO_MODS);
	}

	#up(event: PointerEvent): void {
		if (event.pointerType !== "touch") {
			const press = this.#linkPress;
			if (press !== undefined) {
				this.#linkPress = undefined;
				if (!press.dragged) this.#openAt(event);
				// The click that follows a press on a link must not open it again, drag or not.
				this.#openedLink = true;
				return;
			}
			const button = this.#pressed;
			if (button === undefined) return;
			this.#pressed = undefined;
			this.#mouse({ action: "release", button }, event);
			return;
		}
		const touch = this.#touch;
		if (touch === undefined || event.pointerId !== touch.id) return;
		this.#touch = undefined;
		clearTimeout(this.#longPress);
		if (touch.longPressed) return;
		this.#endMenu();
		if (touch.moved) this.#coast(touch, event.timeStamp);
		else if (this.#mouse({ action: "press", button: "left" }, event))
			this.#mouse({ action: "release", button: "left" }, event);
	}

	#cancel(): void {
		clearTimeout(this.#longPress);
		if (this.#touch?.longPressed !== true) this.#endMenu();
		this.#pressed = undefined;
		this.#touch = undefined;
		this.#linkPress = undefined;
		this.#sink.screen.hover(undefined);
		this.#area.style.cursor = "";
	}

	/** Shows the URI of the link under the pointer, and highlights every cell of that URI. */
	#hover(event: PointerEvent): void {
		this.#hoverAt = {
			clientX: event.clientX,
			clientY: event.clientY,
			ctrlKey: event.ctrlKey,
			metaKey: event.metaKey,
		};
		const href = this.#sink.screen.hrefAt(event.clientX, event.clientY);
		this.#sink.screen.hover(href);
		this.#area.style.cursor = this.#opensLink(event) ? "pointer" : "";
	}

	/** Ctrl or Cmd changed while the pointer rests on a link: the cursor follows whether a click would open. */
	#modifier(event: KeyboardEvent): void {
		const at = this.#hoverAt;
		if (at === undefined) return;
		this.#hover({
			clientX: at.clientX,
			clientY: at.clientY,
			ctrlKey: event.ctrlKey,
			metaKey: event.metaKey,
		} as PointerEvent);
	}

	/**
	 * Opens the link under a click that did not start on the link (a keyboard click, or a press the link handler
	 * missed). A drag does not open. While the program tracks the mouse, Ctrl or Cmd must be held.
	 */
	#click(event: MouseEvent): void {
		if (this.#openedLink) {
			this.#openedLink = false;
			return;
		}
		if (event.button !== 0 || event.shiftKey) return;
		this.#openAt(event);
	}

	/** Opens the shown link at `event` when a click would open it. */
	#openAt(event: {
		readonly clientX: number;
		readonly clientY: number;
		readonly shiftKey: boolean;
		readonly ctrlKey: boolean;
		readonly metaKey: boolean;
		preventDefault?: () => void;
	}): void {
		if (event.shiftKey || !this.#opensLink(event)) return;
		const href = this.#sink.screen.hrefAt(event.clientX, event.clientY);
		if (href === undefined) return;
		event.preventDefault?.();
		const path = localFilePath(href);
		if (path !== undefined) {
			this.#sink.openFile?.(path);
			return;
		}
		openHyperlink(href);
	}

	/** Selects from the link press to `event`, so a drag that started on a link still selects. */
	#selectFrom(press: LinkPress, event: PointerEvent): void {
		const from = document.caretRangeFromPoint?.(press.x, press.y);
		const to = document.caretRangeFromPoint?.(event.clientX, event.clientY);
		if (from === null || from === undefined || to === null || to === undefined) return;
		window.getSelection()?.setBaseAndExtent(from.startContainer, from.startOffset, to.startContainer, to.startOffset);
	}

	/** Whether this event should open a link rather than report the mouse or start a selection. */
	#opensLink(event: {
		readonly clientX: number;
		readonly clientY: number;
		readonly ctrlKey: boolean;
		readonly metaKey: boolean;
	}): boolean {
		const href = this.#sink.screen.hrefAt(event.clientX, event.clientY);
		if (href === undefined) return false;
		if (localFilePath(href) !== undefined && this.#sink.openFile === undefined) return false;
		if (this.#sink.vt()?.mouseTracking() !== true) return true;
		return event.ctrlKey || event.metaKey;
	}

	/**
	 * The right button goes to a program tracking the mouse. A long press (a touch) is never a right button: cancelling
	 * it would take the selection's Copy or the field's Paste menu away.
	 */
	#contextMenu(event: PointerEvent): void {
		if (event.pointerType === "touch" || this.menu || this.#sink.selected() || event.shiftKey) return;
		if (this.#sink.input.kind === "act" && this.#sink.vt()?.mouseTracking() === true) event.preventDefault();
	}

	/** A finger lifted while moving keeps scrolling, slowing down, until the next touch or input. */
	#coast(touch: Touch, now: number): void {
		if (now - touch.time > 80 || Math.abs(touch.velocity) < 0.3) return;
		let velocity = touch.velocity;
		let last = performance.now();
		const step = (time: number) => {
			const elapsed = Math.max(0, time - last);
			last = time;
			velocity *= 0.996 ** elapsed;
			if (Math.abs(velocity) < 0.05 || this.#sink.vt() === undefined) {
				this.#fling = 0;
				return;
			}
			this.scroll(velocity * elapsed, touch, NO_MODS);
			this.#fling = requestAnimationFrame(step);
		};
		this.#fling = requestAnimationFrame(step);
	}

	/** Puts `field` under the point `x`, `y` of the window, hit-testable for the browser's Paste menu. */
	#menuAt(field: HTMLTextAreaElement, x: number, y: number): void {
		const box = this.#area.getBoundingClientRect();
		field.toggleAttribute("data-native-menu", true);
		// The field is 44 px square there: its middle under the finger.
		field.style.transform = `translate(${x - box.left - field.offsetLeft - 22}px, ${y - box.top - field.offsetTop - 22}px)`;
	}

	/** The field goes back to following the cursor. */
	#endMenu(): void {
		const { input } = this.#sink;
		if (input.kind === "act") input.field.removeAttribute("data-native-menu");
	}
}

/** `mods` as a mouse event's modifier fields. */
function modsOf(mods: Mods): { readonly shiftKey: boolean; readonly ctrlKey: boolean; readonly altKey: boolean } {
	return { shiftKey: mods.shift, ctrlKey: mods.ctrl, altKey: mods.alt };
}
