import {
	type App,
	type Menu,
	type TAbstractFile,
	TFile,
	TFolder,
} from "obsidian";
import { attempt } from "@/core/ui";
import { isPlainNote } from "@/features/live";
import {
	changePassword,
	newLockedNote,
	protectNote,
	removePassword,
} from "../flows";
import { isLockedPath } from "../path";

export function addLockedMenuItems(
	menu: Menu,
	app: App,
	file: TAbstractFile,
): void {
	const add = (
		title: string,
		icon: string,
		run: () => Promise<void>,
		failure: string,
	): void => {
		menu.addItem((item) =>
			item
				.setTitle(`MDSync: ${title}`)
				.setIcon(icon)
				.onClick(() => attempt(run(), failure)),
		);
	};
	if (file instanceof TFolder) {
		add(
			"New locked note",
			"lock",
			() => newLockedNote(app, file.isRoot() ? "" : file.path),
			"Could not create the locked note",
		);
	} else if (isPlainNote(app, file)) {
		add(
			"Protect with password",
			"lock",
			() => protectNote(app, file),
			"Could not protect the note",
		);
	} else if (file instanceof TFile && isLockedPath(file.path)) {
		add(
			"Change password",
			"key-round",
			() => changePassword(app, file),
			"Could not change the password",
		);
		add(
			"Remove password",
			"lock-open",
			() => removePassword(app, file),
			"Could not remove the password",
		);
	}
}
