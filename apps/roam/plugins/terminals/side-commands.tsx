// The Terminals pane's side entry's commands (target §21, "Commands and keys"; `sidePart`'s `commands`), mounted by a
// session view with a side area (`SessionCommands`) in its command scope, so they act on the view around the focus.
// Open terminal shows the Terminals pane in that view's area (where it was, else its newest running terminal). New
// terminal opens one where the session works, as the pane's New does (`Terminals.open`, at the pane's default size
// until the page driving it sizes it, in the page's light or dark), then shows it in the pane; it has a handler only
// once the session's terminals are held, where it works is known and the person may use its machine there (a session
// working nowhere, or a person who may only watch, gets no New terminal). Both open the pane as a person's open: the
// address and the DOM's focus.
// Focus, next, previous, go to, move and close act on the same list the pane shows, in the person's order, and open
// the pane when it is closed. Close kills the shown terminal as its × does, and asks first while a program runs in it.
// Focus terminal puts the DOM's focus in the shown terminal's field once the pane has drawn it. Focus session input
// puts it in the session's composer. Switch moves between those two. A person who may only watch gets no Close, and
// Focus still shows the pane.

import {
	CheckIcon,
	type CommandResult,
	ConfirmSheet,
	useAction,
	useCommand,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { CommandGroup, CommandItem, useCommandMenuQuery } from "@earendil-works/pi-roam/v1/web/commands";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import type { SideCommandsProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useState } from "react";
import {
	CloseTerminal,
	FocusSessionInput,
	FocusTerminal,
	GoToTerminal,
	MoveTerminalDown,
	MoveTerminalUp,
	NewTerminal,
	NextTerminal,
	OpenTerminal,
	PreviousTerminal,
	SwitchTerminalFocus,
} from "./commands.ts";
import type { TerminalId } from "./contract.ts";
import { useOrderedTerminals } from "./list-order.ts";
import { messages } from "./messages.ts";
import { type TerminalRow, Terminals } from "./own.ts";
import { DEFAULT_SIZE } from "./pane-controls.ts";
import { useSessionWhere } from "./session-location.ts";
import { schemeOf } from "./terminal-theme.ts";

/** The session's terminals, for the list the tab commands walk and for `open` and `close`. */
const LIST = ["terminals"] as const;

/** A terminal Kill found busy: the job in front of its shell (`""`: the machine can't tell whether one runs). */
type Busy = { readonly terminal: TerminalId; readonly number: number; readonly program: string };

/** The Terminals pane's side entry's commands (see the file's head). */
export function TerminalsCommands({ session, open }: SideCommandsProps<TerminalId | undefined>) {
	const { t } = useMessages(messages);
	const hold = useHeld(Terminals, { session }, LIST);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	const where = useSessionWhere(session);
	const machines = useMachines(session);
	const terminals = held?.plain;
	const listed = held?.data.terminals.rows ?? [];
	const order = useOrderedTerminals(session, listed);
	const rows = order.rows;
	const usable =
		where.kind === "somewhere" &&
		machines.kind === "ready" &&
		machines.rows.some((row) => row.machine === where.location.machine && row.access === "use");
	const [busy, setBusy] = useState<Busy>();
	// The field takes the focus once the pane has drawn the terminal the command asked for.
	const [focusTick, setFocusTick] = useState(0);
	useEffect(() => {
		if (focusTick === 0) return;
		const focus = () => {
			const field = document.querySelector<HTMLElement>("[data-terminals-pane] [data-terminal-input]");
			if (field === null) return false;
			field.focus({ preventScroll: true });
			return document.activeElement === field;
		};
		if (focus()) return;
		const observer = new MutationObserver(() => {
			if (focus()) observer.disconnect();
		});
		observer.observe(document.body, { childList: true, subtree: true });
		return () => observer.disconnect();
	}, [focusTick]);
	const show = (terminal: TerminalId | undefined) => {
		open(terminal);
	};
	const focusShown = () => {
		open(shownOf(listed)?.terminal);
		setFocusTick((tick) => tick + 1);
	};
	const step = (by: -1 | 1) => {
		if (rows.length === 0) return;
		const shown = shownOf(listed);
		const at = shown === undefined ? 0 : rows.findIndex((row) => row.terminal === shown.terminal);
		const next = rows[(at + by + rows.length) % rows.length];
		if (next !== undefined) show(next.terminal);
	};
	const shownAt = () => {
		const shown = shownOf(listed);
		return shown === undefined ? -1 : rows.findIndex((row) => row.terminal === shown.terminal);
	};
	useCommand(OpenTerminal, () => open());
	useCommand(
		NewTerminal,
		terminals === undefined || where.kind !== "somewhere" || !usable
			? undefined
			: () =>
					action.run(async (ctx) => {
						const scheme = schemeOf(document.documentElement);
						const { terminal } = await terminals.open({ at: where.location, size: DEFAULT_SIZE, scheme }, ctx);
						open(terminal);
					}),
	);
	useCommand(FocusTerminal, listed.length === 0 ? undefined : focusShown);
	useCommand(NextTerminal, rows.length < 2 ? undefined : () => step(1));
	useCommand(PreviousTerminal, rows.length < 2 ? undefined : () => step(-1));
	useCommand(
		GoToTerminal,
		rows.length === 0
			? undefined
			: (args): CommandResult => {
					if (args === undefined) return { page: <TerminalsPage rows={rows} show={show} /> };
					const row = rows[args - 1];
					if (row !== undefined) show(row.terminal);
				},
	);
	useCommand(
		CloseTerminal,
		terminals === undefined || !usable || shownOf(listed) === undefined
			? undefined
			: () =>
					action.run(async (ctx) => {
						const row = shownOf(listed);
						if (row === undefined) return;
						const closed = await terminals.close({ terminal: row.terminal }, ctx);
						if (closed.kind === "busy")
							setBusy({ terminal: row.terminal, number: row.number, program: closed.program });
						else showAfter(listed, row.terminal, open);
					}),
	);
	useCommand(
		MoveTerminalUp,
		shownAt() > 0
			? () => {
					const shown = shownOf(listed);
					if (shown !== undefined) order.move(shown.terminal, "up");
				}
			: undefined,
	);
	useCommand(
		MoveTerminalDown,
		shownAt() >= 0 && shownAt() < rows.length - 1
			? () => {
					const shown = shownOf(listed);
					if (shown !== undefined) order.move(shown.terminal, "down");
				}
			: undefined,
	);
	useCommand(FocusSessionInput, () => {
		focusSessionInput();
	});
	useCommand(SwitchTerminalFocus, () => {
		const field = document.querySelector("[data-terminals-pane] [data-terminal-input]");
		if (field !== null && document.activeElement === field) focusSessionInput();
		else if (listed.length > 0) focusShown();
		else focusSessionInput();
	});
	const asked = busy === undefined ? undefined : listed.find((row) => row.terminal === busy.terminal);
	return busy === undefined || asked === undefined || terminals === undefined ? null : (
		<ConfirmSheet
			act={t("killAct")}
			data={{ "data-terminals-busy": asked.terminal }}
			onClose={() => setBusy(undefined)}
			onConfirm={async (ctx) => {
				await terminals.close({ terminal: asked.terminal, force: true }, ctx);
				showAfter(listed, asked.terminal, open);
			}}
			text={busy.program === "" ? t("killUnknown") : t("killText", busy.program)}
			title={t("killTitle", asked.number)}
		/>
	);
}

/** The terminal the pane shows: the one its section names, else the newest running, else the newest. */
function shownOf(listed: readonly TerminalRow[]): TerminalRow | undefined {
	const named = document.querySelector("[data-terminals-pane]")?.getAttribute("data-terminals-shown");
	const shown = named === null || named === undefined ? undefined : listed.find((row) => row.terminal === named);
	return shown ?? listed.findLast((row) => row.run.kind === "running") ?? listed.at(-1);
}

/** Shows the terminal beside the one just closed, else the pane with none named. */
function showAfter(rows: readonly TerminalRow[], closed: TerminalId, open: (terminal?: TerminalId) => void): void {
	const left = rows.filter((row) => row.terminal !== closed);
	const next = left.findLast((row) => row.run.kind === "running") ?? left.at(-1);
	open(next?.terminal);
}

/** The session input: the composer's field in the session around the terminals. */
function focusSessionInput(): void {
	const field = document.querySelector<HTMLElement>(
		"[data-coding-session] [data-composer-field] textarea, [data-coding-session] [data-composer-field] [contenteditable]",
	);
	field?.focus({ preventScroll: true });
}

/** Go to terminal…'s page: the session's terminals matching the query, the shown one checked; a pick shows one. */
function TerminalsPage({
	rows,
	show,
}: {
	readonly rows: readonly TerminalRow[];
	readonly show: (terminal: TerminalId) => void;
}) {
	const { t } = useMessages(messages);
	const query = useCommandMenuQuery();
	const shown = shownOf(rows)?.terminal;
	const needle = query.trim().toLowerCase();
	return (
		<CommandGroup title={messages.message("terminals")}>
			{rows
				.map((row) => ({ row, title: row.name === "" ? t("untitled", row.number) : row.name }))
				.filter(({ title }) => needle === "" || title.toLowerCase().includes(needle))
				.map(({ row, title }) => (
					<CommandItem
						icon={row.terminal === shown ? CheckIcon : undefined}
						key={row.terminal}
						onPick={() => show(row.terminal)}
						title={title}
					/>
				))}
		</CommandGroup>
	);
}
