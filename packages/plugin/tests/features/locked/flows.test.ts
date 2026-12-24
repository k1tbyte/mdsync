import { type App, TFile } from "obsidian";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	changePassword,
	protectNote,
	removePassword,
} from "@/features/locked/flows";
import { newKey, openWithPassword, sealText } from "@/features/locked/format";
import { isLockedPath } from "@/features/locked/path";
import {
	askNewPassword,
	askPassword,
} from "@/features/locked/ui/password-modals";

vi.mock("@/features/locked/ui/password-modals", () => ({
	askNewPassword: vi.fn(),
	askPassword: vi.fn(),
}));

const TEXT = "readable text";

/** A vault in memory that remembers every text each path has held. */
function vaultWith(files: Record<string, string>) {
	const texts = new Map(Object.entries(files));
	const seen: [string, string][] = [];
	const handles = new Map<string, TFile>();
	const fileAt = (path: string): TFile | null => {
		if (!texts.has(path)) return null;
		const file = handles.get(path) ?? Object.assign(new TFile(), { path });
		handles.set(path, file);
		return file;
	};
	const rename = vi.fn(async (file: TFile, to: string) => {
		const from = file.path;
		const text = texts.get(from) ?? "";
		texts.delete(from);
		handles.delete(from);
		file.path = to;
		texts.set(to, text);
		handles.set(to, file);
		seen.push([to, text]);
	});
	const app = {
		vault: {
			getAbstractFileByPath: fileAt,
			read: async (file: TFile) =>
				(texts.get(file.path) ?? "").replace(/^\uFEFF/, ""),
			process: async (file: TFile, change: (text: string) => string) => {
				const next = change(texts.get(file.path) ?? "");
				texts.set(file.path, next);
				seen.push([file.path, next]);
				return next;
			},
		},
		fileManager: { renameFile: rename },
		workspace: { iterateAllLeaves: () => undefined },
	} as unknown as App;
	const file = (path: string): TFile => {
		const found = fileAt(path);
		if (!found) throw new Error(`no ${path}`);
		return found;
	};
	return { app, texts, seen, rename, file };
}

const opened = async (file = "", password = ""): Promise<string> =>
	(await openWithPassword(file, password)).text;

/** Obsidian moves the file first, then rewrites the notes linking to it. */
function failAfterMove(rename: ReturnType<typeof vaultWith>["rename"]): void {
	const move = rename.getMockImplementation();
	rename.mockImplementationOnce(async (file, to) => {
		await move?.(file, to);
		throw new Error("links");
	});
}

beforeEach(() => {
	vi.mocked(askNewPassword).mockResolvedValue("password");
	vi.mocked(askPassword).mockImplementation((_app, { verify }) =>
		verify("password"),
	);
});

describe("protecting a note", () => {
	it("never puts a readable text under the locked name", async () => {
		const { app, texts, seen, file } = vaultWith({ "a/N.md": TEXT });
		await protectNote(app, file("a/N.md"));

		expect([...texts.keys()]).toEqual(["a/N.mdlock"]);
		expect(await opened(texts.get("a/N.mdlock"), "password")).toBe(TEXT);
		for (const [path, text] of seen) {
			if (path.endsWith(".mdlock")) expect(text).not.toContain(TEXT);
		}
	});

	it("takes a file that starts with a byte order mark", async () => {
		const { app, texts, file } = vaultWith({ "N.md": `\uFEFF${TEXT}` });
		await protectNote(app, file("N.md"));
		expect(await opened(texts.get("N.mdlock"), "password")).toBe(TEXT);
	});

	it("gives the text back when the rename fails", async () => {
		const { app, texts, rename, file } = vaultWith({ "N.md": TEXT });
		rename.mockRejectedValueOnce(new Error("busy"));
		await expect(protectNote(app, file("N.md"))).rejects.toThrow("busy");
		expect(Object.fromEntries(texts)).toEqual({ "N.md": TEXT });
	});

	it("stays sealed when only the links of other notes fail", async () => {
		const { app, texts, rename, file } = vaultWith({ "N.md": TEXT });
		failAfterMove(rename);
		await expect(protectNote(app, file("N.md"))).rejects.toThrow("links");
		expect(await opened(texts.get("N.mdlock"), "password")).toBe(TEXT);
	});

	it("does not seal a note another window has just protected", async () => {
		const { app, texts, file } = vaultWith({ "N.md": TEXT });
		const note = file("N.md");
		vi.mocked(askNewPassword).mockImplementationOnce(async () => {
			await protectNote(app, note);
			return "second";
		});
		await expect(protectNote(app, note)).rejects.toThrow("already protected");
		expect(await opened(texts.get("N.mdlock"), "password")).toBe(TEXT);
	});

	it("finishes one cut short before the rename without a new password", async () => {
		const first = vaultWith({ "N.md": TEXT });
		await protectNote(first.app, first.file("N.md"));
		const sealed = first.texts.get("N.mdlock") ?? "";
		vi.mocked(askNewPassword).mockClear();

		const { app, texts, file } = vaultWith({ "N.md": sealed });
		await protectNote(app, file("N.md"));
		expect(Object.fromEntries(texts)).toEqual({ "N.mdlock": sealed });
		expect(askNewPassword).not.toHaveBeenCalled();
	});

	it("leaves both files alone when the locked name is taken", async () => {
		const files = { "N.md": TEXT, "N.mdlock": "other" };
		const { app, texts, file } = vaultWith(files);
		await expect(protectNote(app, file("N.md"))).rejects.toThrow("exists");
		expect(Object.fromEntries(texts)).toEqual(files);
	});
});

describe("a locked note", () => {
	it("moves to a new password and back to an ordinary note", async () => {
		const { app, texts, file } = vaultWith({ "N.md": TEXT });
		await protectNote(app, file("N.md"));

		vi.mocked(askNewPassword).mockResolvedValue("second");
		await changePassword(app, file("N.mdlock"));
		const sealed = texts.get("N.mdlock");
		await expect(opened(sealed, "password")).rejects.toThrow();
		expect(await opened(sealed, "second")).toBe(TEXT);

		await expect(removePassword(app, file("N.mdlock"))).rejects.toThrow(
			"Wrong password",
		);
		vi.mocked(askPassword).mockImplementation((_app, { verify }) =>
			verify("second"),
		);
		await removePassword(app, file("N.mdlock"));
		expect(Object.fromEntries(texts)).toEqual({ "N.md": TEXT });
	});

	it("keeps its name when the password cannot be removed", async () => {
		const { app, texts, rename, file } = vaultWith({ "N.md": TEXT });
		await protectNote(app, file("N.md"));
		const other = await sealText(TEXT, await newKey("other device"));
		vi.mocked(askPassword).mockImplementationOnce(async (_app, { verify }) => {
			const key = await verify("password");
			texts.set("N.mdlock", other);
			return key;
		});
		await expect(removePassword(app, file("N.mdlock"))).rejects.toThrow(
			"Wrong password",
		);
		expect(Object.fromEntries(texts)).toEqual({ "N.mdlock": other });

		texts.set("N.mdlock", await sealText(TEXT, await newKey("password")));
		failAfterMove(rename);
		await expect(removePassword(app, file("N.mdlock"))).rejects.toThrow(
			"links",
		);
		expect([...texts.keys()]).toEqual(["N.mdlock"]);
	});

	it("stays sealed while Obsidian puts the rename off", async () => {
		const { app, texts, rename, file } = vaultWith({ "N.md": TEXT });
		await protectNote(app, file("N.md"));
		const sealed = texts.get("N.mdlock");
		rename.mockResolvedValueOnce(undefined);
		await expect(removePassword(app, file("N.mdlock"))).rejects.toThrow(
			"being moved",
		);
		expect(Object.fromEntries(texts)).toEqual({ "N.mdlock": sealed });
	});

	it("keeps the ordinary name for a text written in part", async () => {
		const { app, texts, file } = vaultWith({ "N.md": TEXT });
		await protectNote(app, file("N.md"));
		vi.spyOn(app.vault, "process").mockImplementationOnce(async (note) => {
			texts.set(note.path, TEXT.slice(0, 4));
			throw new Error("disk full");
		});
		await expect(removePassword(app, file("N.mdlock"))).rejects.toThrow(
			"disk full",
		);
		expect([...texts.keys()]).toEqual(["N.md"]);
	});

	it("is known by its extension in any case, as Obsidian opens it", () => {
		expect(["a/N.mdlock", "N.MDLOCK", "N.md"].map(isLockedPath)).toEqual([
			true,
			true,
			false,
		]);
	});
});
