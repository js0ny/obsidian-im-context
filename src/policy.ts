export interface PolicyOptions {
	/** Force Latin while Vim is in a non-Insert mode. */
	vimMode: boolean;
	/** Force Latin while the cursor is inside `$...$` or `$$...$$`. */
	math: boolean;
}

/** What the plugin reads from the focused editor at evaluation time. */
export interface EditorSnapshot {
	/** A Markdown editor has keyboard focus. */
	focused: boolean;
	vimEnabled: boolean;
	/** Mode name as reported by the Vim extension, e.g. "normal", "insert". */
	vimMode: string;
	inMath: boolean;
}

export const NO_EDITOR: EditorSnapshot = {
	focused: false,
	vimEnabled: false,
	vimMode: "normal",
	inMath: false,
};

// Replace mode types text just like Insert, so it gets the same treatment;
// Vim's own InsertEnter/InsertLeave fire for it as well.
const TYPING_MODES = new Set(["insert", "replace"]);

export function isTypingMode(mode: string): boolean {
	return TYPING_MODES.has(mode);
}

export function shouldForceLatin(
	snapshot: EditorSnapshot,
	options: PolicyOptions,
): boolean {
	if (!snapshot.focused) return false;
	const vimForces =
		options.vimMode && snapshot.vimEnabled && !isTypingMode(snapshot.vimMode);
	const mathForces = options.math && snapshot.inMath;
	return vimForces || mathForces;
}
