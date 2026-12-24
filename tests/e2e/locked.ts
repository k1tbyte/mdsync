/**
 * Password-protected notes: whatever Obsidian does with an open one, the disk holds no readable text. What
 * keeps it so replaces undocumented methods, so run this against a new Obsidian before anything else.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

import { CLEAN, clickMenuItem, fill, press, sync, unlock } from "./device";
import { check, poll, runScenario, sleep } from "./harness";
import { launchObsidian, type Obsidian } from "./obsidian";
import { startS3 } from "./s3";
import { s3Vault } from "./sharing";

// biome-ignore lint/suspicious/noExplicitAny: the renderer's app is untyped here.
declare const app: any;

const S3_PORT = Number(process.env.S3_PORT ?? 8870);
const CDP_PORT = Number(process.env.CDP_PORT ?? 9270);
const PASSPHRASE = "locked-passphrase";
const PASSWORD = "note password";
const NEW_PASSWORD = "second password";
/** Typed into locked notes only: anywhere on the disk it is a leak. */
const SECRET = "xylophonequartz";
const NOTE = "Diary.md";
const LOCKED = "Diary.mdlock";
/** Obsidian's debounced save and the write after it. */
const SAVE_MS = 3000;
const VIEW = "mdsync-locked-note";

/** Each makes Obsidian reopen the file as type "markdown"; an older one lacks some. */
const MODES: readonly [string, () => unknown][] = [
	[
		"the header's reading view",
		() => app.workspace.activeLeaf.view.onSwitchView(new MouseEvent("click")),
	],
	[
		"back by the command",
		() => app.commands.executeCommandById("markdown:toggle-preview"),
	],
	[
		"source mode",
		() => app.commands.executeCommandById("editor:toggle-source"),
	],
	[
		"live preview",
		() => app.commands.executeCommandById("editor:toggle-source"),
	],
	[
		"the inline title",
		() => app.workspace.activeLeaf.view.toggleInlineTitle?.(),
	],
	["properties", () => app.workspace.activeLeaf.view.toggleProperties?.()],
	[
		"properties again",
		() => app.workspace.activeLeaf.view.toggleProperties?.(),
	],
	["backlinks", () => app.workspace.activeLeaf.view.toggleBacklinks()],
];

await runScenario("locked notes e2e", async () => {
	const s3 = await startS3(S3_PORT);
	const devices: Obsidian[] = [];
	const launch = async (port: number, files: Record<string, string>) => {
		const device = await launchObsidian({
			port,
			settings: { ...s3Vault(s3, "locked"), fileHistoryEnabled: true },
			files,
		});
		devices.push(device);
		await unlock(device, PASSPHRASE);
		return device;
	};
	try {
		const [one, two] = await Promise.all([
			launch(CDP_PORT, {
				[NOTE]: "Top\nMiddle\nEnd",
				"Home.md": "See [[Diary]]",
			}),
			launch(CDP_PORT + 1, {}),
		]);
		await protect(one);
		await edit(one);
		await share(one, two);
		await closeAndReopen(one);
		await changeElsewhere(one, two);
		await badMoments(one);
		await removePassword(one);
	} catch (error) {
		// Stopping may fail too, and would hide this one.
		console.error(error);
		for (const [i, { page }] of devices.entries()) {
			const path = `artifacts/e2e-shots/locked-failed-${i + 1}.png`;
			await page.screenshot({ path }).catch(() => undefined);
		}
		throw error;
	} finally {
		s3.stop();
		// One that fails to clean up must not leave the other running.
		await Promise.allSettled(devices.map((device) => device.stop()));
	}
});

async function protect(device: Obsidian): Promise<void> {
	await device.evaluate(() => app.vault.setConfig("alwaysUpdateLinks", true));
	await open(device, NOTE);
	await clickMenuItem(device, NOTE, "MDSync: Protect with password");
	await fill(device, "Password", PASSWORD);
	await fill(device, "Confirm password", PASSWORD);
	await press(device, "Protect");
	await until("its tab asks for the password", async () => {
		const { type, locked } = await state(device);
		return type === VIEW && locked;
	});
	check("the readable note is gone", files(device).includes(NOTE), false);
	check(
		"the sealed one holds no text",
		bytes(device).includes("Middle"),
		false,
	);
	await until("links follow", async () =>
		home(device).includes("[[Diary.mdlock]]"),
	);
	check("the file tree shows it", await inTree(device), true);
	await device.shot("locked-screen");
	check("a wrong password", await enter(device, "nope"), "Wrong password.");
	check("the right one", await enter(device, PASSWORD), "");
	check("the text is back", await text(device), "Top\nMiddle\nEnd");
}

async function edit(device: Obsidian): Promise<void> {
	await type(device, ` ${SECRET}`);
	const typed = `Top\nMiddle\nEnd ${SECRET}`;
	check("typing shows", await text(device), typed);
	await device.shot("locked-open");
	await sleep(SAVE_MS);
	check("a save leaves no readable text", leaks(device), []);
	for (const [name, act] of MODES) {
		await device.evaluate(act);
		await sleep(300);
		const now = [(await state(device)).type, await text(device)];
		check(`${name}: same view, same text`, now, [VIEW, typed]);
	}
	await device.evaluate(() =>
		app.workspace.activeLeaf.view.saveFrontmatter({ mood: "calm" }),
	);
	check("a property is added", await text(device), withMood(typed));
	await sleep(SAVE_MS);
	check("neither leaves readable text", leaks(device), []);
	const taken = await pictures(device);
	if (taken === null)
		console.log("skip phone tab pictures: none in this Obsidian");
	else check("phone tab pictures leave it out", taken, []);
}

async function share(one: Obsidian, two: Obsidian): Promise<void> {
	check("it syncs", await sync(one), CLEAN);
	check("the other device takes it", await sync(two), CLEAN);
	check("as the same file", bytes(two) === bytes(one), true);
	await open(two, LOCKED);
	check("the password opens it there", await enter(two, PASSWORD), "");
	const synced = withMood(`Top\nMiddle\nEnd ${SECRET}`);
	check("with the text", await text(two), synced);

	await type(one, " typed");
	await sleep(1000);
	check("its editor has no change marks", await marks(one), 0);
	await outside(one, synced.replace("Top", "Changed top"));
	await until("an outside change joins unsaved typing", async () => {
		const now = await text(one);
		return now === `${synced.replace("Top", "Changed top")} typed`;
	});
	await sleep(SAVE_MS);
	check("the merge leaves no readable text", leaks(one), []);
}

async function closeAndReopen(device: Obsidian): Promise<void> {
	const before = await text(device);
	await type(device, " last");
	await device.evaluate(() => app.workspace.activeLeaf.detach());
	await sleep(1000);
	check("closing at once leaves no readable text", leaks(device), []);
	await open(device, LOCKED);
	check("it opens again", await enter(device, PASSWORD), "");
	check("with the last words", await text(device), `${before} last`);
	await device.evaluate(() => app.workspace.activeLeaf.view.editor.undo());
	check("and no undo from before", await text(device), `${before} last`);

	await type(device, " idle");
	await device.evaluate(() => {
		const { view } = app.workspace.activeLeaf;
		view.touchedAt = 0;
		view.lockIdle();
	});
	await until("idle, it locks", async () => (await state(device)).locked);
	check("and keeps no text", await kept(device), false);
	check("nor on the disk", leaks(device), []);
}

async function changeElsewhere(one: Obsidian, two: Obsidian): Promise<void> {
	const sealed = bytes(one);
	await clickMenuItem(one, LOCKED, "MDSync: Change password");
	await fill(one, "Password", PASSWORD);
	await press(one, "Continue");
	await fill(one, "Confirm password", NEW_PASSWORD);
	await fill(one, "Password", NEW_PASSWORD);
	await press(one, "Change");
	await until(
		"the password changes",
		async () => bytes(one) !== sealed && (await state(one)).locked,
	);
	check(
		"the old one no longer opens",
		await enter(one, PASSWORD),
		"Wrong password.",
	);
	check("the new one does", await enter(one, NEW_PASSWORD), "");
	const stays = await text(one);

	await type(two, " unsaved");
	await two.evaluate(
		([path, content]) => app.vault.adapter.write(path, content),
		[LOCKED, bytes(one)] as const,
	);
	await until(
		"a password changed elsewhere locks it",
		async () => (await state(two)).locked,
	);
	await openCopy(two, []);
	check("the old password opens a copy", await enter(two, PASSWORD), "");
	check("with the typing", (await text(two)).endsWith(" unsaved"), true);
	check("nothing readable there", leaks(two), []);
	check("the note itself is the changed one", bytes(two) === bytes(one), true);
	check("which kept its text", stays.endsWith(" last idle"), true);
}

/** Obsidian or the disk gets in the way of unsaved typing. */
async function badMoments(device: Obsidian): Promise<void> {
	const before = await text(device);
	await device.evaluate(() => {
		const { editor } = app.workspace.activeLeaf.view;
		editor.replaceRange(" fast", editor.offsetToPos(editor.getValue().length));
		app.commands.executeCommandById("markdown:toggle-preview");
	});
	await sleep(1000);
	check(
		"a mode switch right after typing",
		await text(device),
		`${before} fast`,
	);
	await device.evaluate(() =>
		app.commands.executeCommandById("markdown:toggle-preview"),
	);
	await sleep(300);

	await type(device, " renamed");
	await rename(device, LOCKED, "Renamed.md");
	await until(
		"another extension locks it",
		async () => (await state(device)).locked,
	);
	check(
		"and it does not open under it",
		(await enter(device, NEW_PASSWORD)).startsWith("Rename the file back"),
		true,
	);
	await rename(device, "Renamed.md", LOCKED);
	check("renamed back, it opens", await enter(device, NEW_PASSWORD), "");
	check("with the typing", await text(device), `${before} fast renamed`);

	const known = await copies(device);
	await type(device, " stuck");
	await device.evaluate(async () => {
		const { vault, workspace } = app;
		vault.process = () => Promise.reject(new Error("The disk is busy"));
		workspace.activeLeaf.detach();
		await new Promise((done) => setTimeout(done, 1000));
		delete vault.process;
	});
	await openCopy(device, known);
	check(
		"a failed last save leaves a copy",
		await enter(device, NEW_PASSWORD),
		"",
	);
	check("with every word", await text(device), `${before} fast renamed stuck`);
	check("and nothing readable", leaks(device), []);
	await open(device, LOCKED);
	check("beside the note", await enter(device, NEW_PASSWORD), "");
}

/** Opens the conflict copy that is not among `known`. */
async function openCopy(device: Obsidian, known: string[]): Promise<void> {
	const copy = await poll("the typing is in a copy", async () =>
		(await copies(device)).find((path) => !known.includes(path)),
	);
	await open(device, copy);
}

function copies(device: Obsidian): Promise<string[]> {
	return device.evaluate(() =>
		app.vault
			.getFiles()
			.map((file: { path: string }) => file.path)
			.filter((path: string) => path.includes("conflict")),
	);
}

function rename(device: Obsidian, from: string, to: string): Promise<void> {
	return device.evaluate(
		([path, target]) => app.vault.rename(app.vault.getFileByPath(path), target),
		[from, to] as const,
	);
}

async function removePassword(device: Obsidian): Promise<void> {
	const before = await text(device);
	await clickMenuItem(device, LOCKED, "MDSync: Remove password");
	await fill(device, "Password", NEW_PASSWORD);
	await press(device, "Remove");
	await until(
		"the note is readable again",
		async () => readFileSync(join(device.vault, NOTE), "utf8") === before,
	);
	await until("links follow back", async () =>
		home(device).includes("[[Diary]]"),
	);
	await until("its tab shows it", async () => {
		const now = await state(device);
		return now.type === "markdown" && (await text(device)) === before;
	});
}

function withMood(body: string): string {
	return `---\nmood: calm\n---\n${body}`;
}

async function until(name: string, met: () => Promise<boolean>): Promise<void> {
	await poll(name, async () => (await met()) || undefined);
	console.log(`ok   ${name}`);
}

async function open(device: Obsidian, path: string): Promise<void> {
	await device.evaluate(async (target) => {
		const leaf = app.workspace.getLeaf(false);
		await leaf.openFile(app.vault.getFileByPath(target), { active: true });
	}, path);
}

function state(device: Obsidian): Promise<{ type: string; locked: boolean }> {
	return device.evaluate(() => {
		const { view } = app.workspace.activeLeaf;
		const screen = view.contentEl.querySelector(".mdsync-lock-screen");
		return { type: view.getViewType(), locked: Boolean(screen?.offsetParent) };
	});
}

function text(device: Obsidian): Promise<string> {
	return device.evaluate(() => app.workspace.activeLeaf.view.getViewData());
}

/** Fills the lock screen as a person does; resolves to the error it shows. */
async function enter(device: Obsidian, password: string): Promise<string> {
	const { page } = device;
	const active = ".workspace-leaf.mod-active .mdsync-lock-screen";
	await page.locator(`${active} input`).fill(password);
	await page.locator(`${active} input`).press("Enter");
	return poll("the password is checked", async () => {
		if (!(await state(device)).locked) return "";
		const error = await page.locator(`${active} [role="alert"]`).textContent();
		return error || undefined;
	});
}

/** Real key presses at the end of the note. */
async function type(device: Obsidian, words: string): Promise<void> {
	await device.evaluate(() => {
		const { editor } = app.workspace.activeLeaf.view;
		editor.focus();
		editor.setCursor(editor.offsetToPos(editor.getValue().length));
	});
	await device.page.keyboard.type(words);
}

/** Another program writes the note, sealed under the same password. */
async function outside(device: Obsidian, content: string): Promise<void> {
	await device.evaluate(
		async ([path, words]) => {
			const sealed = await app.workspace.activeLeaf.view.note.seal(words);
			await app.vault.adapter.write(path, sealed);
		},
		[LOCKED, content] as const,
	);
}

/** What the phone's tab switcher and swipe back would keep of the open note. */
function pictures(device: Obsidian): Promise<string[] | null> {
	return device.evaluate(() => {
		const { workspace } = app;
		const leaf = workspace.activeLeaf;
		const { pageSnapshots } = workspace;
		if (!pageSnapshots) return null;
		pageSnapshots.snapshotTab(leaf, true);
		const taken = [
			pageSnapshots.getTabSnapshot(leaf),
			pageSnapshots.take(leaf),
		];
		return taken.filter(Boolean).map(() => "picture");
	});
}

/** Marks compare the editor with the synced file: here a readable text with a sealed one. */
function marks(device: Obsidian): Promise<number> {
	return device.evaluate(
		() =>
			app.workspace.activeLeaf.view.contentEl.querySelectorAll(".mdsync-sign")
				.length,
	);
}

/** Whether the locked view still holds the text, on the page or in its editors. */
function kept(device: Obsidian): Promise<boolean> {
	return device.evaluate((secret) => {
		const { view } = app.workspace.activeLeaf;
		const held = [
			view.containerEl.textContent,
			view.data,
			...Object.values(view.modes).map((mode) =>
				(mode as { get(): string }).get(),
			),
		];
		return held.some((each) => String(each).includes(secret));
	}, SECRET);
}

function inTree(device: Obsidian): Promise<boolean> {
	return device.evaluate((path) => {
		const row = document.querySelector<HTMLElement>(
			`.nav-file-title[data-path="${path}"]`,
		);
		return (
			Boolean(row?.offsetParent) && !row?.classList.contains("is-unsupported")
		);
	}, LOCKED);
}

function files(device: Obsidian): string[] {
	return readdirSync(device.vault);
}

function bytes(device: Obsidian): string {
	return readFileSync(join(device.vault, LOCKED), "utf8");
}

function home(device: Obsidian): string {
	return readFileSync(join(device.vault, "Home.md"), "utf8");
}

/** Files of the vault and of Obsidian's own profile holding the secret, in either encoding it stores text in. */
function leaks(device: Obsidian): string[] {
	const needles = [Buffer.from(SECRET), Buffer.from(SECRET, "utf16le")];
	const root = dirname(device.vault);
	return (readdirSync(root, { recursive: true }) as string[]).filter((name) => {
		try {
			const path = join(root, name);
			if (!statSync(path).isFile()) return false;
			const content = readFileSync(path);
			return needles.some((needle) => content.includes(needle));
		} catch {
			// A file Chromium holds or has just removed.
			return false;
		}
	});
}
