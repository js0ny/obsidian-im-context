/**
 * A leaf token from Obsidian's Markdown syntax tree. Obsidian's editor uses a
 * CodeMirror 6 stream parser (HyperMD-derived), so each token's node name is
 * its CSS classes joined by "_", e.g.
 * "formatting_formatting-math_formatting-math-begin_keyword_math".
 */
export interface Token {
	from: number;
	to: number;
	name: string;
}

export type MathKind = "inline" | "display";

export interface MathContext {
	kind: MathKind;
	/** Offset of the opening delimiter. */
	from: number;
}

const MATH_BEGIN = "formatting-math-begin";
const MATH_END = "formatting-math-end";
const DISPLAY = "math-block";
// Obsidian's own math scanner ignores code-block tokens; do the same so a
// ```math fence or `$` inside code never opens a formula.
const IGNORED = ["hmd-codeblock", "inline-code"];

export function tokenClasses(name: string): Set<string> {
	return new Set(name.split(/[_ ]+/).filter(Boolean));
}

export function hasIgnoredMathClass(classes: Set<string>): boolean {
	return IGNORED.some((c) => classes.has(c));
}

/**
 * Whether `pos` lies between the delimiters of a formula. Positions right
 * after the opening delimiter and right before the closing one count as
 * inside; positions before the opening or after the closing do not.
 * An unclosed formula extends to the end of the document, matching how
 * Obsidian highlights it.
 *
 * `tokens` must be in document order. Iteration stops at the first token
 * starting at or after `pos`, so callers can pass a lazy cursor over the
 * whole tree.
 */
export function mathContextAt(
	tokens: Iterable<Token>,
	pos: number,
): MathContext | null {
	let open: { token: Token; kind: MathKind } | null = null;
	for (const token of tokens) {
		if (token.from >= pos) break;
		const classes = tokenClasses(token.name);
		if (hasIgnoredMathClass(classes)) continue;
		if (classes.has(MATH_BEGIN)) {
			open = { token, kind: classes.has(DISPLAY) ? "display" : "inline" };
		} else if (classes.has(MATH_END)) {
			open = null;
		}
	}
	if (!open || open.token.to > pos) return null;
	return { kind: open.kind, from: open.token.from };
}

/** Find the enclosing inline formula's existing delimiter pair on this line. */
export function inlineMathPairAt(tokens: Token[], pos: number): { from: number; to: number } | null {
	const context = mathContextAt(tokens, pos);
	if (context?.kind !== "inline") return null;
	for (const token of tokens) {
		if (token.from < pos) continue;
		const classes = tokenClasses(token.name);
		if (hasIgnoredMathClass(classes)) continue;
		if (classes.has(MATH_BEGIN)) break;
		if (classes.has(MATH_END)) return { from: context.from, to: token.to };
	}
	return null;
}
