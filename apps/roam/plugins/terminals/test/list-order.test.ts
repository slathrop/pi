// The Terminals list's order (`list-order.ts`): stored ids still listed keep their places, a new terminal appends at
// the end in the server's order, a closed one drops out, and a move swaps one place.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyOrder, moveTerminal } from "../list-order.ts";

const row = (terminal: string) => ({ terminal });

describe("the terminals list order", () => {
	it("keeps stored ids still listed, appends new ones, and drops closed ones", () => {
		const listed = [row("a"), row("b"), row("c")];
		assert.deepEqual(
			applyOrder(["c", "a"], listed).map((each) => each.terminal),
			["c", "a", "b"],
		);
		assert.deepEqual(
			applyOrder(["c", "gone", "a"], [row("a"), row("b")]).map((each) => each.terminal),
			["a", "b"],
		);
		assert.deepEqual(
			applyOrder(["a", "a", "b"], listed).map((each) => each.terminal),
			["a", "b", "c"],
		);
		assert.deepEqual(
			applyOrder([], listed).map((each) => each.terminal),
			["a", "b", "c"],
		);
	});

	it("moves a terminal one place, and leaves it at the end", () => {
		assert.deepEqual(moveTerminal(["a", "b", "c"], "b", "up"), ["b", "a", "c"]);
		assert.deepEqual(moveTerminal(["a", "b", "c"], "b", "down"), ["a", "c", "b"]);
		const order = ["a", "b", "c"];
		assert.equal(moveTerminal(order, "a", "up"), order);
		assert.equal(moveTerminal(order, "c", "down"), order);
		assert.equal(moveTerminal(order, "gone", "up"), order);
	});
});
