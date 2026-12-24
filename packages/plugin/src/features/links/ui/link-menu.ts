import type { Menu, TAbstractFile, TFile } from "obsidian";
import { isRelayConfigured } from "@/core/settings";
import { isPlainNote } from "@/features/live";
import type { LinksHost } from "../host";

import { ManageLinksModal } from "./manage-links-modal";
import { ShareLinkModal } from "./share-link-modal";

export function openShareLink(plugin: LinksHost, file: TFile): void {
	if (isRelayConfigured(plugin.settings)) {
		new ShareLinkModal(plugin, file).open();
	} else {
		plugin.openSetup("relay");
	}
}

export function openManageLinks(plugin: LinksHost, path?: string): void {
	new ManageLinksModal(plugin, path).open();
}

export function addLinkMenuItems(
	menu: Menu,
	plugin: LinksHost,
	file: TAbstractFile,
): void {
	if (!isPlainNote(plugin.app, file)) return;
	menu.addItem((item) =>
		item
			.setTitle(
				isRelayConfigured(plugin.settings)
					? "MDSync: Share link"
					: "MDSync: Share link (set up a relay)",
			)
			.setIcon("link")
			.onClick(() => openShareLink(plugin, file)),
	);
	const count = plugin.sharedLinks.of(file.path).length;
	if (count === 0) return;
	menu.addItem((item) =>
		item
			.setTitle(`MDSync: Share links of this note (${count})`)
			.setIcon("list")
			.onClick(() => openManageLinks(plugin, file.path)),
	);
}
