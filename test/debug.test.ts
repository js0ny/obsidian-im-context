import { expect, it } from "vitest";
import { describeEvaluation } from "../src/debug";
import { vimModeFromState } from "../src/vim-mode";
import { classifyPrompt } from "../src/vim-prompt";

it("formats the snapshot and switcher state", () => {
	const line = describeEvaluation(
		{ focused: true, vimEnabled: true, vimMode: "normal", inMath: true, vimPrompt: null },
		{ desired: true, forced: true, savedIm: "rime" },
	);
	expect(line).toBe("IM ctx: vim=normal math=yes focus=yes → LATIN (saved=rime)");
});

it("marks a transition still in flight and Vim disabled", () => {
	const line = describeEvaluation(
		{ focused: false, vimEnabled: false, vimMode: "normal", inMath: false, vimPrompt: null },
		{ desired: false, forced: true, savedIm: null },
	);
	expect(line).toBe("IM ctx: vim=off math=no focus=no → FREE pending (saved=none)");
});

it("reads the Vim mode from the adapter flags", () => {
	expect(vimModeFromState(undefined)).toBeNull();
	expect(vimModeFromState({ vim: null })).toBeNull();
	expect(vimModeFromState({ vim: {} })).toBe("normal");
	expect(vimModeFromState({ vim: { visualMode: true } })).toBe("visual");
	expect(vimModeFromState({ vim: { insertMode: true } })).toBe("insert");
	expect(vimModeFromState({ vim: { insertMode: true }, overwrite: true })).toBe("replace");
});

it("shows an open prompt", () => {
	const line = describeEvaluation(
		{ focused: true, vimEnabled: true, vimMode: "normal", inMath: false, vimPrompt: "search" },
		{ desired: false, forced: false, savedIm: null },
	);
	expect(line).toBe("IM ctx: vim=normal prompt=search math=no focus=yes → FREE (saved=none)");
});

it("classifies prompts by their rendered prefix", () => {
	expect(classifyPrompt(":")).toBe("ex");
	expect(classifyPrompt("/")).toBe("search");
	expect(classifyPrompt("?")).toBe("search");
	expect(classifyPrompt("replace with foo (y/n/a/q/l)")).toBe("ex");
});
