import { type App, ButtonComponent, Modal, Setting } from "obsidian";

import { weakPassphrase } from "@/core/crypto";
import { errorMessage } from "@/core/shared";
import { alertLine } from "../controls/alert-line";
import { onEnter } from "../input/enter-key";
import {
	type ModalHead,
	modalFooter,
	modalWarning,
	renderModalHead,
} from "../modal-frame";
import { serial } from "../serial";

import { openPromiseModal } from "./promise-modal";

interface PasswordDialog<T> {
	head: ModalHead;
	text: string;
	warning?: string;
	/** One password field per label. */
	fields: readonly string[];
	confirm: string;
	/** What it throws is shown under the fields, and the window stays open. */
	submit: (values: string[]) => T | Promise<T>;
}

/** Resolves to what `submit` returned, or null when dismissed. */
export function openPasswordModal<T>(
	app: App,
	{ head, text, warning, fields, confirm, submit }: PasswordDialog<T>,
): Promise<T | null> {
	return openPromiseModal<T | null>((answer) => {
		const modal = new Modal(app);
		const { contentEl } = modal;
		renderModalHead(modal, head);
		contentEl.createEl("p", { text });
		if (warning) modalWarning(contentEl, warning);
		const say = (problem: string): void => {
			error.setText(problem);
			error.hidden = !problem;
		};
		const finish = serial(async () => {
			say("");
			button.setDisabled(true);
			try {
				answer(await submit(inputs.map(({ value }) => value)));
				modal.close();
			} catch (err) {
				say(errorMessage(err));
			} finally {
				button.setDisabled(false);
			}
		});
		const inputs = fields.map((label, i) => {
			const input = passwordField(contentEl, label);
			onEnter(input, () =>
				i < fields.length - 1 && input.value
					? inputs[i + 1]?.focus()
					: finish(),
			);
			return input;
		});
		const error = alertLine(contentEl);
		error.hidden = true;
		const footer = modalFooter(modal);
		new ButtonComponent(footer)
			.setButtonText("Cancel")
			.onClick(() => modal.close());
		const button = new ButtonComponent(footer)
			.setButtonText(confirm)
			.setCta()
			.onClick(() => void finish());
		return modal;
	}, null);
}

function passwordField(parent: HTMLElement, label: string): HTMLInputElement {
	let input!: HTMLInputElement;
	new Setting(parent).setName(label).addText((t) => {
		input = t.inputEl;
		input.type = "password";
		input.setAttr("aria-label", label);
	});
	return input;
}

export function askPassphrase(app: App): Promise<string | null> {
	return openPasswordModal(app, {
		head: { icon: "lock", title: "MDSync passphrase" },
		text: "Enter the encryption passphrase for this vault. It is never sent to the remote storage.",
		fields: ["Passphrase"],
		confirm: "Continue",
		submit: ([value]) => {
			if (!value) throw new Error("Enter the passphrase, or cancel.");
			return value;
		},
	});
}

export function askNewPassphrase(app: App): Promise<string | null> {
	return openPasswordModal(app, {
		head: { icon: "key-round", title: "Change passphrase" },
		text: "Re-wraps the vault's data key under a new passphrase. Your notes are not re-encrypted, so this is instant. Every device must switch to the new passphrase afterwards.",
		fields: ["New passphrase", "Confirm passphrase"],
		confirm: "Change",
		submit: ([next = "", again]) => {
			const problem =
				weakPassphrase(next) ??
				(next === again ? null : "Passphrases do not match.");
			if (problem) throw new Error(problem);
			return next;
		},
	});
}
