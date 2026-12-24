import {
	type App,
	TextFileView,
	type TFile,
	type WorkspaceLeaf,
} from "obsidian";
import {
	type NoteKey,
	newKey,
	openWithKey,
	openWithPassword,
	parseSealed,
	sealText,
} from "./format";
import { lockedPathOf, notePathOf } from "./path";
import { askNewPassword, askPassword } from "./ui/password-modals";
import { LockedNoteView } from "./view/locked-note-view";

/** The text is sealed before the rename, so no `.mdlock` ever holds a readable one. */
export async function protectNote(app: App, file: TFile): Promise<void> {
	const original = file.path;
	const path = lockedPathOf(original);
	mustBeFree(app, path);
	// Cut short last time: only the rename is left.
	if (parseSealed(await app.vault.read(file))) {
		await closedMeanwhile(app, file, () =>
			app.fileManager.renameFile(file, path),
		);
		return;
	}
	const password = await askNewPassword(app, {
		title: "Protect with password",
		confirm: "Protect",
		past: "Versions saved before stay readable in the history, and so do links you shared.",
	});
	if (password === null) return;
	const key = await newKey(password);
	await closedMeanwhile(app, file, async () => {
		await rewrite(app, file, async (text) => {
			if (parseSealed(text)) throw new Error("The note is already protected.");
			return sealText(text, key);
		});
		try {
			await app.fileManager.renameFile(file, path);
		} catch (err) {
			// Links are updated after the move: failing there, the note is already protected.
			if (file.path === original) await unsealAt(app, file, original, key);
			throw err;
		}
	});
}

export async function removePassword(app: App, file: TFile): Promise<void> {
	const path = notePathOf(file.path);
	mustBeFree(app, path);
	const key = await askPassword(app, {
		title: "Remove password",
		text: `"${file.basename}" becomes an ordinary note again, readable on every device.`,
		confirm: "Remove",
		verify: (password) => unlockKey(app, file, password),
	});
	if (!key) return;
	await closedMeanwhile(app, file, async () => {
		const locked = file.path;
		try {
			await app.fileManager.renameFile(file, path);
			await unsealAt(app, file, path, key);
		} catch (err) {
			// A sealed `.md` would have no way to open; one cut short by a failed write is readable.
			if (file.path === path && parseSealed(await app.vault.read(file))) {
				await app.fileManager.renameFile(file, locked);
			}
			throw err;
		}
	});
}

export async function changePassword(app: App, file: TFile): Promise<void> {
	const old = await askPassword(app, {
		title: "Change password",
		text: "Enter the current password first.",
		confirm: "Continue",
		verify: (password) => unlockKey(app, file, password),
	});
	if (!old) return;
	const password = await askNewPassword(app, {
		title: "Change password",
		confirm: "Change",
		past: "Earlier versions in the history keep the password they had.",
	});
	if (password === null) return;
	const key = await newKey(password);
	await closedMeanwhile(app, file, () =>
		rewrite(app, file, async (disk) =>
			sealText(await openWithKey(disk, old), key),
		),
	);
}

/** Sealed from its first byte, so no readable version of it ever syncs. */
export async function newLockedNote(app: App, folder: string): Promise<void> {
	const password = await askNewPassword(app, {
		title: "New locked note",
		confirm: "Create",
	});
	if (password === null) return;
	const file = await app.vault.create(
		freePath(app, folder),
		await sealText("", await newKey(password)),
	);
	const leaf = app.workspace.getLeaf(false);
	await leaf.openFile(file, { active: true });
	if (leaf.view instanceof LockedNoteView) await leaf.view.unlock(password);
}

function freePath(app: App, folder: string): string {
	const base = folder ? `${folder}/Untitled` : "Untitled";
	let path = lockedPathOf(`${base}.md`);
	for (let n = 1; app.vault.getAbstractFileByPath(path); n++) {
		path = lockedPathOf(`${base} ${n}.md`);
	}
	return path;
}

function mustBeFree(app: App, path: string): void {
	if (app.vault.getAbstractFileByPath(path)) {
		throw new Error(`"${path}" already exists. Rename one of the two first.`);
	}
}

async function unlockKey(
	app: App,
	file: TFile,
	password: string,
): Promise<NoteKey> {
	return (await openWithPassword(await app.vault.read(file), password)).key;
}

/** Closing its tabs writes what was typed; an editor left open would write its text over the change. */
async function closedMeanwhile(
	app: App,
	file: TFile,
	change: () => Promise<void>,
): Promise<void> {
	const closed = leavesOf(app, file);
	for (const leaf of closed) await leaf.setViewState({ type: "empty" });
	try {
		await change();
	} finally {
		// One opened in between still has the view of the old kind.
		for (const leaf of new Set([...closed, ...leavesOf(app, file)])) {
			await leaf.openFile(file, { active: false });
		}
	}
}

function leavesOf(app: App, file: TFile): WorkspaceLeaf[] {
	const leaves: WorkspaceLeaf[] = [];
	app.workspace.iterateAllLeaves((leaf) => {
		if (leaf.view instanceof TextFileView && leaf.view.file === file) {
			leaves.push(leaf);
		}
	});
	return leaves;
}

/** Only at `path`: Obsidian puts a rename off while it makes another, and sync may move the file. */
function unsealAt(
	app: App,
	file: TFile,
	path: string,
	key: NoteKey,
): Promise<void> {
	return rewrite(app, file, async (disk) => {
		const text = await openWithKey(disk, key);
		if (file.path !== path) {
			throw new Error("The note is being moved. Try again.");
		}
		return text;
	});
}

async function rewrite(
	app: App,
	file: TFile,
	change: (text: string) => Promise<string>,
): Promise<void> {
	for (;;) {
		const before = await app.vault.read(file);
		const after = await change(before);
		// `read` drops a byte order mark, `process` does not.
		const now = await app.vault.process(file, (text) =>
			text.replace(/^\uFEFF/, "") === before ? after : text,
		);
		if (now === after) return;
	}
}
