import { errorMessage } from "@/core/shared";
import { mergeThreeWay } from "@/features/live";
import {
	type NoteKey,
	openWithKey,
	openWithPassword,
	sealText,
	WrongPasswordError,
} from "./format";

/** The file's text swapped by `change`; resolves to what the file holds after. */
export type SwapFile = (change: (disk: string) => string) => Promise<string>;

export interface NoteEditor {
	text(): string;
	show(text: string): void;
}

/** The file no longer opens with the note's key, so nothing can be merged or written over it. */
export class StrandedError extends Error {}

/** An unlocked note: its key, the file as last seen, and the text that file stands for. */
export class OpenNote {
	private constructor(
		private readonly key: NoteKey,
		private disk: string,
		private saved: string,
	) {}

	static async open(disk: string, password: string): Promise<OpenNote> {
		const { key, text } = await openWithPassword(disk, password);
		return new OpenNote(key, disk, text);
	}

	get text(): string {
		return this.saved;
	}

	/** The file changed elsewhere: the editor shows it with its own unsaved typing merged in. */
	async take(disk: string, editor: NoteEditor): Promise<void> {
		if (disk === this.disk) return;
		const theirs = await this.read(disk);
		const typed = editor.text();
		const merged = mergeThreeWay(this.saved, typed, theirs);
		this.disk = disk;
		this.saved = theirs;
		if (merged !== typed) editor.show(merged);
	}

	/**
	 * Never overwrites what it has not seen: a file changed in between is taken first. One write a call, or
	 * steady typing would keep it writing.
	 */
	async save(swap: SwapFile, editor: NoteEditor): Promise<void> {
		for (;;) {
			const typed = editor.text();
			if (typed === this.saved) return;
			const next = await sealText(typed, this.key);
			const disk = await swap((now) => (now === this.disk ? next : now));
			if (disk === next) {
				this.disk = next;
				this.saved = typed;
				return;
			}
			await this.take(disk, editor);
		}
	}

	private async read(disk: string): Promise<string> {
		try {
			return await openWithKey(disk, this.key);
		} catch (err) {
			throw new StrandedError(
				err instanceof WrongPasswordError
					? "The password of this note was changed elsewhere."
					: errorMessage(err),
			);
		}
	}

	/** `text` as a file of its own under this note's password. */
	seal(text: string): Promise<string> {
		return sealText(text, this.key);
	}
}
