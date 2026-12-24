// @vitest-environment jsdom

import { installElementMethods } from "@tests/helpers/element-methods";
import { beforeAll, expect, it } from "vitest";
import { renderActionBar } from "@/features/diff/action-bar";
import type { DiffHeaderActions } from "@/features/diff/header";
import { EDiffDirection } from "@/features/sync";

beforeAll(installElementMethods);

it("offers both versions of what a reader can tell apart", () => {
	const buttons = (path: string, isBinary: boolean) => {
		const bar = document.createElement("div");
		renderActionBar(
			bar,
			{
				path,
				isBinary,
				direction: EDiffDirection.Conflict,
				remotePresent: true,
				mergeable: false,
				isEditing: false,
				position: null,
				hint: "",
			},
			{} as DiffHeaderActions,
		);
		return [...bar.querySelectorAll("button")].map((b) => b.textContent);
	};
	const both = ["Keep local", "Accept remote", "Keep both versions"];
	expect(buttons("a.md", false)).toEqual(both);
	expect(buttons("a.mdlock", true)).toEqual(both);
	expect(buttons("a.png", true)).toEqual(both.slice(0, 2));
});
