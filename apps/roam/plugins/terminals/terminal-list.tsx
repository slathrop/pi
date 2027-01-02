// The desktop's list of the session's terminals on the pane's right edge, as an editor's terminal panel lists them;
// with none, its New over "No terminals", so the pane keeps its layout. Only `TerminalList` renders at each screen
// update; the list itself (`ListView`) and its rows are memo components, so an update renders only the row whose name
// or marker it changed.

import { FileTree, Text } from "@earendil-works/elanor-react";
import {
	ArrowDownwardIcon,
	ArrowUpwardIcon,
	CloseIcon,
	ContextMenu,
	useMessages,
	usePopup,
} from "@earendil-works/pi-roam/v1/web";
import { type CSSProperties, memo, useMemo, useRef } from "react";
import type { TerminalId } from "./contract.ts";
import type { TerminalMove } from "./list-order.ts";
import { useListWidth } from "./list-width.ts";
import { messages } from "./messages.ts";
import { NewButton } from "./new-terminal.tsx";
import type { TerminalRow } from "./own.ts";
import styles from "./pane.module.css";
import { PaneButton } from "./pane-button.tsx";
import { accessTo, type PaneControls } from "./pane-controls.ts";
import { useTitles, useUnseen } from "./pane-screens.ts";
import { TerminalMarkIcon, UnseenMarker, useTerminalNames } from "./terminal-mark.tsx";

/** What the pane's terminal lists show: the session's terminals and the shown one (none while there are none). */
export type TerminalListProps = {
	readonly controls: PaneControls;
	readonly rows: readonly TerminalRow[];
	readonly shown: TerminalRow | undefined;
	/** Moves a terminal one place in the list and keeps the order. */
	readonly move: (terminal: TerminalId, direction: TerminalMove) => void;
};

/** What a list draws besides its props: each terminal's name and the terminals with news. */
export type ListAnswers = {
	readonly names: ReadonlyMap<TerminalId, string>;
	readonly unseen: ReadonlySet<TerminalId>;
};

/** The list (see the file's head): its answers read from the screens, drawn by the memo `ListView`. */
export function TerminalList(props: TerminalListProps) {
	const names = useTerminalNames(props.rows, useTitles());
	const unseen = useUnseen(props.rows, props.shown?.terminal);
	return <ListView {...props} names={names} unseen={unseen} />;
}

/** The list and its splitter (see the file's head). */
const ListView = memo(function ListView({
	controls,
	rows,
	shown,
	move,
	names,
	unseen,
}: TerminalListProps & ListAnswers) {
	const { t } = useMessages(messages);
	const list = useRef<HTMLElement>(null);
	const width = useListWidth(list);
	// The tree's items, each carrying its row, the same array while the rows are (Elanor's tree asks for a stable one).
	const items = useMemo(() => rows.map((row) => ({ id: row.terminal, name: String(row.number), row })), [rows]);
	return (
		<>
			{/* biome-ignore lint/a11y/useSemanticElements: a focusable separator is the ARIA pattern for a splitter; <hr> takes no focus. */}
			<div
				aria-label={t("resizeList")}
				aria-orientation="vertical"
				aria-valuemax={width.measured.max}
				aria-valuemin={width.measured.min}
				aria-valuenow={width.measured.now}
				className={styles.splitter}
				data-terminals-splitter=""
				onKeyDown={width.onKeyDown}
				onPointerDown={width.onPointerDown}
				role="separator"
				tabIndex={0}
			/>
			<nav
				aria-label={t("terminals")}
				className={styles.list}
				data-terminals-list=""
				ref={list}
				// The width the person gave it, if any (its stylesheet clamps it to the pane).
				style={width.width === undefined ? undefined : ({ "--list-width": `${width.width}px` } as CSSProperties)}
			>
				<div className={styles.listHead}>
					<NewButton controls={controls} />
				</div>
				{rows.length === 0 ? (
					<Text className={styles.none} data-terminals-none="">
						{t("noTerminals")}
					</Text>
				) : (
					<FileTree.Root
						aria-label={t("terminals")}
						className={styles.rows}
						currentId={shown?.terminal}
						items={items}
					>
						{({ node: { row } }) => (
							<TerminalListRow
								controls={controls}
								first={rows[0]?.terminal === row.terminal}
								last={rows.at(-1)?.terminal === row.terminal}
								move={move}
								name={names.get(row.terminal)!}
								row={row}
								unseen={unseen.has(row.terminal)}
							/>
						)}
					</FileTree.Root>
				)}
			</nav>
		</>
	);
});

/** One terminal's row: its icon, its name, its marker, its × (for a person who may use its machine), its order menu. */
const TerminalListRow = memo(function TerminalListRow({
	controls,
	row,
	name,
	unseen,
	first,
	last,
	move,
}: {
	readonly controls: PaneControls;
	readonly row: TerminalRow;
	readonly name: string;
	readonly unseen: boolean;
	readonly first: boolean;
	readonly last: boolean;
	readonly move: (terminal: TerminalId, direction: TerminalMove) => void;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	return (
		<ContextMenu.Root popup={popup}>
			<ContextMenu.Trigger
				render={
					<FileTree.Item
						className={styles.row}
						data-terminals-ended={row.run.kind === "ended" ? "" : undefined}
						data-terminals-item={row.terminal}
						data-terminals-unseen={unseen ? "" : undefined}
						onClick={() => controls.show(row.terminal)}
					/>
				}
			>
				<FileTree.ItemIcon className={styles.rowIcon}>
					<TerminalMarkIcon row={row} />
				</FileTree.ItemIcon>
				<FileTree.ItemLabel className={styles.rowLabel} title={name}>
					{name}
				</FileTree.ItemLabel>
				{unseen ? <UnseenMarker label={t("unseen")} /> : null}
				{accessTo(controls, row.location.machine) !== "use" ? null : (
					<span className={styles.rowClose}>
						<PaneButton
							data={{ "data-terminals-kill": row.terminal }}
							disabled={controls.pending}
							label={row.run.kind === "ended" ? t("remove", row.number) : t("kill", row.number)}
							onClick={(event) => {
								// A press on the × is not one on its row: the row doesn't show its terminal for it.
								event.stopPropagation();
								controls.kill(row);
							}}
							// A key on the × is not one on its row either: the tree doesn't move or open for it.
							onKeyDown={(event) => event.stopPropagation()}
						>
							<CloseIcon />
						</PaneButton>
					</span>
				)}
			</ContextMenu.Trigger>
			<ContextMenu.Portal>
				<ContextMenu.Positioner>
					<ContextMenu.Popup data-terminals-menu={row.terminal}>
						<ContextMenu.Item
							data-terminals-move-up={row.terminal}
							disabled={first}
							icon={<ArrowUpwardIcon />}
							onClick={() => move(row.terminal, "up")}
						>
							{t("moveTerminalUp")}
						</ContextMenu.Item>
						<ContextMenu.Item
							data-terminals-move-down={row.terminal}
							disabled={last}
							icon={<ArrowDownwardIcon />}
							onClick={() => move(row.terminal, "down")}
						>
							{t("moveTerminalDown")}
						</ContextMenu.Item>
					</ContextMenu.Popup>
				</ContextMenu.Positioner>
			</ContextMenu.Portal>
		</ContextMenu.Root>
	);
});
