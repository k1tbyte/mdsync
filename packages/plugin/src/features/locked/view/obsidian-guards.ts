import { type Plugin, type ViewState, WorkspaceLeaf } from "obsidian";
import { LOCKED_NOTE_VIEW_TYPE } from "@/core/constants";
import { isLockedPath } from "../path";

/** Undocumented, phones only: tabs drawn to HTML for the tab switcher and the swipe back, some of it kept on disk. */
interface PageSnapshots {
	take?: (leaf: WorkspaceLeaf, ...rest: unknown[]) => unknown;
	snapshotTab?: (leaf: WorkspaceLeaf, ...rest: unknown[]) => unknown;
	dropTabSnapshot?(leaf: WorkspaceLeaf): void;
}

interface LeafMethods {
	setViewState: (
		this: WorkspaceLeaf,
		view: ViewState,
		state?: unknown,
	) => Promise<void>;
}

const SNAPSHOTS = ["take", "snapshotTab"] as const;

const PRIVATE_TAG = "mdsync-private";

/**
 * Obsidian keeps the window's HTML on disk to show at the next start, with an empty box for every custom
 * element. An `is` marks one without changing how it works.
 */
export function keepOutOfStartupPicture(el: HTMLElement): void {
	const { customElements } = window;
	if (!customElements.get(PRIVATE_TAG)) {
		customElements.define(PRIVATE_TAG, class extends HTMLElement {});
	}
	el.setAttribute("is", PRIVATE_TAG);
}

/** Obsidian switches modes by opening the file as type "markdown", which would show the sealed text. */
export function keepLockedView(plugin: Plugin): void {
	const proto: LeafMethods = WorkspaceLeaf.prototype;
	const original = proto.setViewState;
	const guarded: typeof original = function (view, state) {
		const path = view.type === "markdown" ? view.state?.file : null;
		return original.call(
			this,
			typeof path === "string" && isLockedPath(path)
				? { ...view, type: LOCKED_NOTE_VIEW_TYPE }
				: view,
			state,
		);
	};
	proto.setViewState = guarded;
	plugin.register(() => {
		// Another plugin may have wrapped it since.
		if (proto.setViewState === guarded) proto.setViewState = original;
	});
}

/** An unlocked note never reaches the phone's snapshots. */
export function keepOutOfTabPictures(plugin: Plugin): void {
	const snapshots = snapshotsOf(plugin.app);
	for (const name of SNAPSHOTS) {
		const original = snapshots?.[name];
		if (!snapshots || !original) continue;
		const guarded = (leaf: WorkspaceLeaf, ...rest: unknown[]): unknown => {
			if (leaf.view.getViewType() !== LOCKED_NOTE_VIEW_TYPE) {
				return original.call(snapshots, leaf, ...rest);
			}
			forgetSnapshot(leaf);
			return null;
		};
		snapshots[name] = guarded;
		plugin.register(() => {
			if (snapshots[name] === guarded) snapshots[name] = original;
		});
	}
}

/** Drops the picture a tab still has of the note as it was before the password. */
export function forgetSnapshot(leaf: WorkspaceLeaf): void {
	snapshotsOf(leaf.view.app)?.dropTabSnapshot?.(leaf);
}

function snapshotsOf(app: Plugin["app"]): PageSnapshots | undefined {
	return (app.workspace as { pageSnapshots?: PageSnapshots }).pageSnapshots;
}
