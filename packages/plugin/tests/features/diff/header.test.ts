// @vitest-environment jsdom

import { installElementMethods } from "@tests/helpers/element-methods";
import { Platform } from "obsidian";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
	type DiffHeaderActions,
	type FrameHosts,
	renderDiffFrame,
} from "@/features/diff/header";

vi.mock("@/core/ui/controls/marquee", () => ({
	slideWhenCut: vi.fn(),
	measureSlide: vi.fn(),
}));

beforeAll(installElementMethods);
afterEach(() => {
	Platform.isPhone = false;
});

function hosts(): FrameHosts & { title: HTMLElement } {
	return {
		header: document.createElement("div"),
		title: document.createElement("div"),
		actionBar: document.createElement("div"),
	};
}

function render(frame: FrameHosts, isPhone: boolean): void {
	Platform.isPhone = isPhone;
	renderDiffFrame(
		frame,
		{
			path: "Folder/b.md",
			paths: ["a.md", "Folder/b.md", "c.md"],
			model: null,
			isEditing: false,
			against: null,
			historyChange: null,
			historyLabel: "",
		},
		{} as DiffHeaderActions,
		null,
	);
}

const titles = (el: HTMLElement) =>
	el.querySelectorAll(".mdsync-diff-title").length;

describe("the diff's title", () => {
	it("sits in Obsidian's header on a phone, in ours elsewhere, never in both", () => {
		const frame = hosts();
		render(frame, true);
		expect([titles(frame.title), titles(frame.header)]).toEqual([1, 0]);
		render(frame, false);
		expect([titles(frame.title), titles(frame.header)]).toEqual([0, 1]);
	});

	it("joins our header when Obsidian's is not there", () => {
		const frame = { ...hosts(), title: null };
		render(frame, true);
		expect(titles(frame.header)).toBe(1);
	});
});

it("tabs through the files before the tools on a phone, as they stand", () => {
	const frame = hosts();
	render(frame, true);
	const nav = frame.header.querySelector(".mdsync-diff-file-nav");
	expect(nav?.nextElementSibling?.className).toBe("mdsync-diff-controls");
});
