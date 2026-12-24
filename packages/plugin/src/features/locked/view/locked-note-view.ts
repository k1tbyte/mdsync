import {
	MarkdownView,
	Platform,
	type TFile,
	type WorkspaceLeaf,
} from "obsidian";
import { LOCKED_NOTE_EXTENSION, LOCKED_NOTE_VIEW_TYPE } from "@/core/constants";
import { notifyError, notifyInfo } from "@/core/ui";
import { freeConflictCopyPath } from "@/features/sync";
import { parseSealed } from "../format";
import { type NoteEditor, OpenNote, StrandedError } from "../open-note";
import { isLockedPath, lockedPathOf } from "../path";
import { LockScreen } from "./lock-screen";
import { forgetSnapshot, keepOutOfStartupPicture } from "./obsidian-guards";

const IDLE_MS = 5 * 60_000;
const IDLE_CHECK_MS = 15_000;
const ACTIVITY = [
	"input",
	"keydown",
	"pointerdown",
	"wheel",
	"touchmove",
] as const;
/** Undocumented methods the overrides below replace: without them Obsidian would load the file itself. */
const REPLACED = ["loadFileInternal", "onExternalDataChange"];

/**
 * Obsidian's own editor over a sealed file. `file` holds ciphertext only and the text lives here in memory,
 * so nothing of the base class may read or write the file.
 */
export class LockedNoteView extends MarkdownView {
	private note: OpenNote | null = null;
	/** Loads and saves, one after another. */
	private queue: Promise<unknown> = Promise.resolve();
	private touchedAt = 0;
	private saveFailed = false;
	/** Cursor and scroll, kept over a lock. */
	private place: Record<string, unknown> = {};
	private readonly screen: LockScreen;
	private readonly lockButton: HTMLElement;
	private readonly typing: NoteEditor = {
		text: () => this.getViewData(),
		show: (text) => this.showText(text, false),
	};

	constructor(leaf: WorkspaceLeaf) {
		super(leaf);
		this.icon = "lock";
		keepOutOfStartupPicture(this.contentEl);
		this.screen = new LockScreen(this.contentEl, (password) =>
			this.unlock(password),
		);
		this.lockButton = this.addAction("lock", "Lock note", () => {
			this.lock().catch((err) => notifyError("Could not lock the note", err));
		});
		this.showLocked(true);
	}

	override getViewType(): string {
		return LOCKED_NOTE_VIEW_TYPE;
	}

	override canAcceptExtension(extension: string): boolean {
		return extension === LOCKED_NOTE_EXTENSION;
	}

	override onload(): void {
		super.onload();
		const touch = (): void => {
			this.touchedAt = Date.now();
		};
		for (const type of ACTIVITY) {
			this.registerDomEvent(this.containerEl, type, touch, {
				capture: true,
				passive: true,
			});
		}
		// A phone stops timers in the background: the way back checks too.
		this.registerInterval(
			window.setInterval(() => this.lockIdle(), IDLE_CHECK_MS),
		);
		this.registerDomEvent(window.document, "visibilitychange", () =>
			this.lockIdle(),
		);
	}

	protected override async onOpen(): Promise<void> {
		await super.onOpen();
		forgetSnapshot(this.leaf);
	}

	override async onUnloadFile(file: TFile): Promise<void> {
		// Obsidian closes the view whatever happens here.
		await this.lockOrCopy(file);
		this.drop();
		this.place = {};
		await super.onUnloadFile(file);
	}

	override async onRename(file: TFile): Promise<void> {
		await super.onRename(file);
		// Under an ordinary name another tab may show it as a plain note, and would take this one's text.
		if (file === this.file && !isLockedPath(file.path)) {
			await this.lockOrCopy(file);
		}
	}

	/** Replaces the base's load, which would put the file's text into the editor. */
	loadFileInternal(file: TFile): Promise<void> {
		return this.enqueue(async () => {
			const disk = await this.app.vault.read(file);
			if (file !== this.file) return;
			if (this.note) {
				await this.note
					.take(disk, this.typing)
					.catch((err) => this.dropStranded(file, err));
				return;
			}
			const sealed = parseSealed(disk) !== null;
			this.screen.show(
				sealed ? "" : "This file is not a locked note, or it is damaged.",
				sealed,
			);
		}).catch((err) => notifyError(`Could not read "${file.path}"`, err));
	}

	/** Another tab's text of the same note; this one follows the file. */
	onExternalDataChange(): void {}

	override setViewData(data: string, clear: boolean): void {
		if (this.note) super.setViewData(data, clear);
	}

	/** Never the base's save: it writes the editor's text as it is. */
	override async save(): Promise<void> {
		try {
			await this.enqueue(() => this.persist());
			this.saveFailed = false;
		} catch (err) {
			// Every later edit tries again: one notice is enough.
			if (!this.saveFailed) notifyError("Could not save the locked note", err);
			this.saveFailed = true;
		}
		// A mode switch saves, then copies `data`, which Obsidian updates only a moment after the typing.
		this.data = this.getViewData();
	}

	override getEphemeralState(): Record<string, unknown> {
		return this.note ? super.getEphemeralState() : this.place;
	}

	override setEphemeralState(state: Record<string, unknown>): void {
		if (this.note) {
			super.setEphemeralState(state);
			return;
		}
		this.place = { ...this.place, ...state };
		if (state.focus && !Platform.isMobile) this.screen.focus();
	}

	unlock(password: string): Promise<void> {
		return this.enqueue(async () => {
			const { file } = this;
			if (!file || this.note) return;
			if (!isLockedPath(file.path)) {
				throw new Error(
					`Rename the file back to ".${LOCKED_NOTE_EXTENSION}" to open it.`,
				);
			}
			if (!password) throw new Error("Enter the password.");
			if (REPLACED.some((name) => !(name in MarkdownView.prototype))) {
				throw new Error(
					"MDSync cannot open locked notes in this version of Obsidian yet.",
				);
			}
			const note = await OpenNote.open(
				await this.app.vault.read(file),
				password,
			);
			if (file !== this.file) return;
			this.note = note;
			this.touchedAt = Date.now();
			this.showText(note.text, true);
			this.showLocked(false);
			super.setEphemeralState({ ...this.place, focus: true });
		});
	}

	lock(): Promise<void> {
		return this.enqueue(async () => {
			await this.persist();
			this.drop();
		});
	}

	private lockOrCopy(file: TFile): Promise<void> {
		return this.lock()
			.catch(() => this.enqueue(() => this.setTypingAside(file)))
			.catch((err) => notifyError(`Could not save "${file.path}"`, err));
	}

	private lockIdle(): void {
		if (!this.note || Date.now() - this.touchedAt < IDLE_MS) return;
		this.touchedAt = Date.now();
		this.lock().catch((err) => notifyError("Could not lock the note", err));
	}

	private async persist(): Promise<void> {
		const { file, note } = this;
		const { vault } = this.app;
		// A deleted file is not written back.
		if (!file || !note || vault.getFileByPath(file.path) !== file) return;
		try {
			while (this.typing.text() !== note.text) {
				await note.save((change) => vault.process(file, change), this.typing);
			}
		} catch (err) {
			await this.dropStranded(file, err);
		}
	}

	private async dropStranded(file: TFile, err: unknown): Promise<void> {
		if (!(err instanceof StrandedError)) throw err;
		await this.setTypingAside(file);
		this.screen.show(err.message);
	}

	/** Locks the note; typing its file did not take goes to a copy under the password it was opened with. */
	private async setTypingAside(file: TFile): Promise<void> {
		const { note } = this;
		if (!note) return;
		// Nothing more is typed while the copy is written.
		this.showLocked(true);
		const typed = this.typing.text();
		try {
			if (typed !== note.text) await this.writeCopy(file, note, typed);
		} catch (err) {
			this.showLocked(false);
			throw err;
		}
		this.drop();
	}

	private async writeCopy(
		file: TFile,
		note: OpenNote,
		text: string,
	): Promise<void> {
		const { vault } = this.app;
		const path = await freeConflictCopyPath(
			vault.adapter,
			lockedPathOf(file.path),
			"this device",
		);
		await vault.create(path, await note.seal(text));
		notifyInfo(
			`Your unsaved edits are in "${path}", under the password you opened the note with.`,
		);
	}

	private drop(): void {
		if (!this.note) return;
		this.place = this.getEphemeralState();
		// Also drops the undo history Obsidian keeps for closed notes.
		this.showText("", true);
		this.data = "";
		this.note = null;
		this.showLocked(true);
	}

	private showText(text: string, clear: boolean): void {
		// Switching modes copies `data` into the other editor.
		this.data = text;
		super.setViewData(text, clear);
	}

	private showLocked(locked: boolean): void {
		this.contentEl.toggleClass("mdsync-locked", locked);
		this.lockButton.toggle(!locked);
		if (locked) this.screen.show();
	}

	private enqueue<T>(job: () => Promise<T>): Promise<T> {
		const run = this.queue.then(job);
		this.queue = run.catch(() => undefined);
		return run;
	}
}
