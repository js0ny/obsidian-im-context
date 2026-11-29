import { exec } from "child_process";
import * as path from "path";
import type { ImBackend } from "./im-switcher";
import type { PlatformCommands } from "./settings";

function expandWindowsVars(value: string): string {
	return value.replace(/%([^%]+)%/g, (match, name: string) => process.env[name] ?? match);
}

export type CommandLog = (line: string) => void;

function run(command: string, extraPath: string, log?: CommandLog): Promise<string> {
	const env = { ...process.env };
	if (extraPath) {
		const dir = process.platform === "win32" ? expandWindowsVars(extraPath) : extraPath;
		env.PATH = env.PATH ? `${env.PATH}${path.delimiter}${dir}` : dir;
	}
	return new Promise((resolve, reject) => {
		exec(command, { env }, (error, stdout, stderr) => {
			log?.(`$ ${command} → exit ${error ? error.code ?? "?" : 0}, stdout ${JSON.stringify(stdout.toString().trim())}`);
			if (error) {
				reject(new Error(`\`${command}\` failed: ${error.message}${stderr ? `\n${stderr}` : ""}`));
				return;
			}
			resolve(stdout.toString());
		});
	});
}

/** Runs the user-configured shell commands; read fresh so edits apply at once. */
export class CommandBackend implements ImBackend {
	constructor(
		private readonly commands: () => PlatformCommands | null,
		private readonly log?: CommandLog,
	) {}

	async query(): Promise<string | null> {
		const c = this.commands();
		if (!c?.getCurrentIm || !c.restoreIm) return null;
		return (await run(c.getCurrentIm, c.path, this.log)).trim() || null;
	}

	async switchToLatin(): Promise<void> {
		const c = this.commands();
		if (!c?.switchToLatin) return;
		await run(c.switchToLatin, c.path, this.log);
	}

	async restore(im: string): Promise<void> {
		const c = this.commands();
		if (!c?.restoreIm) return;
		await run(c.restoreIm.split("{{im}}").join(im), c.path, this.log);
	}
}
