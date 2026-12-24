import type { Plugin, TAbstractFile } from "obsidian";
import { frameTask } from "@/core/ui";
import type { SyncController } from "@/features/sync";
import {
	readFileExplorer,
	readFileExplorerContainer,
} from "./file-explorer-api";
import { badgeActivation } from "./file-explorer-badges";
import type { ExplorerHost } from "./host";
import type { IndicatorHandle } from "./indicator-handle";
import { LinkScan } from "./link-scan";
import { RowDecorator } from "./row-decorator";

export function registerFileExplorerIndicators(
	plugin: Plugin & ExplorerHost,
	controller: SyncController,
): IndicatorHandle {
	const decorator = new RowDecorator(plugin, controller);
	let indicators = false;
	let disposed = false;
	/** A setting changed how rows look: every row redraws. */
	let repaint = false;
	let rowsChanged = false;
	let observer: MutationObserver | null = null;
	let observedContainer: HTMLElement | null = null;
	let taps: AbortController | null = null;
	const onBadge = badgeActivation(plugin);
	const links = new LinkScan(plugin.app.vault.adapter, {
		enabled: () => plugin.settings.ignoreSymlinks,
		explorer: () =>
			indicators ? readFileExplorer(plugin.app.workspace) : null,
		linksChanged: () => schedule(),
	});

	const apply = (): void => {
		if (disposed) return;
		const explorer = readFileExplorer(plugin.app.workspace);
		if (!explorer) return;
		if (repaint) {
			// Cleared in the frame that paints again: no row blinks bare.
			decorator.clear();
			repaint = false;
		}
		if (links.followSetting()) rowsChanged = true;
		decorator.apply(explorer, links.links, indicators, rowsChanged);
	};

	const frame = frameTask(() => {
		if (disposed) return;
		apply();
		if (rowsChanged) {
			rowsChanged = false;
			links.scan();
		}
	});
	const schedule = (scanLinks = false): void => {
		if (disposed) return;
		rowsChanged ||= scanLinks;
		frame.schedule();
	};

	const observeExplorer = (): void => {
		if (disposed) return;
		const container = readFileExplorerContainer(plugin.app.workspace);
		if (container === observedContainer) return;
		observer?.disconnect();
		taps?.abort();
		observedContainer = container;
		if (!container) return;
		taps = new AbortController();
		// On the explorer, not `document`: a phone's sidebar may live in a window of its own.
		// Capturing: the explorer would fold the folder before a bubbling handler ran.
		for (const type of ["click", "keydown"] as const) {
			container.addEventListener(type, onBadge, {
				capture: true,
				signal: taps.signal,
			});
		}
		observer = new MutationObserver((records) => {
			if (hasExternalMutation(records)) schedule(true);
		});
		observer.observe(container, { childList: true, subtree: true });
	};

	plugin.register(() => {
		disposed = true;
		frame.cancel();
		links.stop();
		observer?.disconnect();
		taps?.abort();
		decorator.clear();
	});

	const unsub = controller.subscribe(() => schedule());
	plugin.register(unsub);
	plugin.register(
		plugin.ignoreState.subscribe(() => {
			decorator.ignoredChanged();
			schedule();
		}),
	);
	plugin.register(plugin.realtime.people.subscribe(() => schedule()));
	plugin.register(plugin.unseen.subscribe(() => schedule()));
	plugin.register(plugin.sharedLinks.subscribe(() => schedule()));
	const invalidateLinks = (file: TAbstractFile, oldPath?: string): void => {
		if (disposed) return;
		links.invalidate(file.path);
		if (oldPath !== undefined) links.invalidate(oldPath);
		schedule(true);
	};
	plugin.registerEvent(plugin.app.vault.on("create", invalidateLinks));
	plugin.registerEvent(plugin.app.vault.on("delete", invalidateLinks));
	plugin.registerEvent(plugin.app.vault.on("rename", invalidateLinks));
	plugin.registerEvent(
		plugin.app.vault.on("modify", (file) => {
			if (plugin.sharedLinks.of(file.path).length > 0) schedule();
		}),
	);

	plugin.registerEvent(
		plugin.app.workspace.on("layout-change", () => {
			observeExplorer();
			schedule(true);
		}),
	);
	plugin.app.workspace.onLayoutReady(() => {
		observeExplorer();
		schedule(true);
	});

	return {
		refresh(showIndicators) {
			indicators = showIndicators;
			repaint = true;
			observeExplorer();
			schedule(true);
		},
	};
}

function hasExternalMutation(records: MutationRecord[]): boolean {
	for (const record of records) {
		if (
			record.target.instanceOf(Element) &&
			record.target.closest(".mdsync-path-badge")
		) {
			continue;
		}
		const nodes = [...record.addedNodes, ...record.removedNodes];
		if (nodes.length === 0 || nodes.some((node) => !isIndicatorNode(node))) {
			return true;
		}
	}
	return false;
}

function isIndicatorNode(node: Node): boolean {
	return (
		node.instanceOf(Element) &&
		(node.matches(".mdsync-path-badge") ||
			node.closest(".mdsync-path-badge") !== null)
	);
}
