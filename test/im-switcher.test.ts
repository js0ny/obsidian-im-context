import { describe, expect, it } from "vitest";
import { ImSwitcher, type ImBackend } from "../src/im-switcher";
import { shouldForceLatin, type EditorSnapshot, type PolicyOptions } from "../src/policy";

/** A fake IM whose commands resolve only when the test says so. */
class FakeIm implements ImBackend {
	current = "rime";
	log: string[] = [];
	private pending: (() => void)[] = [];
	manual = false;
	failQuery = false;

	private step<T>(apply: () => T): Promise<T> {
		if (!this.manual) return Promise.resolve(apply());
		return new Promise((resolve) => this.pending.push(() => resolve(apply())));
	}

	query() {
		this.log.push("query");
		return this.step(() => {
			if (this.failQuery) throw new Error("query failed");
			return this.current;
		});
	}

	switchToLatin() {
		this.log.push("latin");
		return this.step(() => {
			this.current = "keyboard-us";
		});
	}

	restore(im: string) {
		this.log.push(`restore ${im}`);
		return this.step(() => {
			this.current = im;
		});
	}

	get inFlight() {
		return this.pending.length;
	}

	/** Completes the oldest pending command and lets the switcher react. */
	async finishNext() {
		this.pending.shift()?.();
		await new Promise((r) => setTimeout(r, 0));
	}
}

const BOTH: PolicyOptions = { vimMode: true, math: true };

function snapshot(partial: Partial<EditorSnapshot>): EditorSnapshot {
	return { focused: true, vimEnabled: true, vimMode: "normal", inMath: false, vimPrompt: null, ...partial };
}

/** Policy + switcher, the way the plugin wires them. */
function harness(options: PolicyOptions = BOTH) {
	const im = new FakeIm();
	const switcher = new ImSwitcher(im);
	const update = (s: Partial<EditorSnapshot>) => switcher.setForced(shouldForceLatin(snapshot(s), options));
	return { im, switcher, update };
}

describe("vim mode", () => {
	it("forces Latin on leaving Insert and restores on entering it", async () => {
		const { im, update } = harness();
		await update({ vimMode: "insert" });
		expect(im.log).toEqual([]);

		await update({ vimMode: "normal" });
		expect(im.current).toBe("keyboard-us");

		await update({ vimMode: "insert" });
		expect(im.current).toBe("rime");
		expect(im.log).toEqual(["query", "latin", "restore rime"]);
	});

	it("treats Visual like Normal and Replace like Insert", () => {
		expect(shouldForceLatin(snapshot({ vimMode: "visual" }), BOTH)).toBe(true);
		expect(shouldForceLatin(snapshot({ vimMode: "replace" }), BOTH)).toBe(false);
	});

	it("does not query again while staying forced across non-Insert modes", async () => {
		const { im, update } = harness();
		await update({ vimMode: "normal" });
		await update({ vimMode: "visual" });
		await update({ vimMode: "normal" });
		expect(im.log).toEqual(["query", "latin"]);
	});
});

describe("math", () => {
	it("forces Latin entering inline or display math and restores leaving it", async () => {
		const { im, update } = harness();
		await update({ vimMode: "insert", inMath: true });
		expect(im.current).toBe("keyboard-us");
		await update({ vimMode: "insert", inMath: false });
		expect(im.current).toBe("rime");
	});

	it("still works with Vim disabled", async () => {
		const { im, update } = harness();
		await update({ vimEnabled: false, vimMode: "normal" });
		expect(im.log).toEqual([]);
		await update({ vimEnabled: false, inMath: true });
		expect(im.current).toBe("keyboard-us");
		await update({ vimEnabled: false, inMath: false });
		expect(im.current).toBe("rime");
	});

	it("respects each toggle independently", () => {
		const vimOnly = { vimMode: true, math: false };
		const mathOnly = { vimMode: false, math: true };
		expect(shouldForceLatin(snapshot({ vimMode: "insert", inMath: true }), vimOnly)).toBe(false);
		expect(shouldForceLatin(snapshot({ vimMode: "normal" }), mathOnly)).toBe(false);
	});
});

describe("mode and math overlap", () => {
	it("stays Latin on Normal → Insert inside math, restores only on leaving math", async () => {
		const { im, update } = harness();
		await update({ vimMode: "normal", inMath: true });
		expect(im.current).toBe("keyboard-us");

		await update({ vimMode: "insert", inMath: true });
		expect(im.current).toBe("keyboard-us");

		await update({ vimMode: "insert", inMath: false });
		expect(im.current).toBe("rime");
		expect(im.log).toEqual(["query", "latin", "restore rime"]);
	});

	it("stays Latin on leaving math in Normal mode, restores on Insert", async () => {
		const { im, update } = harness();
		await update({ vimMode: "insert", inMath: true });
		await update({ vimMode: "normal", inMath: true });
		await update({ vimMode: "normal", inMath: false });
		expect(im.current).toBe("keyboard-us");
		await update({ vimMode: "insert", inMath: false });
		expect(im.current).toBe("rime");
	});
});

describe("vim command-line prompts", () => {
	it("forces Latin in an ex prompt even outside math", async () => {
		const { im, update } = harness();
		await update({ vimMode: "insert" });
		await update({ vimMode: "normal", vimPrompt: "ex" });
		expect(im.current).toBe("keyboard-us");
	});

	it("releases in a search prompt even when the editor cursor is inside math", async () => {
		const { im, update } = harness();
		await update({ vimMode: "normal", inMath: true });
		expect(im.current).toBe("keyboard-us");
		await update({ vimMode: "normal", inMath: true, vimPrompt: "search" });
		expect(im.current).toBe("rime");
	});

	it("returns to the normal rules when the prompt closes", async () => {
		const { im, update } = harness();
		await update({ vimMode: "normal", vimPrompt: "search" });
		expect(im.log).toEqual([]);
		await update({ vimMode: "normal", vimPrompt: null });
		expect(im.current).toBe("keyboard-us");
		await update({ vimMode: "normal", vimPrompt: "ex" });
		await update({ vimMode: "insert", vimPrompt: null });
		expect(im.current).toBe("rime");
	});

	it("does not force an ex prompt when the Vim rule is off", () => {
		expect(shouldForceLatin(snapshot({ vimPrompt: "ex" }), { vimMode: false, math: true })).toBe(false);
	});

	it("ignores a prompt when Vim is disabled", () => {
		expect(shouldForceLatin(snapshot({ vimEnabled: false, vimPrompt: "search", inMath: true }), BOTH)).toBe(true);
		expect(shouldForceLatin(snapshot({ vimEnabled: false, vimPrompt: "ex" }), BOTH)).toBe(false);
	});
});

describe("focus", () => {
	it("only the focused editor forces Latin", async () => {
		const { im, update } = harness();
		await update({ focused: false, vimMode: "normal", inMath: true });
		expect(im.log).toEqual([]);
		await update({ vimMode: "normal" });
		await update({ focused: false });
		expect(im.current).toBe("rime");
	});
});

describe("restore", () => {
	it("restores the IM active right before forcing, not one seen earlier", async () => {
		const { im, update } = harness();
		await update({ vimMode: "normal" });
		await update({ vimMode: "insert" });
		im.current = "mozc";
		await update({ vimMode: "normal" });
		im.current = "keyboard-us";
		await update({ vimMode: "insert" });
		expect(im.current).toBe("mozc");
	});

	it("only switches to Latin when the IM cannot be queried", async () => {
		const errors: unknown[] = [];
		const im = new FakeIm();
		im.failQuery = true;
		const switcher = new ImSwitcher(im, { onError: (e) => errors.push(e) });
		await switcher.setForced(true);
		await switcher.setForced(false);
		expect(im.log).toEqual(["query", "latin"]);
		expect(errors).toHaveLength(1);
	});
});

describe("async safety", () => {
	it("runs one command at a time", async () => {
		const { im, switcher } = harness();
		im.manual = true;
		const done = switcher.setForced(true);
		void switcher.setForced(false);
		void switcher.setForced(true);
		expect(im.inFlight).toBe(1);
		while (im.inFlight) {
			expect(im.inFlight).toBe(1);
			await im.finishNext();
		}
		await done;
	});

	it("ends in the latest desired state after rapid toggles", async () => {
		const { im, switcher } = harness();
		im.manual = true;
		const done = switcher.setForced(true);
		void switcher.setForced(false);
		void switcher.setForced(true);
		void switcher.setForced(false);
		while (im.inFlight) await im.finishNext();
		await done;
		expect(switcher.isForced).toBe(false);
		expect(im.current).toBe("rime");
	});

	it("re-queries after a restore that raced with a new force", async () => {
		const { im, switcher } = harness();
		await switcher.setForced(true);
		im.manual = true;
		const done = switcher.setForced(false);
		void switcher.setForced(true);
		while (im.inFlight) await im.finishNext();
		await done;
		expect(im.log).toEqual(["query", "latin", "restore rime", "query", "latin"]);
		expect(switcher.savedIm).toBe("rime");
		expect(im.current).toBe("keyboard-us");
	});

	it("waits while blocked by an IME composition and resumes afterwards", async () => {
		const im = new FakeIm();
		let composing = true;
		const switcher = new ImSwitcher(im, { isBlocked: () => composing });
		await switcher.setForced(true);
		expect(im.log).toEqual([]);
		composing = false;
		await switcher.resume();
		expect(im.current).toBe("keyboard-us");
	});

	it("stops between steps if a composition starts mid-transition", async () => {
		const im = new FakeIm();
		let composing = false;
		const switcher = new ImSwitcher(im, { isBlocked: () => composing });
		im.manual = true;
		const done = switcher.setForced(true);
		void switcher.setForced(false);
		await im.finishNext();
		composing = true;
		while (im.inFlight) await im.finishNext();
		await done;
		expect(im.log).toEqual(["query", "latin"]);
		composing = false;
		im.manual = false;
		await switcher.resume();
		expect(im.current).toBe("rime");
	});
});
