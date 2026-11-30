import { syntaxTree } from "@codemirror/language";
import { MapMode, StateField, Transaction, type EditorState, type Text } from "@codemirror/state";
import { hasIgnoredMathClass, inlineMathPairAt, tokenClasses, type Token } from "./math-context";

interface Pair {
	from: number;
	to: number;
}

function isEscaped(doc: Text, pos: number): boolean {
	let start = pos;
	while (start > 0 && doc.sliceString(start - 1, start) === "\\") start--;
	return (pos - start) % 2 === 1;
}

function isActivePair(doc: Text, from: number, to: number, head: number): boolean {
	if (from >= head || head >= to || doc.lineAt(from).to < to) return false;
	if (doc.sliceString(from, from + 1) !== "$" || doc.sliceString(to - 1, to) !== "$") return false;
	if (doc.sliceString(Math.max(0, from - 1), from) === "$" || doc.sliceString(to, to + 1) === "$") return false;
	if (isEscaped(doc, from) || isEscaped(doc, to - 1)) return false;
	// An unescaped dollar inserted inside the pair can close the formula earlier.
	const body = doc.sliceString(from + 1, to - 1);
	return !/(?:^|[^\\])(?:\\\\)*\$/.test(body);
}

function parsedPair(state: EditorState): Pair | null {
	const { head } = state.selection.main;
	const line = state.doc.lineAt(head);
	if (!line.text.includes("$")) return null;
	const tokens: Token[] = [];
	syntaxTree(state).iterate({
		from: line.from,
		to: line.to,
		enter: ({ from, to, name }) => {
			if (from >= line.from && to <= line.to) tokens.push({ from, to, name });
		},
	});
	return inlineMathPairAt(tokens, head);
}

/** Keep an active inline pair through temporary syntax changes while editing it. */
export const inlineMathEdit = StateField.define<Pair | null>({
	create: () => null,
	update(previous, tr) {
		const { head, empty } = tr.newSelection.main;
		const doc = tr.newDoc;
		// Seed from the old parse before an edit can make its closing token disappear.
		const pair = previous ?? (tr.docChanged ? parsedPair(tr.startState) : null);
		if (pair) {
			const from = tr.changes.mapPos(pair.from, 1, MapMode.TrackAfter);
			const to = tr.changes.mapPos(pair.to, -1, MapMode.TrackBefore);
			if (from !== null && to !== null && isActivePair(doc, from, to, head)) {
				return { from, to };
			}
		}

		// The inline-math toggle inserts both dollars at the old cursor and
		// explicitly places the new cursor between them.
		const cursor = tr.startState.selection.main;
		if (!empty || !cursor.empty || !tr.selection || tr.annotation(Transaction.userEvent) !== "input.type") return null;
		if (head === 0 || !isActivePair(doc, head - 1, head + 1, head)) return null;

		let insertedPair: Pair | null = null;
		tr.changes.iterChanges((from, to, fromNew, toNew) => {
			if (from === cursor.head && from === to && fromNew === head - 1 && toNew === head + 1) {
				insertedPair = { from: fromNew, to: toNew };
			}
		});
		return insertedPair;
	},
});

export function isEditingInlineMath(state: EditorState): boolean {
	const pair = state.field(inlineMathEdit, false);
	if (!pair) return false;
	const tree = syntaxTree(state);
	return !hasIgnoredMathClass(tokenClasses(tree.resolveInner(pair.from, 1).name)) &&
		!hasIgnoredMathClass(tokenClasses(tree.resolveInner(pair.to, -1).name));
}
