import { Platform, type Plugin } from "obsidian";
import { DIFF_VIEW_TYPE, SOURCE_CONTROL_VIEW_TYPE } from "@/core/constants";
import { DiffView } from "@/features/diff";
import {
	type IndicatorHandle,
	registerFileContextIndicators,
	registerFileExplorerIndicators,
} from "@/features/explorer";
import { registerNoteLinkActions } from "@/features/links";
import { registerLockedNotes } from "@/features/locked";
import { registerNotePresence } from "@/features/note-header";
import { MdsyncSettingTab } from "@/features/settings";
import {
	keepInRightSidebar,
	SourceControlView,
} from "@/features/source-control";
import { registerRibbon, registerStatusBar } from "@/features/status";
import type { SyncController } from "@/features/sync";
import type { PluginHost } from "./host";

interface RegisteredPluginUi {
	settingsTab: MdsyncSettingTab;
	fileIndicators: IndicatorHandle;
	openNoteMenu: (checking: boolean) => boolean;
	/** Repaints the status bar item; a no-op when it is off. */
	refreshStatusBar: () => void;
}

export function registerPluginUi(
	plugin: Plugin & PluginHost,
	controller: SyncController,
): RegisteredPluginUi {
	const settingsTab = new MdsyncSettingTab(plugin.app, plugin);
	plugin.addSettingTab(settingsTab);

	plugin.registerView(
		SOURCE_CONTROL_VIEW_TYPE,
		(leaf) => new SourceControlView(leaf, plugin),
	);
	plugin.registerView(DIFF_VIEW_TYPE, (leaf) => new DiffView(leaf, plugin));
	registerLockedNotes(plugin);
	if (Platform.isMobile) {
		// After onload: re-enabled, Obsidian gives back our emptied leaves only then, and one kept sooner doubles.
		plugin.app.workspace.onLayoutReady(() =>
			window.setTimeout(() => keepInRightSidebar(plugin.app)),
		);
	}

	const refreshStatusBar = plugin.settings.showStatusBar
		? registerStatusBar(plugin)
		: () => {};
	const openNoteMenu = registerNotePresence(plugin);
	registerNoteLinkActions(plugin);
	if (plugin.settings.showRibbonIcon) {
		registerRibbon(plugin, controller, plugin.realtime.hub);
	}
	const explorerIndicators = registerFileExplorerIndicators(plugin, controller);
	const contextIndicators = registerFileContextIndicators(plugin);
	const fileIndicators: IndicatorHandle = {
		refresh(enabled) {
			explorerIndicators.refresh(enabled);
			contextIndicators.refresh(enabled);
		},
	};
	fileIndicators.refresh(plugin.settings.showFileExplorerIndicators);

	return { settingsTab, fileIndicators, openNoteMenu, refreshStatusBar };
}
