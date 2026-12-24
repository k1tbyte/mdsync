import { ButtonComponent, setIcon } from "obsidian";
import { errorMessage } from "@/core/shared";
import { alertLine, onEnter, serial } from "@/core/ui";

/** What a locked note shows instead of its text. */
export class LockScreen {
	private readonly el: HTMLElement;
	private readonly input: HTMLInputElement;
	private readonly form: HTMLElement;
	private readonly error: HTMLElement;

	constructor(
		parent: HTMLElement,
		unlock: (password: string) => Promise<void>,
	) {
		this.el = parent.createDiv({ cls: "mdsync-lock-screen" });
		setIcon(this.el.createDiv({ cls: "mdsync-lock-icon" }), "lock");
		this.el.createDiv({
			cls: "mdsync-lock-title",
			text: "This note is locked",
		});
		this.form = this.el.createDiv({ cls: "mdsync-lock-form" });
		this.input = this.form.createEl("input", {
			type: "password",
			placeholder: "Password",
			attr: { "aria-label": "Password", autocomplete: "off" },
		});
		const button = new ButtonComponent(this.form)
			.setButtonText("Unlock")
			.setCta();
		this.error = alertLine(this.el);
		const submit = serial(async () => {
			this.error.setText("");
			button.setDisabled(true).setButtonText("Unlocking…");
			try {
				await unlock(this.input.value);
				this.input.value = "";
			} catch (err) {
				this.error.setText(errorMessage(err));
				this.input.select();
			} finally {
				button.setDisabled(false).setButtonText("Unlock");
			}
		});
		button.onClick(() => void submit());
		onEnter(this.input, submit);
	}

	/** `problem` says why; a file with nothing to unlock has no form. */
	show(problem = "", canUnlock = true): void {
		this.input.value = "";
		this.form.toggle(canUnlock);
		this.error.setText(problem);
	}

	focus(): void {
		this.input.focus();
	}
}
