import { App, PluginSettingTab, Setting } from "obsidian";
import type ImContextPlugin from "./main";
import { DEFAULT_SETTINGS, type PlatformCommands, type PlatformKey } from "./settings";

const PLATFORMS: { key: PlatformKey; title: string; note?: string }[] = [
	{ key: "macos", title: "macOS" },
	{ key: "windows", title: "Windows" },
	{
		key: "linux",
		title: "Linux",
		note: "Obsidian from Snap or Flatpak usually cannot reach the host IM tools; use the AppImage, deb or Nix package. See the README for fcitx, fcitx5 and ibus examples.",
	},
];

export class ImContextSettingTab extends PluginSettingTab {
	constructor(app: App, private readonly plugin: ImContextPlugin) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		const settings = this.plugin.settings;
		containerEl.empty();

		new Setting(containerEl)
			.setName("Latin in Vim non-Insert modes")
			.setDesc("Force the Latin input method while Vim is in Normal, Visual or another non-Insert mode.")
			.addToggle((t) =>
				t.setValue(settings.vimMode).onChange(async (v) => {
					settings.vimMode = v;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName("Latin inside math")
			.setDesc("Force the Latin input method while the cursor is inside $...$ or $$...$$.")
			.addToggle((t) =>
				t.setValue(settings.math).onChange(async (v) => {
					settings.math = v;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName("Show errors in status bar")
			.setDesc("Errors are always logged to the developer console.")
			.addToggle((t) =>
				t.setValue(settings.statusBarErrors).onChange(async (v) => {
					settings.statusBarErrors = v;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName("Debug")
			.setDesc(
				"Show the evaluated context and decision in the status bar, and log every evaluation and IM command to the developer console.",
			)
			.addToggle((t) =>
				t.setValue(settings.debug).onChange(async (v) => {
					settings.debug = v;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl).setHeading().setName("Input method commands");
		new Setting(containerEl).setDesc(
			"Commands run through the system shell. Restoring needs both \"Get current IM\" and \"Restore IM\"; leave either blank to only switch to Latin.",
		);

		for (const { key, title, note } of PLATFORMS) {
			new Setting(containerEl).setHeading().setName(title);
			if (note) new Setting(containerEl).setDesc(note);
			this.addCommandSettings(settings[key], DEFAULT_SETTINGS[key]);
		}
	}

	private addCommandSettings(commands: PlatformCommands, defaults: PlatformCommands) {
		const fields: { field: keyof PlatformCommands; name: string; desc: string }[] = [
			{ field: "path", name: "Extra PATH", desc: "Directory appended to PATH for these commands only." },
			{ field: "getCurrentIm", name: "Get current IM", desc: "Prints an identifier of the active input method." },
			{ field: "switchToLatin", name: "Switch to Latin", desc: "Activates the Latin input method." },
			{ field: "restoreIm", name: "Restore IM", desc: "{{im}} is replaced with the saved identifier." },
		];
		for (const { field, name, desc } of fields) {
			new Setting(this.containerEl)
				.setName(name)
				.setDesc(desc)
				.addText((text) =>
					text
						.setPlaceholder(defaults[field])
						.setValue(commands[field])
						.onChange(async (value) => {
							commands[field] = value;
							await this.plugin.saveSettings();
						}),
				);
		}
	}
}
