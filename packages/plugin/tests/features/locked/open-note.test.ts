import { beforeAll, describe, expect, it } from "vitest";
import { newKey, sealText } from "@/features/locked/format";
import {
	type NoteEditor,
	OpenNote,
	StrandedError,
} from "@/features/locked/open-note";

const TEXT = "top\nmiddle\nend";
let sealed: string;

beforeAll(async () => {
	sealed = await sealText(TEXT, await newKey("password"));
});

/** An open note over a file in memory; `disk.text` is the file. */
async function setup() {
	const note = await OpenNote.open(sealed, "password");
	const disk = { text: sealed };
	const shown = { text: note.text };
	const editor: NoteEditor = {
		text: () => shown.text,
		show: (text) => {
			shown.text = text;
		},
	};
	const swap = async (change: (now: string) => string) => {
		disk.text = change(disk.text);
		return disk.text;
	};
	const read = async () => (await OpenNote.open(disk.text, "password")).text;
	return { note, disk, shown, editor, swap, read };
}

describe("an unlocked note", () => {
	it("writes what was typed, and nothing when nothing was", async () => {
		const { note, disk, shown, editor, swap, read } = await setup();
		await note.save(swap, editor);
		expect(disk.text).toBe(sealed);

		shown.text = `${TEXT} typed`;
		await note.save(swap, editor);
		expect(await read()).toBe(`${TEXT} typed`);
		expect(note.text).toBe(`${TEXT} typed`);
	});

	it("leaves typing that came during a save unsaved, not lost", async () => {
		const { note, shown, editor, swap, read } = await setup();
		shown.text = `${TEXT} one`;
		await note.save(async (change) => {
			shown.text = `${TEXT} one two`;
			return swap(change);
		}, editor);
		expect(note.text).toBe(`${TEXT} one`);

		await note.save(swap, editor);
		expect(await read()).toBe(`${TEXT} one two`);
	});

	it("takes a version written in between before saving its own", async () => {
		const { note, disk, shown, editor, swap, read } = await setup();
		disk.text = await note.seal(TEXT.replace("top", "their top"));
		shown.text = `${TEXT} typed`;

		await note.save(swap, editor);

		expect(shown.text).toBe("their top\nmiddle\nend typed");
		expect(await read()).toBe(shown.text);
	});

	it("keeps both sides of the same line changed twice", async () => {
		const { note, shown, editor } = await setup();
		shown.text = TEXT.replace("middle", "mine");
		await note.take(await note.seal(TEXT.replace("middle", "theirs")), editor);
		expect(shown.text).toBe("top\ntheirs\nmine\nend");
	});

	it("neither shows nor overwrites a file it cannot open", async () => {
		const { note, disk, shown, editor, swap } = await setup();
		const foreign = await sealText("other", await newKey("changed"));
		shown.text = `${TEXT} typed`;
		for (const text of [foreign, "cut sh", ""]) {
			disk.text = text;
			await expect(note.save(swap, editor)).rejects.toThrow(StrandedError);
			await expect(note.take(text, editor)).rejects.toThrow(StrandedError);
			expect(disk.text).toBe(text);
			expect(shown.text).toBe(`${TEXT} typed`);
		}
	});
});
