export interface PlatformCommands {
	/** Extra directory appended to PATH for the IM commands only. */
	path: string;
	getCurrentIm: string;
	switchToLatin: string;
	/** `{{im}}` is replaced with the output of `getCurrentIm`. */
	restoreIm: string;
}

export interface ImContextSettings {
	macos: PlatformCommands;
	windows: PlatformCommands;
	linux: PlatformCommands;
	vimMode: boolean;
	math: boolean;
	statusBarErrors: boolean;
	debug: boolean;
}

export type PlatformKey = "macos" | "windows" | "linux";

export const DEFAULT_SETTINGS: ImContextSettings = {
	macos: {
		path: "/opt/homebrew/bin",
		getCurrentIm: "im-select",
		switchToLatin: "im-select com.apple.keylayout.ABC",
		restoreIm: "im-select {{im}}",
	},
	windows: {
		path: "%USERPROFILE%\\AppData\\Local\\bin",
		getCurrentIm: "im-select.exe",
		switchToLatin: "im-select.exe 1033",
		restoreIm: "im-select.exe {{im}}",
	},
	linux: {
		path: "/usr/bin",
		getCurrentIm: "fcitx5-remote -n",
		switchToLatin: "fcitx5-remote -c",
		restoreIm: "fcitx5-remote -s {{im}}",
	},
	vimMode: true,
	math: true,
	statusBarErrors: false,
	debug: false,
};

export function platformKey(platform: string): PlatformKey | null {
	switch (platform) {
		case "darwin":
			return "macos";
		case "win32":
			return "windows";
		case "linux":
		case "freebsd":
		case "openbsd":
			return "linux";
		default:
			return null;
	}
}

export function mergeSettings(stored: unknown): ImContextSettings {
	const data = (stored ?? {}) as Partial<ImContextSettings>;
	return {
		...DEFAULT_SETTINGS,
		...data,
		macos: { ...DEFAULT_SETTINGS.macos, ...data.macos },
		windows: { ...DEFAULT_SETTINGS.windows, ...data.windows },
		linux: { ...DEFAULT_SETTINGS.linux, ...data.linux },
	};
}
