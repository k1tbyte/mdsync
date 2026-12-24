import { type App, type CachedMetadata, TFile, TFolder } from "obsidian";
import { describe, expect, it } from "vitest";

import { docKindOf, isPlainNote, liveKindOf } from "@/features/live/doc-types";

function appWith(cache: CachedMetadata | null): App {
	return { metadataCache: { getFileCache: () => cache } } as unknown as App;
}

function file(path: string, size = 10): TFile {
	return Object.assign(new TFile(), {
		path,
		name: path,
		extension: path.split(".").pop(),
		stat: { size },
	});
}

describe("live document kinds", () => {
	it("reads the kind from front matter, and none before Obsidian indexed the file", () => {
		const drawing = { frontmatter: { "excalidraw-plugin": "parsed" } };

		expect(docKindOf(appWith({}), file("a.md"))).toBe("text");
		expect(docKindOf(appWith(drawing), file("a.md"))).toBe("drawing");
		expect(docKindOf(appWith(null), file("a.md"))).toBeNull();
		expect(docKindOf(appWith({}), file("a.png"))).toBeNull();
	});

	it("tells notes to read as text from drawings, by front matter or by name", () => {
		const drawing = appWith({ frontmatter: { "excalidraw-plugin": "parsed" } });

		expect(isPlainNote(appWith({}), file("trip.md"))).toBe(true);
		expect(isPlainNote(appWith(null), file("trip.md"))).toBe(true);
		expect(isPlainNote(drawing, file("sketch.md"))).toBe(false);
		expect(isPlainNote(appWith(null), file("a.excalidraw.md"))).toBe(false);
		expect(isPlainNote(appWith({}), file("photo.png"))).toBe(false);
		expect(isPlainNote(appWith({}), new TFolder())).toBe(false);
	});

	it("keeps files past their kind's size out of live editing", () => {
		expect(liveKindOf(appWith({}), file("a.md", 300 * 1024))).toBeNull();
		expect(liveKindOf(appWith({}), file("a.md", 200 * 1024))).toBe("text");
	});
});
