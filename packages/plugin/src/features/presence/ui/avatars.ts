import { withDevices } from "@/core/shared";
import { personColor } from "@/core/ui";
import type { Person } from "../views";

/** More faces than this collapse into a "+N". */
const STACK_MAX = 3;

/** A person as a ring in their colour around their initial: nothing to fetch or store. */
export function renderAvatar(
	parent: HTMLElement | DocumentFragment,
	person: Pick<Person, "key" | "name" | "idle">,
): HTMLElement {
	const avatar = parent.createSpan({
		cls: "mdsync-avatar",
		// Drawn by CSS: a native menu shows an item's text alone, and would read "A Alex".
		attr: { "data-initial": initialOf(person.name) },
	});
	avatar.setCssProps({ "--mdsync-person": personColor(person.key) });
	avatar.toggleClass("is-idle", person.idle);
	return avatar;
}

export function personTitle(person: Person, state: string): DocumentFragment {
	const title = createFragment();
	renderAvatar(title, person);
	title.createSpan({ text: withDevices(person.name, person.devices) });
	title.createSpan({ cls: "mdsync-person-state", text: state });
	return title;
}

export function renderAvatarStack(
	parent: HTMLElement,
	people: readonly Person[],
): HTMLElement {
	const stack = parent.createSpan({ cls: "mdsync-avatars" });
	for (const person of people.slice(0, STACK_MAX)) renderAvatar(stack, person);
	if (people.length > STACK_MAX) {
		stack.createSpan({
			cls: "mdsync-avatar is-more",
			text: `+${people.length - STACK_MAX}`,
		});
	}
	return stack;
}

/** "Alex · Laptop, Sam (away)" */
export function describePeople(people: readonly Person[]): string {
	return people
		.map(({ name, devices, idle }) => {
			const label = withDevices(name, devices);
			return idle ? `${label} (away)` : label;
		})
		.join(", ");
}

function initialOf(name: string): string {
	return ([...name.trim()][0] ?? "?").toLocaleUpperCase();
}
