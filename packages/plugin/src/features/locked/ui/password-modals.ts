import type { App } from "obsidian";
import { openPasswordModal } from "@/core/ui";

interface Ask {
	title: string;
	confirm: string;
}

const CAREFUL =
	"A forgotten password cannot be recovered, and a short one is easy to guess.";

/** `past` says what the password does not reach. */
export function askNewPassword(
	app: App,
	{ title, confirm, past = "" }: Ask & { past?: string },
): Promise<string | null> {
	return openPasswordModal(app, {
		head: { icon: "lock", title },
		text: "The note is encrypted on this device, in your storage and on every other device until you open it with this password. Its name and attached files stay readable.",
		warning: `${CAREFUL} ${past}`.trim(),
		fields: ["Password", "Confirm password"],
		confirm,
		submit: ([password, again]) => {
			if (!password) throw new Error("Enter a password.");
			if (password !== again) throw new Error("Passwords do not match.");
			return password;
		},
	});
}

export function askPassword<T>(
	app: App,
	{
		title,
		text,
		confirm,
		verify,
	}: Ask & { text: string; verify: (password: string) => Promise<T> },
): Promise<T | null> {
	return openPasswordModal(app, {
		head: { icon: "lock", title },
		text,
		fields: ["Password"],
		confirm,
		submit: ([password]) => {
			if (!password) throw new Error("Enter the password.");
			return verify(password);
		},
	});
}
