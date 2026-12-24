/**
 * Phone layouts under Obsidian 1.16's native interface: the app draws the header buttons, the navigation bar and
 * the sidebar's view switcher over the page, so nothing of ours to tap may sit under them. A desktop app only
 * emulates the page: stand-ins are drawn where Android puts the real ones.
 */

import { mkdirSync } from "node:fs";
import { basename } from "node:path";

import type { Page } from "playwright-core";

import { CLEAN, sync, unlock } from "./device";
import { check, runScenario, sleep } from "./harness";
import { launchObsidian, type Obsidian } from "./obsidian";
import { startS3 } from "./s3";
import { s3Vault } from "./sharing";

// biome-ignore lint/suspicious/noExplicitAny: the renderer's app is untyped here.
declare const app: any;

const CDP_PORT = 9260;
const S3_PORT = 8860;
const SHOTS_DIR = "artifacts/e2e-shots";
const PASSPHRASE = "phone-passphrase";
const NOTE = "Development/AI/Claude setup.md";
const LINES = Array.from({ length: 80 }, (_, i) => `Line ${i + 1} of the note`);
const BAR = ".mdsync-sync-summary-buttons.is-docked button";
const SELECTION = ".mdsync-selection-bar button";
const CLEAR = `${SELECTION}[data-mdsync-focus="clear"]`;
const HEAD = ".mdsync-diff-header button, .mdsync-diff-title";
const ACTIONS = ".mdsync-diff-action-bar button";
const FILES = Array.from({ length: 40 }, (_, i) => `Notes/Note ${i + 1}.md`);

await runScenario("phone e2e", async () => {
	const s3 = await startS3(S3_PORT);
	let device: Obsidian | undefined;
	try {
		device = await launchObsidian({
			port: CDP_PORT,
			settings: {
				...s3Vault(s3, "phone"),
				fileHistoryEnabled: true,
				uiLayout: "flat",
			},
			files: { [NOTE]: LINES.join("\n") },
		});
		await unlock(device, PASSPHRASE);
		check("the vault syncs", await sync(device), CLEAN);
		const { page } = device;
		await page.setViewportSize({ width: 390, height: 844 });
		await device.evaluate(() => app.emulateMobile(true));
		await sleep(3000);
		await unlock(device, PASSPHRASE);
		await change(device);
		for (const width of [390, 320]) {
			await page.setViewportSize({ width, height: 844 });
			for (const native of [true, false]) {
				const mode = `${native ? "native" : "web"}-${width}`;
				await setNative(device, native);
				await openChanges(device);
				await standIns(device, native ? "drawer" : null);
				await shot(page, `${mode}-changes`);
				check(
					`${mode}: Push and Pull are in reach`,
					await covered(device, BAR),
					[],
				);
				check(
					`${mode}: they leave on the way down only`,
					await scrolled(device),
					{
						down: true,
						up: false,
						end: false,
					},
				);
				await selectBelow(device);
				check(
					`${mode}: a box ticked below brings its bar`,
					await covered(device, SELECTION),
					[],
				);
				await device.evaluate((selector) => {
					document.querySelector<HTMLElement>(selector)?.click();
				}, CLEAR);
				await openDiff(device);
				await standIns(device, native ? "tab" : null);
				await shot(page, `${mode}-diff`);
				check(
					`${mode}: the diff's header is in reach`,
					await covered(device, HEAD),
					[],
				);
				check(`${mode}: the changes fit the screen`, await overflow(device), 0);
				await pickChange(device);
				await shot(page, `${mode}-actions`);
				check(`${mode}: Apply is in reach`, await covered(device, ACTIONS), []);
				await discard(device);
			}
		}
	} catch (error) {
		if (device) await shot(device.page, "failed").catch(() => undefined);
		throw error;
	} finally {
		s3.stop();
		await device?.stop();
	}
});

async function change(device: Obsidian): Promise<void> {
	await device.evaluate(
		async ({ note, files }) => {
			const file = app.vault.getFileByPath(note);
			const text: string = await app.vault.read(file);
			await app.vault.modify(
				file,
				text
					.replace("Line 3 ", "Changed 3 ")
					.replace("Line 60 ", "Changed 60 "),
			);
			await app.vault.createFolder("Notes");
			for (const path of files) await app.vault.create(path, path);
			await app.plugins.plugins.mdsync.controller.refresh();
		},
		{ note: NOTE, files: FILES },
	);
}

/** What the apps set on the page; `standIns` draws what they put over it. */
async function setNative(device: Obsidian, native: boolean): Promise<void> {
	await device.evaluate((on) => {
		const { body } = document;
		// The sidebar's own window, here one with the note's.
		for (const name of [
			"has-native-chrome",
			"is-android",
			"is-sidebar-web-view",
		])
			body.classList.toggle(name, on);
		body.classList.add("is-floating-nav");
		body.style.setProperty("--native-header-actions-width", "96px");
		app.workspace.rightSplit.containerEl.classList.toggle(
			"has-native-bottom-bar",
			on,
		);
	}, native);
}

/** Boxes where Android draws its own controls: over the open sidebar, over a tab, or none. */
async function standIns(
	device: Obsidian,
	over: "drawer" | "tab" | null,
): Promise<void> {
	await device.evaluate((where) => {
		for (const el of document.querySelectorAll(".e2e-native")) el.remove();
		if (!where) return;
		const { innerWidth: width, innerHeight: height } = window;
		const safe = { top: 59, bottom: 34 };
		const header = safe.top + 8;
		const bottom = (size: number) => height - safe.bottom - 16 - size;
		const drawer = app.workspace.rightSplit.containerEl.getBoundingClientRect();
		const boxes =
			where === "drawer"
				? [
						[drawer.left + 16, bottom(56), drawer.width - 96, 56],
						[width - 72, bottom(56), 56, 56],
					]
				: [
						[4, header, 48, 48],
						[width - 100, header, 48, 48],
						[width - 52, header, 48, 48],
						[16, bottom(64), width - 112, 64],
						[width - 80, bottom(64), 64, 64],
					];
		for (const [left, top, w, h] of boxes) {
			const box = document.createElement("div");
			box.className = "e2e-native";
			box.style.cssText = `position: fixed; left: ${left}px; top: ${top}px; width: ${w}px; height: ${h}px;
				z-index: 999; border-radius: 28px; background: rgb(220 60 60 / 0.35); pointer-events: none`;
			document.body.append(box);
		}
	}, over);
}

/** Labels of the controls matching `selector` that stand under Obsidian's own, real or stand-ins, or off the screen. */
function covered(device: Obsidian, selector: string): Promise<string[]> {
	return device.evaluate((wanted) => {
		const natives = [...document.querySelectorAll(".e2e-native")].map((el) =>
			el.getBoundingClientRect(),
		);
		const shown = [...document.querySelectorAll<HTMLElement>(wanted)].filter(
			(el) => el.checkVisibility(),
		);
		if (shown.length === 0) return ["nothing shown"];
		return shown
			.filter((el) => {
				const a = el.getBoundingClientRect();
				const x = (a.left + a.right) / 2;
				return (
					a.left < 0 ||
					a.right > window.innerWidth ||
					natives.some(
						(b) =>
							a.left < b.right &&
							a.right > b.left &&
							a.top < b.bottom &&
							a.bottom > b.top,
					) ||
					[a.top + 4, a.bottom - 4].some(
						(y) => !el.contains(document.elementFromPoint(x, y)),
					)
				);
			})
			.map((el) => el.ariaLabel ?? el.textContent ?? "");
	}, selector);
}

/** Whether Push and Pull are past the view's edge after each scroll. */
function scrolled(
	device: Obsidian,
): Promise<{ down: boolean; up: boolean; end: boolean }> {
	return device.evaluate(async (selector) => {
		const panel = document.querySelector(".mdsync-source-tab-panel");
		const button = document.querySelector(selector);
		const view = panel?.parentElement;
		if (!view || !button) throw new Error("no list or no bar");
		const after = async (top: number) => {
			panel.scrollTop = top;
			await new Promise((resolve) => setTimeout(resolve, 400));
			return (
				button.getBoundingClientRect().top >=
				view.getBoundingClientRect().bottom
			);
		};
		await after(40);
		const states = {
			down: await after(400),
			up: await after(300),
			end: await after(panel.scrollHeight),
		};
		await after(0);
		return states;
	}, BAR);
}

/** Ticks a file's box after scrolling down to it. */
async function selectBelow(device: Obsidian): Promise<void> {
	await device.evaluate(async () => {
		const panel = document.querySelector(".mdsync-source-tab-panel");
		if (!panel) throw new Error("no list");
		for (const top of [40, 400]) {
			panel.scrollTop = top;
			await new Promise((resolve) => setTimeout(resolve, 400));
		}
		[...panel.querySelectorAll<HTMLElement>(".mdsync-file-checkbox")]
			.at(-1)
			?.click();
	});
	await sleep(400);
}

/** How far the diff's rows reach past the screen, px. */
function overflow(device: Obsidian): Promise<number> {
	return device.evaluate(() => {
		const rows = [
			...document.querySelectorAll(".mdsync-diff-view .cm-content > *"),
		].map((el) => el.getBoundingClientRect().right);
		return Math.max(0, Math.ceil(Math.max(...rows) - window.innerWidth));
	});
}

async function pickChange(device: Obsidian): Promise<void> {
	await device.evaluate(() => {
		const push = [
			...document.querySelectorAll<HTMLElement>(".mdsync-rail-btn"),
		].find((el) => el.textContent === "Push" && el.checkVisibility());
		if (!push) throw new Error("no change to push");
		push.click();
	});
	await sleep(400);
}

/** A choice left behind asks before the next file opens. */
async function discard(device: Obsidian): Promise<void> {
	await device.evaluate((selector) => {
		for (const button of document.querySelectorAll<HTMLElement>(selector))
			if (button.textContent === "Discard choices") button.click();
	}, ACTIONS);
	await sleep(300);
}

async function openChanges(device: Obsidian): Promise<void> {
	await device.evaluate(() =>
		app.commands.executeCommandById("mdsync:open-source-control"),
	);
	await device.waitFor(
		"changed files",
		() => document.querySelectorAll(".mdsync-file-row").length,
		(count) => count > 5,
	);
	await sleep(600);
}

async function openDiff(device: Obsidian): Promise<void> {
	await device.evaluate((path) => {
		for (const row of document.querySelectorAll<HTMLElement>(
			".mdsync-file-row",
		))
			if (row.dataset.mdsyncPath === path) row.click();
	}, NOTE);
	await sleep(2500);
}

async function shot(page: Page, name: string): Promise<void> {
	mkdirSync(SHOTS_DIR, { recursive: true });
	await page.screenshot({ path: `${SHOTS_DIR}/phone-${basename(name)}.png` });
}
