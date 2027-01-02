// The Terminals pane's list order as the person set it, kept per person and session on this device (a stored page
// slot, a part per session). The server lists terminals oldest first; this keeps that until the person moves one.
// A terminal the stored order still names keeps its place; a new one appends at the end; a closed one drops out.
// The pane, the phone switcher and the tab commands all read the list through `useOrderedTerminals`, so they agree.

import { arr, type SessionId } from "@earendil-works/pi-roam/v1";
import { slotOf, useHost, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { TerminalId } from "./contract.ts";
import type { TerminalRow } from "./own.ts";
import { terminalsWeb } from "./web-plugin.ts";

/** Which way a move takes a terminal in the list. */
export type TerminalMove = "up" | "down";

/** The person's order of a session's terminals on this device: their ids, first to last. */
const ListOrder = terminalsWeb.pageSlot<readonly string[]>("list-order", {
	initial: [],
	stored: { version: 1, schema: arr(TerminalId) },
});

/** A session's terminals in the person's order, and a move of one of them. */
export type OrderedTerminals = {
	readonly rows: readonly TerminalRow[];
	/** Moves `terminal` one place `direction` and keeps the new order. */
	readonly move: (terminal: TerminalId, direction: TerminalMove) => void;
};

/**
 * `rows` in the person's `stored` order: stored ids still listed keep their places, then any other row in `rows`'
 * order. Closed terminals drop out. Duplicate stored ids keep the first.
 */
export function applyOrder<T extends { readonly terminal: string }>(
	stored: readonly string[],
	rows: readonly T[],
): T[] {
	const byId = new Map(rows.map((row) => [row.terminal, row]));
	const seen = new Set<string>();
	const ordered: T[] = [];
	for (const id of stored) {
		const row = byId.get(id);
		if (row === undefined || seen.has(id)) continue;
		seen.add(id);
		ordered.push(row);
	}
	for (const row of rows) {
		if (!seen.has(row.terminal)) ordered.push(row);
	}
	return ordered;
}

/**
 * `order` with `terminal` one place `direction`. The same array when it is already at that end, or not in `order`.
 */
export function moveTerminal(order: readonly string[], terminal: string, direction: TerminalMove): readonly string[] {
	const at = order.indexOf(terminal);
	if (at < 0) return order;
	const to = direction === "up" ? at - 1 : at + 1;
	if (to < 0 || to >= order.length) return order;
	const next = order.slice();
	const swap = next[to]!;
	next[to] = terminal;
	next[at] = swap;
	return next;
}

/** Session `session`'s terminals in the person's order (see the file's head). */
export function useOrderedTerminals(session: SessionId, rows: readonly TerminalRow[]): OrderedTerminals {
	const [stored, setStored] = usePageSlot(ListOrder, session);
	const slot = slotOf(useHost(), ListOrder, session);
	const ready = useSyncExternalStore(slot.subscribe, slot.ready);
	const ordered = useMemo(() => applyOrder(stored, rows), [stored, rows]);
	const move = useCallback(
		(terminal: TerminalId, direction: TerminalMove) => {
			// A set before the record is read would win over the stored order.
			if (!ready) return;
			setStored((before) => {
				const current = applyOrder(before, rows).map((row) => row.terminal);
				const next = moveTerminal(current, terminal, direction);
				return next === current ? before : next;
			});
		},
		[ready, rows, setStored],
	);
	return useMemo(() => ({ rows: ordered, move }), [ordered, move]);
}
