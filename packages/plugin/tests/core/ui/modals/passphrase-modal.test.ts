// @vitest-environment jsdom

import { installElementMethods } from "@tests/helpers/element-methods";
import { type App, Modal } from "obsidian";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
	askNewPassphrase,
	openPasswordModal,
} from "@/core/ui/modals/passphrase-modal";

beforeAll(installElementMethods);
afterEach(() => vi.restoreAllMocks());

/** The window as opened; `close` runs what Obsidian runs then. */
function opened() {
	let modal!: Modal;
	vi.spyOn(Modal.prototype, "open").mockImplementation(function (this: Modal) {
		modal = this;
	});
	vi.spyOn(Modal.prototype, "close").mockImplementation(function (this: Modal) {
		this.onClose();
	});
	const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
	return {
		async submit(...values: string[]) {
			const inputs = modal.modalEl.querySelectorAll("input");
			for (const [i, value] of values.entries()) {
				const input = inputs[i];
				if (input) input.value = value;
			}
			modal.modalEl.querySelector<HTMLElement>(".mod-cta")?.click();
			await settle();
			return modal.modalEl.querySelector('[role="alert"]')?.textContent;
		},
		close: () => modal.close(),
	};
}

describe("a password window", () => {
	it("stays open with the reason until the values are accepted", async () => {
		const window = opened();
		const answer = askNewPassphrase({} as App);
		expect(await window.submit("short", "short")).toContain("at least");
		expect(await window.submit("long enough one", "another")).toContain(
			"do not match",
		);
		expect(await window.submit("long enough one", "long enough one")).toBe("");
		expect(await answer).toBe("long enough one");
	});

	it("answers null when closed, even over a check still running", async () => {
		const window = opened();
		let finish: (value: string) => void = () => undefined;
		const answer = openPasswordModal({} as App, {
			head: { icon: "lock", title: "Password" },
			text: "",
			fields: ["Password"],
			confirm: "Open",
			submit: () =>
				new Promise<string>((resolve) => {
					finish = resolve;
				}),
		});
		await window.submit("one");
		window.close();
		finish("late");
		expect(await answer).toBeNull();
	});
});
