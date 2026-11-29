import type { EditorSnapshot } from "./policy";

export interface SwitcherView {
	desired: boolean;
	forced: boolean;
	savedIm: string | null;
}

const yn = (b: boolean) => (b ? "yes" : "no");

export function describeEvaluation(snapshot: EditorSnapshot, switcher: SwitcherView): string {
	const vim = !snapshot.vimEnabled ? "off" : snapshot.vimPrompt ? `${snapshot.vimMode} prompt=${snapshot.vimPrompt}` : snapshot.vimMode;
	const target = switcher.desired ? "LATIN" : "FREE";
	const pending = switcher.desired === switcher.forced ? "" : " pending";
	return (
		`IM ctx: vim=${vim} math=${yn(snapshot.inMath)} focus=${yn(snapshot.focused)}` +
		` → ${target}${pending} (saved=${switcher.savedIm ?? "none"})`
	);
}
