import { Plugin } from "obsidian";
import { syntaxTree } from "@codemirror/language";
import type { Tree } from "@lezer/common";
import { ViewPlugin, type EditorView, type ViewUpdate } from "@codemirror/view";
import { CommandBackend } from "./command-backend";
import { describeEvaluation } from "./debug";
import { inlineMathEdit, isEditingInlineMath } from "./inline-math-edit";
import { ImSwitcher } from "./im-switcher";
import { mathContextAt, type Token } from "./math-context";
import { NO_EDITOR, shouldForceLatin, type EditorSnapshot } from "./policy";
import { mergeSettings, platformKey, type ImContextSettings, type PlatformCommands } from "./settings";
import { ImContextSettingTab } from "./settings-tab";
import { vimModeFromState, type VimCmState } from "./vim-mode";
import { classifyPrompt, type VimPrompt } from "./vim-prompt";

/** The CodeMirror 5 compatible object the Vim extension attaches to `EditorView.cm`. */
interface VimCm {
	on(event: "vim-mode-change", handler: (e: { mode: string }) => void): void;
	off(event: "vim-mode-change", handler: (e: { mode: string }) => void): void;
	state?: VimCmState;
}

function* treeTokens(tree: Tree): Generator<Token> {
	const cursor = tree.cursor();
	while (cursor.next()) {
		yield { from: cursor.from, to: cursor.to, name: cursor.name };
	}
}

/**
 * What inside `view` holds keyboard focus: its content, or the input of a Vim
 * command-line prompt. codemirror-vim renders `:`, `/` and `?` prompts as
 * `<span>{prefix}<input></span>` inside a `.cm-vim-panel` panel of the editor,
 * and the input takes focus, so `EditorView.hasFocus` alone would report the
 * editor as unfocused while a command is typed.
 */
function focusTarget(view: EditorView): "content" | VimPrompt | null {
	const doc = view.dom.ownerDocument;
	if (!doc.hasFocus()) return null;
	const active = doc.activeElement;
	if (active === view.contentDOM) return "content";
	// tagName rather than instanceof: popout windows have their own HTMLInputElement.
	if (active?.tagName === "INPUT" && active.closest(".cm-vim-panel")?.closest(".cm-editor") === view.dom) {
		return classifyPrompt(active.parentElement?.textContent ?? "");
	}
	return null;
}

export default class ImContextPlugin extends Plugin {
	settings!: ImContextSettings;
	private switcher!: ImSwitcher;
	private statusBarEl!: HTMLElement;
	/** The editor that last took focus, in its content or its Vim prompt. */
	private focusedView: EditorView | null = null;
	/** IME composition in a Vim prompt, which `EditorView.composing` does not see. */
	private promptComposing = false;
	private vimHandlers = new Map<VimCm, (e: { mode: string }) => void>();
	private evaluateTimer: number | null = null;
	private unloaded = false;
	/** How the Vim mode was obtained in the last evaluation, for debug output. */
	private vimSource = "";
	private evaluationSeq = 0;

	async onload() {
		this.settings = mergeSettings(await this.loadData());
		this.addSettingTab(new ImContextSettingTab(this.app, this));
		this.statusBarEl = this.addStatusBarItem();

		const backend = new CommandBackend(
			() => this.platformCommands(),
			(line) => this.debugLog(line),
		);
		this.switcher = new ImSwitcher(backend, {
			isBlocked: () => this.promptComposing || (this.focusedView?.composing ?? false),
			onError: (error) => this.reportError(error),
		});

		this.registerEditorExtension([inlineMathEdit, this.focusTracker()]);

		this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.requestEvaluate()));
		this.app.workspace.onLayoutReady(() => this.requestEvaluate());

		this.addCommand({
			id: "reevaluate",
			name: "Re-evaluate input method",
			callback: () => this.reevaluate(),
		});
	}

	onunload() {
		this.unloaded = true;
		if (this.evaluateTimer !== null) window.clearTimeout(this.evaluateTimer);
		for (const [cm, handler] of this.vimHandlers) cm.off("vim-mode-change", handler);
		this.vimHandlers.clear();
		this.focusedView = null;
		void this.switcher.setForced(false);
	}

	async saveSettings() {
		await this.saveData(this.settings);
		if (!this.settings.debug) this.statusBarEl.setText("");
		this.requestEvaluate();
	}

	/**
	 * Entry point for anything outside the editor (commands, a future window
	 * focus hook) that wants the plugin to re-read its context.
	 */
	async reevaluate(): Promise<void> {
		this.vimSource = "";
		const seq = ++this.evaluationSeq;
		const snapshot = this.readSnapshot();
		const settled = this.switcher.setForced(shouldForceLatin(snapshot, this.settings));
		if (!this.settings.debug) return settled;
		const line = describeEvaluation(snapshot, this.switcherView());
		this.debugLog(this.vimSource ? `${line} | ${this.vimSource}` : line);
		this.statusBarEl.setText(line);
		await settled;
		// The saved IM is only known once the query command has returned.
		if (this.settings.debug && seq === this.evaluationSeq) this.statusBarEl.setText(describeEvaluation(snapshot, this.switcherView()));
	}

	private switcherView() {
		const s = this.switcher;
		return { desired: s.wantsForced, forced: s.isForced, savedIm: s.savedIm };
	}

	private debugLog(line: string) {
		if (this.settings.debug) console.debug(`[im-context] ${line}`);
	}

	/**
	 * Coalesces bursts of editor updates into one evaluation, and runs it
	 * outside CodeMirror's update cycle where reading focus/composition state
	 * is reliable.
	 */
	private requestEvaluate() {
		if (this.unloaded || this.evaluateTimer !== null) return;
		this.evaluateTimer = window.setTimeout(() => {
			this.evaluateTimer = null;
			void this.reevaluate();
		}, 0);
	}

	private focusTracker() {
		// eslint-disable-next-line @typescript-eslint/no-this-alias
		const plugin = this;
		return ViewPlugin.fromClass(
			class {
				private readonly listeners: [string, (e: Event) => void][];

				constructor(private readonly view: EditorView) {
					// Listen on view.dom, not contentDOM, so focus and composition
					// inside the Vim prompt panel are seen too. Evaluation is deferred,
					// so the transient blur while focus moves between content and
					// prompt never reaches the IM.
					const onFocusIn = () => {
						if (focusTarget(view)) plugin.focusedView = view;
						plugin.requestEvaluate();
					};
					const onCompositionEnd = () => {
						plugin.promptComposing = false;
						plugin.requestEvaluate();
					};
					this.listeners = [
						["focusin", onFocusIn],
						["focusout", () => plugin.requestEvaluate()],
						["compositionstart", (e) => (plugin.promptComposing = e.target !== view.contentDOM)],
						["compositionend", onCompositionEnd],
					];
					for (const [type, fn] of this.listeners) view.dom.addEventListener(type, fn);
					if (focusTarget(view)) plugin.focusedView = view;
					plugin.requestEvaluate();
				}

				update(update: ViewUpdate) {
					if (update.focusChanged || update.selectionSet || update.docChanged) {
						plugin.requestEvaluate();
					}
				}

				destroy() {
					for (const [type, fn] of this.listeners) this.view.dom.removeEventListener(type, fn);
					if (plugin.focusedView === this.view) {
						plugin.focusedView = null;
						plugin.promptComposing = false;
					}
					plugin.requestEvaluate();
				}
			},
		);
	}

	private readSnapshot(): EditorSnapshot {
		const view = this.focusedView;
		const target = view ? focusTarget(view) : null;
		if (!view || !target) return NO_EDITOR;
		const vimPrompt = target === "content" ? null : target;

		const vimEnabled = !!(this.app.vault as unknown as { getConfig(key: string): unknown }).getConfig("vimMode");
		const cm = (view as unknown as { cm?: VimCm }).cm;
		let vimMode = "normal";
		if (vimEnabled) {
			if (cm) this.watchVimMode(cm);
			const live = vimModeFromState(cm?.state);
			if (live) vimMode = live;
			this.vimSource =
				cm
					? `vim read ${live ?? "nothing"} from EditorView.cm.state.vim (insertMode=${cm.state?.vim?.insertMode}, visualMode=${cm.state?.vim?.visualMode}, overwrite=${cm.state?.overwrite}, mode=${cm.state?.vim?.mode})`
					: "vim enabled but EditorView.cm is missing; assuming normal";
		}

		const pos = view.state.selection.main.head;
		const inMath = !vimPrompt &&
			(isEditingInlineMath(view.state) || mathContextAt(treeTokens(syntaxTree(view.state)), pos) !== null);
		return { focused: true, vimEnabled, vimMode, inMath, vimPrompt };
	}

	private watchVimMode(cm: VimCm) {
		if (this.vimHandlers.has(cm)) return;
		// Only a trigger: the mode itself is read from the adapter's flags when
		// the deferred evaluation runs, by which time they are up to date.
		const handler = () => this.requestEvaluate();
		cm.on("vim-mode-change", handler);
		this.vimHandlers.set(cm, handler);
	}

	private platformCommands(): PlatformCommands | null {
		const key = platformKey(process.platform);
		return key ? this.settings[key] : null;
	}

	private reportError(error: unknown) {
		const message = error instanceof Error ? error.message : String(error);
		console.error(`[im-context] ${message}`);
		if (this.settings.statusBarErrors) this.statusBarEl.setText(`IM context: ${message}`);
	}
}
