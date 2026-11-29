/** Shape of `cm.state` on the CodeMirror 5 adapter Obsidian sets as `EditorView.cm`. */
export interface VimCmState {
	vim?: { insertMode?: boolean; visualMode?: boolean; mode?: string } | null;
	overwrite?: boolean;
}

/**
 * Derives the Vim mode from the adapter's live flags. Obsidian enters Vim
 * Normal mode when it creates the adapter and only fills `vim.mode` from later
 * `vim-mode-change` events, so the flags are the reliable source from the
 * very first evaluation.
 */
export function vimModeFromState(state: VimCmState | undefined): string | null {
	const vim = state?.vim;
	if (!vim) return null;
	if (vim.insertMode) return state?.overwrite ? "replace" : "insert";
	if (vim.visualMode) return "visual";
	return "normal";
}
