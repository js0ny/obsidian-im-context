import type { Token } from "../src/math-context";

/**
 * Token class names as produced by Obsidian's Markdown stream parser
 * (checked against Obsidian 1.15.1's app.js). Inner math tokens carry the
 * stex token class plus "math".
 */
export const T = {
	text: "",
	inlineBegin: "formatting_formatting-math_formatting-math-begin_keyword_math",
	displayBegin: "formatting_formatting-math_formatting-math-begin_keyword_math_math-block",
	end: "formatting_formatting-math_formatting-math-end_keyword_math_math-",
	math: "math",
	mathTag: "tag_math",
	escape: "escape_hmd-escape-char",
	codeFormatting: "formatting_formatting-code_inline-code",
	code: "inline-code",
	codeBlockBegin: "formatting_formatting-code-block_hmd-codeblock",
	codeBlock: "hmd-codeblock",
} as const;

/**
 * Builds a token list from `[text, className]` pairs laid end to end, and
 * returns the source text so tests can find positions by searching it.
 * Empty class names stand for plain text, which Obsidian leaves untokenised.
 */
export function tokenise(parts: [string, string][]): { text: string; tokens: Token[] } {
	const tokens: Token[] = [];
	let text = "";
	for (const [chunk, name] of parts) {
		if (name) tokens.push({ from: text.length, to: text.length + chunk.length, name });
		text += chunk;
	}
	return { text, tokens };
}
