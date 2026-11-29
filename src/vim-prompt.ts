export type VimPrompt = "ex" | "search";

/**
 * Classifies a Vim command-line prompt by the prefix codemirror-vim renders
 * before its input: ":" for ex commands, "/" or "?" for search. The other
 * prompt it shows, the `:s///c` "replace with … (y/n/a/q/l)" confirmation,
 * takes single-key answers, so it counts as ex.
 */
export function classifyPrompt(prefix: string): VimPrompt {
	const first = prefix.trimStart().charAt(0);
	return first === "/" || first === "?" ? "search" : "ex";
}
