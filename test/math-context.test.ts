import { describe, expect, it } from "vitest";
import { mathContextAt } from "../src/math-context";
import { T, tokenise } from "./tokens";

function inMathAt(parts: [string, string][], marker: string, offset = 0) {
	const { text, tokens } = tokenise(parts);
	const at = text.indexOf(marker);
	if (at < 0) throw new Error(`marker ${marker} not found`);
	return mathContextAt(tokens, at + offset);
}

// "a $x+y$ b"
const inline: [string, string][] = [
	["a ", T.text],
	["$", T.inlineBegin],
	["x", T.math],
	["+", T.math],
	["y", T.math],
	["$", T.end],
	[" b", T.text],
];

// "p\n$$\n\\frac{1}{2}\n\n$$\nq"
const display: [string, string][] = [
	["p\n", T.text],
	["$$", T.displayBegin],
	["\n", T.text],
	["\\frac", T.mathTag],
	["{1}{2}", T.math],
	["\n\n", T.text],
	["$$", T.end],
	["\nq", T.text],
];

describe("inline math", () => {
	it("is outside before the opening dollar", () => {
		expect(inMathAt(inline, "$x")).toBeNull();
	});

	it("is inside right after the opening dollar", () => {
		expect(inMathAt(inline, "x")).toEqual({ kind: "inline", from: 2 });
	});

	it("is inside right before the closing dollar", () => {
		expect(inMathAt(inline, "$ b")?.kind).toBe("inline");
	});

	it("is outside right after the closing dollar", () => {
		expect(inMathAt(inline, " b")).toBeNull();
	});

	it("treats an empty pair as inside, e.g. after typing $ with auto-pairing", () => {
		const parts: [string, string][] = [
			["$", T.inlineBegin],
			["$", T.end],
		];
		expect(inMathAt(parts, "$", 1)?.kind).toBe("inline");
	});

	it("separates adjacent formulas", () => {
		const parts: [string, string][] = [
			["$", T.inlineBegin],
			["a", T.math],
			["$", T.end],
			["$", T.inlineBegin],
			["b", T.math],
			["$", T.end],
		];
		expect(inMathAt(parts, "$$")).not.toBeNull();
		expect(inMathAt(parts, "$$", 1)).toBeNull();
		expect(inMathAt(parts, "b")).not.toBeNull();
	});

	it("extends an unclosed formula to the end", () => {
		const parts: [string, string][] = [
			["$", T.inlineBegin],
			["abc", T.math],
		];
		expect(inMathAt(parts, "c", 1)).not.toBeNull();
	});
});

describe("display math", () => {
	it("is outside before the opening $$", () => {
		expect(inMathAt(display, "$$")).toBeNull();
	});

	it("is outside between the two opening dollars", () => {
		expect(inMathAt(display, "$$", 1)).toBeNull();
	});

	it("is inside right after the opening $$", () => {
		expect(inMathAt(display, "$$", 2)).toEqual({ kind: "display", from: 2 });
	});

	it("is inside on an untokenised blank line", () => {
		expect(inMathAt(display, "\n\n", 1)?.kind).toBe("display");
	});

	it("is inside right before the closing $$", () => {
		expect(inMathAt(display, "$$\nq")?.kind).toBe("display");
	});

	it("is outside after the closing $$", () => {
		expect(inMathAt(display, "$$\nq", 2)).toBeNull();
		expect(inMathAt(display, "q")).toBeNull();
	});

	it("covers \\text{} as part of the formula", () => {
		const parts: [string, string][] = [
			["$", T.inlineBegin],
			["\\text", T.mathTag],
			["{", T.math],
			["word", T.math],
			["}", T.math],
			["$", T.end],
		];
		expect(inMathAt(parts, "word")).not.toBeNull();
	});
});

describe("dollars that are not math", () => {
	it("ignores an escaped \\$", () => {
		// "\$5 and \$6": Obsidian tokenises these as escapes, not math.
		const parts: [string, string][] = [
			["\\$", T.escape],
			["5 and ", T.text],
			["\\$", T.escape],
			["6", T.text],
		];
		expect(inMathAt(parts, "5 and")).toBeNull();
		expect(inMathAt(parts, "6")).toBeNull();
	});

	it("ignores $ inside inline code", () => {
		const parts: [string, string][] = [
			["`", T.codeFormatting],
			["$x$", T.code],
			["`", T.codeFormatting],
			[" after", T.text],
		];
		expect(inMathAt(parts, "x")).toBeNull();
		expect(inMathAt(parts, "after")).toBeNull();
	});

	it("ignores math classes on code-block tokens", () => {
		const parts: [string, string][] = [
			["```math", T.codeBlockBegin],
			["\n", T.text],
			["$$", `${T.displayBegin}_hmd-codeblock`],
			["x", `${T.math}_hmd-codeblock`],
			["\n", T.text],
			["```", T.codeBlockBegin],
			["\nafter", T.text],
		];
		expect(inMathAt(parts, "x")).toBeNull();
		expect(inMathAt(parts, "after")).toBeNull();
	});
});

it("stops reading tokens past the cursor", () => {
	const seen: number[] = [];
	const { tokens } = tokenise(inline);
	function* lazy() {
		for (const t of tokens) {
			seen.push(t.from);
			yield t;
		}
	}
	mathContextAt(lazy(), 3);
	expect(Math.max(...seen)).toBe(3);
});
