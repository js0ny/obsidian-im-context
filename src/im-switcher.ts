export interface ImBackend {
	/** Identifier of the active IM, or null if it cannot be queried. */
	query(): Promise<string | null>;
	switchToLatin(): Promise<void>;
	restore(im: string): Promise<void>;
}

export interface ImSwitcherHooks {
	/** While true, no command is started (e.g. an IME composition is open). */
	isBlocked?(): boolean;
	onError?(error: unknown): void;
}

/**
 * Drives the IM towards a desired "forced Latin" / "free" state.
 *
 * IM commands are separate processes that can finish in any order, so only
 * one runs at a time and each step re-reads the latest desired state. The IM
 * to restore is captured once, at the free → forced transition; leaving the
 * forced state restores exactly that.
 */
export class ImSwitcher {
	private desired = false;
	private actual = false;
	private saved: string | null = null;
	private running: Promise<void> | null = null;

	constructor(
		private readonly backend: ImBackend,
		private readonly hooks: ImSwitcherHooks = {},
	) {}

	get wantsForced(): boolean {
		return this.desired;
	}

	get isForced(): boolean {
		return this.actual;
	}

	get savedIm(): string | null {
		return this.saved;
	}

	/** Request a state and return a promise that settles once idle. */
	setForced(forced: boolean): Promise<void> {
		this.desired = forced;
		return this.resume();
	}

	/** Continue pending work, e.g. after a composition ends. */
	resume(): Promise<void> {
		if (!this.running) {
			this.running = this.pump().finally(() => {
				this.running = null;
			});
		}
		return this.running;
	}

	private async pump(): Promise<void> {
		while (this.desired !== this.actual && !this.hooks.isBlocked?.()) {
			if (this.desired) {
				await this.force();
			} else {
				await this.release();
			}
		}
	}

	private async force(): Promise<void> {
		try {
			this.saved = await this.backend.query();
		} catch (error) {
			this.saved = null;
			this.hooks.onError?.(error);
		}
		// Mark the state reached even on failure; retrying a broken command on
		// every loop iteration would spin.
		this.actual = true;
		try {
			await this.backend.switchToLatin();
		} catch (error) {
			this.hooks.onError?.(error);
		}
	}

	private async release(): Promise<void> {
		const im = this.saved;
		this.saved = null;
		this.actual = false;
		if (im === null || im === "") return;
		try {
			await this.backend.restore(im);
		} catch (error) {
			this.hooks.onError?.(error);
		}
	}
}
