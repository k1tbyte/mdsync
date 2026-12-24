/**
 * A throwaway Obsidian with its own user-data dir and a fresh vault running the built bundle over CDP; run
 * `pnpm build` first.
 */

import { randomBytes } from "node:crypto";
import { once } from "node:events";
import {
	copyFileSync,
	cpSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium, type Page } from "playwright-core";

import { killTree, OWN_GROUP, poll, spawnLogged } from "./harness";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const PLUGIN_FILES = [
	"packages/plugin/main.js",
	"packages/plugin/styles.css",
	"manifest.json",
];
const EXE =
	process.env.OBSIDIAN_EXE ?? "C:\\Program Files\\Obsidian\\Obsidian.exe";
/** An `obsidian-<version>.asar` newer than the installed app's own, from Obsidian's user-data dir. */
const ASAR = process.env.OBSIDIAN_ASAR;
const HIDDEN_DESKTOP = join(REPO, "tests/e2e/hidden-desktop.ps1");
const APP_URL = "app://obsidian.md";
const TRUST_BUTTON = /trust author and enable plugins/i;

export interface Obsidian {
	vault: string;
	page: Page;
	/** Runs in the renderer, where `app` is a global; `fn` cannot close over anything. */
	evaluate: Page["evaluate"];
	waitFor<T>(
		label: string,
		fn: () => T,
		accept: (value: T) => boolean,
	): Promise<T>;
	/** With `E2E_SHOTS` set, a PNG of the window or one element under `artifacts/e2e-shots/`. */
	shot(name: string, selector?: string): Promise<void>;
	stop(): Promise<void>;
}

export async function launchObsidian(options: {
	port: number;
	/** The plugin's data.json; null for a fresh install without one. */
	settings: object | null;
	files?: Record<string, string>;
	/** Other community plugins' folders, each named by its plugin id. */
	plugins?: string[];
}): Promise<Obsidian> {
	// attach() would drive whatever answers on the port: another Obsidian or a leftover run.
	if (await listening(options.port)) {
		throw new Error(
			`CDP port ${options.port} is already in use: close the Obsidian or process holding it`,
		);
	}
	const root = mkdtempSync(join(tmpdir(), "mdsync-e2e-"));
	const userData = join(root, "userdata");
	const vault = join(root, "vault");
	const pluginDir = join(vault, ".obsidian", "plugins", "mdsync");
	mkdirSync(pluginDir, { recursive: true });
	mkdirSync(userData);
	if (ASAR) copyFileSync(ASAR, join(userData, basename(ASAR)));
	for (const file of PLUGIN_FILES) {
		copyFileSync(join(REPO, file), join(pluginDir, basename(file)));
	}
	if (options.settings) {
		writeJson(join(pluginDir, "data.json"), options.settings);
	}
	const others = (options.plugins ?? []).map((dir) => {
		cpSync(dir, join(vault, ".obsidian", "plugins", basename(dir)), {
			recursive: true,
		});
		return basename(dir);
	});
	writeJson(join(vault, ".obsidian", "community-plugins.json"), [
		"mdsync",
		...others,
	]);
	writeJson(join(userData, "obsidian.json"), {
		vaults: {
			[randomBytes(8).toString("hex")]: {
				path: vault,
				ts: Date.now(),
				open: true,
			},
		},
	});
	for (const [path, text] of Object.entries(options.files ?? {})) {
		mkdirSync(dirname(join(vault, path)), { recursive: true });
		writeFileSync(join(vault, path), text);
	}

	const child = spawnObsidian(options.port, [
		`--remote-debugging-port=${options.port}`,
		`--user-data-dir=${userData}`,
	]);
	const exited = once(child, "exit");
	const stopProcess = async () => {
		killTree(child);
		await exited;
		// The killed helpers let go of the profile a moment after the main process.
		rmSync(root, {
			recursive: true,
			force: true,
			maxRetries: 10,
			retryDelay: 300,
		});
	};

	try {
		const { browser, page } = await poll("Obsidian window", () =>
			attach(options.port),
		);
		const obsidian: Obsidian = {
			vault,
			page,
			evaluate: page.evaluate.bind(page),
			waitFor: <T>(label: string, fn: () => T, accept: (value: T) => boolean) =>
				poll(label, async () => {
					const value = (await page.evaluate(fn)) as T;
					return accept(value) ? value : undefined;
				}),
			shot: async (name, selector) => {
				if (!process.env.E2E_SHOTS) return;
				const target = selector ? page.locator(selector).first() : page;
				await target.screenshot({ path: `artifacts/e2e-shots/${name}.png` });
			},
			stop: async () => {
				await browser.close().catch(() => undefined);
				await stopProcess();
			},
		};
		// A fresh device asks before running a vault's community plugins.
		const trust = page.getByRole("button", { name: TRUST_BUTTON });
		await poll("plugin loaded", async () => {
			if (await trust.isVisible()) await trust.click();
			const loaded = await page.evaluate(
				() => typeof app !== "undefined" && Boolean(app.plugins.plugins.mdsync),
			);
			return loaded || undefined;
		});
		// macOS defaults to native menus, which never reach the DOM the scenarios read.
		await page.evaluate(() => app.vault.setConfig("nativeMenus", false));
		return obsidian;
	} catch (error) {
		await stopProcess();
		throw error;
	}
}

declare const app: {
	plugins: { plugins: Record<string, unknown> };
	vault: { setConfig(key: string, value: unknown): void };
};

async function attach(port: number) {
	const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
	const page: Page | undefined = browser
		.contexts()
		.flatMap((context) => context.pages())
		.find((candidate) => candidate.url().startsWith(APP_URL));
	if (page) return { browser, page };
	await browser.close();
	return undefined;
}

function listening(port: number): Promise<boolean> {
	return new Promise((resolve) => {
		const socket = connect(port, "127.0.0.1");
		socket.once("connect", () => {
			socket.destroy();
			resolve(true);
		});
		socket.once("error", () => resolve(false));
	});
}

/** On Windows off screen, so it never takes focus; `E2E_VISIBLE` shows it. */
function spawnObsidian(port: number, args: string[]) {
	const label = `obsidian :${port}`;
	if (process.platform !== "win32" || process.env.E2E_VISIBLE) {
		return spawnLogged(label, EXE, args, OWN_GROUP);
	}
	return spawnLogged(
		label,
		"powershell.exe",
		[
			"-NoProfile",
			"-NonInteractive",
			"-ExecutionPolicy",
			"Bypass",
			"-File",
			HIDDEN_DESKTOP,
			EXE,
			...args,
		],
		{ windowsHide: true, ...OWN_GROUP },
	);
}

function writeJson(path: string, value: unknown): void {
	writeFileSync(path, JSON.stringify(value));
}
