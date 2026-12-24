import { type Plugin, WorkspaceLeaf } from "obsidian";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	keepLockedView,
	keepOutOfTabPictures,
} from "@/features/locked/view/obsidian-guards";

const LOCKED_VIEW = "mdsync-locked-note";
const teardown: (() => void)[] = [];

function pluginOn(workspace: object = {}): Plugin {
	return {
		app: { workspace },
		register: (stop: () => void) => teardown.push(stop),
	} as unknown as Plugin;
}

function leafOf(type: string, workspace: object = {}): WorkspaceLeaf {
	const app = { workspace };
	return { view: { app, getViewType: () => type } } as unknown as WorkspaceLeaf;
}

afterEach(() => {
	for (const stop of teardown.splice(0)) stop();
	vi.restoreAllMocks();
});

describe("opening a locked note as an ordinary one", () => {
	it("opens it locked, and leaves every other view as asked", async () => {
		const open = vi.spyOn(WorkspaceLeaf.prototype, "setViewState");
		keepLockedView(pluginOn());
		const leaf = Object.create(WorkspaceLeaf.prototype) as WorkspaceLeaf;
		const states = [
			{ type: "markdown", state: { file: "N.mdlock", mode: "preview" } },
			{ type: "markdown", state: { file: "N.md" } },
			{ type: "markdown" },
			{ type: "empty" },
		];
		for (const state of states) await leaf.setViewState(state, { focus: true });

		expect(open.mock.calls.map(([state]) => state)).toEqual([
			{ ...states[0], type: LOCKED_VIEW },
			...states.slice(1),
		]);
		expect(open.mock.calls[0]?.[1]).toEqual({ focus: true });
	});

	it("puts Obsidian's method back on unload", () => {
		const original = WorkspaceLeaf.prototype.setViewState;
		keepLockedView(pluginOn());
		expect(WorkspaceLeaf.prototype.setViewState).not.toBe(original);
		for (const stop of teardown.splice(0)) stop();
		expect(WorkspaceLeaf.prototype.setViewState).toBe(original);
	});
});

describe("the phone's pictures of tabs", () => {
	it("take every tab but a locked note's, whose old one goes", () => {
		const dropTabSnapshot = vi.fn();
		const pageSnapshots = {
			take: vi.fn(() => "page"),
			snapshotTab: vi.fn(() => "tab"),
			dropTabSnapshot,
		};
		const { take, snapshotTab } = pageSnapshots;
		const workspace = { pageSnapshots };
		keepOutOfTabPictures(pluginOn(workspace));
		const note = leafOf("markdown", workspace);
		const locked = leafOf(LOCKED_VIEW, workspace);
		const call = pageSnapshots as unknown as Record<
			"take" | "snapshotTab",
			(leaf: WorkspaceLeaf, save?: boolean) => unknown
		>;

		expect(call.take(note)).toBe("page");
		expect(call.snapshotTab(note, true)).toBe("tab");
		expect(snapshotTab).toHaveBeenCalledWith(note, true);
		expect(call.take(locked)).toBeNull();
		expect(call.snapshotTab(locked, true)).toBeNull();
		expect(take).toHaveBeenCalledTimes(1);
		expect(dropTabSnapshot).toHaveBeenCalledWith(locked);
	});

	it("are none on an Obsidian without them", () => {
		expect(() => keepOutOfTabPictures(pluginOn())).not.toThrow();
	});
});
