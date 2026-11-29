import { Plugin } from "obsidian";
import { syntaxTree } from "@codemirror/language";
import type { Tree } from "@lezer/common";
import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { CommandBackend } from "./command-backend";
import { ImSwitcher } from "./im-switcher";
import { mathContextAt, type Token } from "./math-context";
import { NO_EDITOR, shouldForceLatin, type EditorSnapshot } from "./policy";
import { mergeSettings, platformKey, type ImContextSettings, type PlatformCommands } from "./settings";
import { ImContextSettingTab } from "./settings-tab";

/** The CodeMirror 5 compatible object the Vim extension attaches to `EditorView.cm`. */
interface VimCm {
	on(event: "vim-mode-change", handler: (e: { mode: string }) => void): void;
	off(event: "vim-mode-change", handler: (e: { mode: string }) => void): void;
	state?: { vim?: { insertMode?: boolean; visualMode?: boolean; mode?: string } };
}

function* treeTokens(tree: Tree): Generator<Token> {
	const cursor = tree.cursor();
	while (cursor.next()) {
		yield { from: cursor.from, to: cursor.to, name: cursor.name };
	}
}

export default class ImContextPlugin extends Plugin {
	settings!: ImContextSettings;
	private switcher!: ImSwitcher;
	private statusBarEl!: HTMLElement;
	private focusedView: EditorView | null = null;
	private vimModes = new WeakMap<VimCm, string>();
	private vimHandlers = new Map<VimCm, (e: { mode: string }) => void>();
	private evaluateTimer: number | null = null;
	private unloaded = false;

	async onload() {
		this.settings = mergeSettings(await this.loadData());
		this.addSettingTab(new ImContextSettingTab(this.app, this));
		this.statusBarEl = this.addStatusBarItem();

		this.switcher = new ImSwitcher(new CommandBackend(() => this.platformCommands()), {
			isBlocked: () => this.focusedView?.composing ?? false,
			onError: (error) => this.reportError(error),
		});

		this.registerEditorExtension([
			this.focusTracker(),
			EditorView.domEventHandlers({
				compositionend: () => {
					this.requestEvaluate();
				},
			}),
		]);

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
		this.requestEvaluate();
	}

	/**
	 * Entry point for anything outside the editor (commands, a future window
	 * focus hook) that wants the plugin to re-read its context.
	 */
	reevaluate(): Promise<void> {
		return this.switcher.setForced(shouldForceLatin(this.readSnapshot(), this.settings));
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
				constructor(private readonly view: EditorView) {
					if (view.hasFocus) plugin.focusedView = view;
					plugin.requestEvaluate();
				}

				update(update: ViewUpdate) {
					if (update.focusChanged) {
						if (update.view.hasFocus) plugin.focusedView = update.view;
						else if (plugin.focusedView === update.view) plugin.focusedView = null;
					}
					if (update.focusChanged || update.selectionSet || update.docChanged) {
						plugin.requestEvaluate();
					}
				}

				destroy() {
					if (plugin.focusedView === this.view) plugin.focusedView = null;
					plugin.requestEvaluate();
				}
			},
		);
	}

	private readSnapshot(): EditorSnapshot {
		const view = this.focusedView;
		if (!view || !view.hasFocus) return NO_EDITOR;

		const vimEnabled = !!(this.app.vault as unknown as { getConfig(key: string): unknown }).getConfig("vimMode");
		const cm = (view as unknown as { cm?: VimCm }).cm;
		let vimMode = "normal";
		if (vimEnabled && cm) {
			this.watchVimMode(cm);
			vimMode = this.vimModes.get(cm) ?? (cm.state?.vim?.insertMode ? "insert" : "normal");
		}

		const pos = view.state.selection.main.head;
		const inMath = mathContextAt(treeTokens(syntaxTree(view.state)), pos) !== null;
		return { focused: true, vimEnabled, vimMode, inMath };
	}

	private watchVimMode(cm: VimCm) {
		if (this.vimHandlers.has(cm)) return;
		const handler = (e: { mode: string }) => {
			if (!e?.mode) return;
			this.vimModes.set(cm, e.mode);
			this.requestEvaluate();
		};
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
