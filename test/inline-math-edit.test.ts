import { StreamLanguage, syntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { tags } from "@lezer/highlight";
import { describe, expect, it } from "vitest";
import { inlineMathEdit, isEditingInlineMath } from "../src/inline-math-edit";
import { ImSwitcher } from "../src/im-switcher";
import { mathContextAt } from "../src/math-context";
import { T } from "./tokens";

function insertPair(state: EditorState, userEvent = "input.type") {
	const from = state.selection.main.head;
	return state.update({
		changes: [{ from, insert: "$" }, { from, insert: "$" }],
		selection: { anchor: from + 1 },
		userEvent,
	}).state;
}

describe("inline math editing", () => {
	it("recognizes the inline-math toggle's two insertions and centered cursor", () => {
		const state = EditorState.create({
			doc: "a ",
			selection: { anchor: 2 },
			extensions: [inlineMathEdit],
		});
		const paired = insertPair(state);
		expect(paired.doc.toString()).toBe("a $$");
		expect(isEditingInlineMath(paired)).toBe(true);
		expect(isEditingInlineMath(paired.update({ selection: { anchor: 4 } }).state)).toBe(false);
		expect(isEditingInlineMath(paired.update({ changes: { from: 2, to: 4 } }).state)).toBe(false);

		const filled = paired.update({ changes: { from: 3, insert: "x" }, selection: { anchor: 4 } }).state;
		expect(isEditingInlineMath(filled)).toBe(true);
		expect(mathContextAt([
			{ from: 2, to: 3, name: T.inlineBegin },
			{ from: 4, to: 5, name: T.end },
		], filled.selection.main.head)?.kind).toBe("inline");
	});

	it("keeps the marker through an edit before the active pair", () => {
		const paired = insertPair(EditorState.create({ extensions: [inlineMathEdit] }));
		const shifted = paired.update({ changes: { from: 0, insert: "a " } }).state;
		expect(shifted.selection.main.head).toBe(3);
		expect(isEditingInlineMath(shifted)).toBe(true);
	});

	it("keeps Latin when a space makes the parser drop the existing formula's math tokens", async () => {
		const math = StreamLanguage.define({
			tokenTable: {
				"formatting-math-begin": tags.punctuation,
				"formatting-math-end": tags.punctuation,
			},
			token(stream) {
				// Model Obsidian's requirement for non-whitespace next to both dollars.
				if (!/^\$\S(?:.*\S)?\$$/.test(stream.string)) {
					stream.skipToEnd();
					return null;
				}
				const pos = stream.pos;
				stream.next();
				if (pos === 0) return "formatting-math-begin";
				if (stream.eol()) return "formatting-math-end";
				return null;
			},
		});
		const formula = "$\\frac{}{}$";
		const close = formula.length - 1;
		const before = EditorState.create({
			doc: formula,
			selection: { anchor: close },
			extensions: [inlineMathEdit, math],
		});
		expect(syntaxTree(before).resolveInner(close, 1).name).toBe("formatting-math-end");
		const withSpace = before.update({
			changes: { from: close, insert: " " },
			selection: { anchor: close + 1 },
			userEvent: "input.type",
		}).state;
		expect(withSpace.doc.toString()).toBe("$\\frac{}{} $");
		expect(syntaxTree(withSpace).resolveInner(close + 1, 1).name).not.toBe("formatting-math-end");
		expect(isEditingInlineMath(withSpace)).toBe(true);

		const commands: string[] = [];
		const switcher = new ImSwitcher({
			query: async () => "rime",
			switchToLatin: async () => { commands.push("latin"); },
			restore: async (im) => { commands.push(im); },
		});
		await switcher.setForced(true);
		await switcher.setForced(isEditingInlineMath(withSpace));
		expect(commands).toEqual(["latin"]);
		const outside = withSpace.update({ selection: { anchor: close + 2 } }).state;
		await switcher.setForced(isEditingInlineMath(outside));
		expect(commands).toEqual(["latin", "rime"]);
	});

	it("keeps Latin when a space is the first character in a newly inserted pair", () => {
		const paired = insertPair(EditorState.create({ extensions: [inlineMathEdit] }));
		const spaced = paired.update({ changes: { from: 1, insert: " " }, selection: { anchor: 2 } }).state;
		expect(isEditingInlineMath(spaced)).toBe(true);
		const multiline = spaced.update({ changes: { from: 2, insert: "\n" } }).state;
		expect(isEditingInlineMath(multiline)).toBe(false);
	});

	it("does not reinterpret a typed display delimiter when the cursor moves between its dollars", () => {
		const state = EditorState.create({ doc: "$", selection: { anchor: 1 }, extensions: [inlineMathEdit] });
		const display = state.update({
			changes: { from: 1, insert: "$" },
			selection: { anchor: 2 },
			userEvent: "input.type",
		}).state;
		const between = display.update({ selection: { anchor: 1 } }).state;
		const tokens = [{ from: 0, to: 2, name: T.displayBegin }];
		expect(isEditingInlineMath(between)).toBe(false);
		expect(mathContextAt(tokens, between.selection.main.head)).toBeNull();
		expect(mathContextAt(tokens, display.selection.main.head)?.kind).toBe("display");
	});

	it("ignores pasted pairs and commands that insert a whole display block", () => {
		const state = EditorState.create({ extensions: [inlineMathEdit] });
		expect(isEditingInlineMath(insertPair(state, "input.paste"))).toBe(false);
		const block = state.update({
			changes: { from: 0, insert: "$$\n\n$$" },
			selection: { anchor: 3 },
			userEvent: "input.type",
		}).state;
		expect(isEditingInlineMath(block)).toBe(false);
	});

	it("ignores pairs in code or after an escape", () => {
		const code = StreamLanguage.define({
			tokenTable: { "inline-code": tags.monospace },
			token(stream) {
				stream.skipToEnd();
				return "inline-code";
			},
		});
		const inCode = EditorState.create({ doc: "`x`", selection: { anchor: 1 }, extensions: [inlineMathEdit, code] });
		expect(isEditingInlineMath(insertPair(inCode))).toBe(false);
		const escaped = EditorState.create({ doc: "\\", selection: { anchor: 1 }, extensions: [inlineMathEdit] });
		expect(isEditingInlineMath(insertPair(escaped))).toBe(false);
	});
});
