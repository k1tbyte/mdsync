import type { Plugin } from "obsidian";
import { LOCKED_NOTE_EXTENSION, LOCKED_NOTE_VIEW_TYPE } from "@/core/constants";
import { LockedNoteView } from "./view/locked-note-view";
import { keepLockedView, keepOutOfTabPictures } from "./view/obsidian-guards";

export function registerLockedNotes(plugin: Plugin): void {
	keepLockedView(plugin);
	keepOutOfTabPictures(plugin);
	plugin.registerView(
		LOCKED_NOTE_VIEW_TYPE,
		(leaf) => new LockedNoteView(leaf),
	);
	plugin.registerExtensions([LOCKED_NOTE_EXTENSION], LOCKED_NOTE_VIEW_TYPE);
}
