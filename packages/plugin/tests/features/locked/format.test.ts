import { describe, expect, it } from "vitest";
import {
	newKey,
	openWithKey,
	openWithPassword,
	parseSealed,
	sealText,
	WrongPasswordError,
} from "@/features/locked/format";

const TEXT = "# Дневник\n\nsecret words 🔒\n";

const opened = async (file: string, password: string): Promise<string> =>
	(await openWithPassword(file, password)).text;

describe("a locked note's file", () => {
	it("opens with its password alone and shows nothing of the text", async () => {
		const file = await sealText(TEXT, await newKey("pässword"));

		expect(file).not.toContain("secret");
		expect(await opened(file, "pässword")).toBe(TEXT);
		await expect(opened(file, "other")).rejects.toThrow(WrongPasswordError);
	});

	it("takes the password however the system composed its letters", async () => {
		const file = await sealText(TEXT, await newKey("p\u00e4ss"));
		expect(await opened(file, "pa\u0308ss")).toBe(TEXT);
	});

	it("keeps every character of empty, large and marked notes", async () => {
		const key = await newKey("password");
		for (const text of ["", "line\n".repeat(20_000), "\ufeffmarked"]) {
			expect(await openWithKey(await sealText(text, key), key)).toBe(text);
		}
	});

	it("never seals the same text into the same file", async () => {
		const key = await newKey("password");
		expect(await sealText(TEXT, key)).not.toBe(await sealText(TEXT, key));
	});

	it("tells anything else from a locked note", async () => {
		const file = await sealText(TEXT, await newKey("password"));
		const sealed = JSON.parse(file);
		const slow = { ...sealed.kdf, iterations: 1e12 };
		for (const text of [
			"",
			TEXT,
			"null",
			"[]",
			file.slice(0, -10),
			JSON.stringify({ ...sealed, v: 2 }),
			JSON.stringify({ ...sealed, kdf: slow }),
			JSON.stringify({ ...sealed, kdf: null }),
		]) {
			expect(parseSealed(text)).toBeNull();
			await expect(opened(text, "password")).rejects.toThrow("damaged");
		}
	});
});
