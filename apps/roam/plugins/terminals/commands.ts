// The terminals' commands (target §21, "Commands and keys"), each a constant registered by the web facet
// (`terminalsCommands`). Open terminal and New terminal are the Terminals pane's side entry's commands, handled in a
// session view with a side area (`side-commands.tsx`). Paste into terminal, handled where its terminal is drawn, reads
// the clipboard and sends it to the shown terminal's program as typed (bracketed when it asked), as the key row's Paste
// does: from Cmd+K, or a key a person adds. No default key: Cmd+V on a Mac and Ctrl+Shift+V elsewhere already paste
// through the browser's own paste, and a `mod+v` default would take Ctrl+V from the program off a Mac (the terminal
// keeps its control keys from the page, not from its own commands). No Copy: a terminal copies the page's selection of its output, which the
// browser's copy (Cmd+C, Ctrl+Shift+C, its menu) already does through the terminal's copy event; a command would need
// the focus inside the terminal while its output is selected, and a press that selects output takes the focus out of
// its field. No Clear: the screen is the program's, kept by the server, and a page-side clear would come back with the
// next attach.

import { type FacetSelf, int, opt, type Schema } from "@earendil-works/pi-roam/v1";
import {
	AddIcon,
	ArrowDownwardIcon,
	ArrowUpwardIcon,
	type Command,
	command,
	TerminalIcon,
} from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import { terminalsPlugin } from "./plugin.ts";

/** Paste into terminal: the clipboard's text to the shown terminal's program. */
export const PasteInTerminal: Command = {
	id: terminalsPlugin.id("paste"),
	title: messages.message("pasteCommand"),
};

/** Open terminal: the Terminals pane in the session view around the focus. */
export const OpenTerminal: Command = {
	id: terminalsPlugin.id("open"),
	title: messages.message("openTerminal"),
	icon: TerminalIcon,
};

/**
 * New terminal: one where the session works, shown. Cmd+Shift+T (Ctrl+Shift+T off a Mac), as target §21's traces have
 * it: a browser's own reopen of a closed tab gives way where a session view handles it, and goes on everywhere else.
 */
export const NewTerminal: Command = {
	id: terminalsPlugin.id("new"),
	title: messages.message("newTerminal"),
	icon: AddIcon,
	keys: ["mod+shift+t"],
};

/**
 * Focus the shown terminal. Ctrl+` off a Mac: Cmd+` cycles windows on a Mac and the browser often keeps it, so a Mac
 * uses Ctrl+`, which types no control character and so reaches the command from inside a terminal too.
 */
export const FocusTerminal: Command = {
	id: terminalsPlugin.id("focus"),
	title: messages.message("focusTerminal"),
	icon: TerminalIcon,
	keys: [
		{ key: "mod+`", platform: "other" },
		{ key: "ctrl+`", platform: "mac" },
	],
};

/** The next terminal in the pane's list, wrapping. Ctrl+Shift+] (Cmd+Shift+] on a Mac): not a browser tab key. */
export const NextTerminal: Command = {
	id: terminalsPlugin.id("next"),
	title: messages.message("nextTerminal"),
	keys: ["mod+shift+]"],
};

/** The previous terminal in the pane's list, wrapping. */
export const PreviousTerminal: Command = {
	id: terminalsPlugin.id("previous"),
	title: messages.message("previousTerminal"),
	keys: ["mod+shift+["],
};

/**
 * Go to terminal…: the nth in the pane's list, in the person's order (a key's args, 1 to 9). Ctrl+Shift+1 to 9, not
 * Ctrl+1 to 9: those switch the browser's own tabs, and Edge on Windows does not give them to the page.
 */
export const GoToTerminal: Command<number | undefined> = {
	id: terminalsPlugin.id("go"),
	title: messages.message("goToTerminal"),
	// Args that may be left out (the menu gives none): an `opt` schema takes `undefined`, which its type doesn't say.
	args: opt(int({ min: 1, max: 9 })) as unknown as Schema<number | undefined>,
	keys: Array.from({ length: 9 }, (_, at) => ({ key: `mod+shift+${at + 1}`, args: at + 1 })),
};

/**
 * Close the shown terminal, asking first while a program runs in it, as its × does. Not Ctrl+W or Ctrl+Shift+W: those
 * close the browser's tab or window, and Edge on Windows does not give them to the page.
 */
export const CloseTerminal: Command = {
	id: terminalsPlugin.id("close"),
	title: messages.message("closeTerminal"),
	keys: ["mod+shift+x"],
};

/** Move the shown terminal one place up in the pane's list. No default key: a person binds one, or uses the row's menu. */
export const MoveTerminalUp: Command = {
	id: terminalsPlugin.id("move-up"),
	title: messages.message("moveTerminalUp"),
	icon: ArrowUpwardIcon,
};

/** Move the shown terminal one place down in the pane's list. No default key. */
export const MoveTerminalDown: Command = {
	id: terminalsPlugin.id("move-down"),
	title: messages.message("moveTerminalDown"),
	icon: ArrowDownwardIcon,
};

/** Focus the session input. No default key: the toggle below is the one chord, and a person can bind this. */
export const FocusSessionInput: Command = {
	id: terminalsPlugin.id("focus-input"),
	title: messages.message("focusSessionInput"),
};

/**
 * Move focus between the shown terminal and the session input. Ctrl+Shift+. types no control character, so it works
 * from inside the terminal, and it is not a browser shortcut.
 */
export const SwitchTerminalFocus: Command = {
	id: terminalsPlugin.id("switch-focus"),
	title: messages.message("switchTerminalFocus"),
	keys: ["mod+shift+."],
};

/** Registers the terminals' commands on the page. */
export function terminalsCommands(self: FacetSelf): void {
	command(self, PasteInTerminal);
	command(self, OpenTerminal);
	command(self, NewTerminal);
	command(self, FocusTerminal);
	command(self, NextTerminal);
	command(self, PreviousTerminal);
	command(self, GoToTerminal);
	command(self, CloseTerminal);
	command(self, MoveTerminalUp);
	command(self, MoveTerminalDown);
	command(self, FocusSessionInput);
	command(self, SwitchTerminalFocus);
}
