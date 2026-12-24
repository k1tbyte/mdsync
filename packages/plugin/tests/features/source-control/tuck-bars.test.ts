// @vitest-environment jsdom
import { installElementMethods } from "@tests/helpers/element-methods";
import { beforeAll, describe, expect, it } from "vitest";
import { tuckBarsOnScroll } from "@/features/source-control/tuck-bars";

const VIEW = 500;
const CONTENT = 2000;
const END = CONTENT - VIEW;

beforeAll(installElementMethods);

function panel() {
	const el = document.createElement("div");
	const list = document.createElement("div");
	el.append(list);
	tuckBarsOnScroll(el);
	const scroll = (top: number, of = el, content = CONTENT) => {
		Object.defineProperties(of, {
			clientHeight: { value: VIEW, configurable: true },
			scrollHeight: { value: content, configurable: true },
		});
		of.scrollTop = top;
		of.dispatchEvent(new Event("scroll"));
	};
	return { el, list, scroll, tucked: () => el.matches(".is-scrolled-down") };
}

describe("the phone's bottom bar while a list scrolls", () => {
	it("goes on the way down and comes back on the way up", () => {
		const { scroll, tucked } = panel();
		scroll(10);
		scroll(60);
		expect(tucked()).toBe(true);
		scroll(40);
		expect(tucked()).toBe(false);
	});

	it("stays when a redraw puts the scroll back", () => {
		const { scroll, tucked } = panel();
		scroll(700);
		expect(tucked()).toBe(false);
	});

	it("ignores a resting thumb, but not a slow scroll", () => {
		const { scroll, tucked } = panel();
		scroll(100);
		scroll(102);
		expect(tucked()).toBe(false);
		scroll(105);
		expect(tucked()).toBe(true);
	});

	it("shows at the end of the list", () => {
		const { scroll, tucked } = panel();
		scroll(10);
		scroll(END - 100);
		expect(tucked()).toBe(true);
		scroll(END);
		expect(tucked()).toBe(false);
	});

	it("shows once everything fits", () => {
		const { scroll, tucked } = panel();
		scroll(10);
		scroll(200);
		scroll(0, undefined, VIEW);
		expect(tucked()).toBe(false);
	});

	it("comes back on a tap, one a checkbox keeps to itself included", () => {
		const { list, scroll, tucked } = panel();
		list.addEventListener("click", (event) => event.stopPropagation());
		scroll(10);
		scroll(200);
		list.click();
		expect(tucked()).toBe(false);
	});

	it("follows a list scrolling inside the panel", () => {
		const { list, scroll, tucked } = panel();
		scroll(10, list);
		scroll(90, list);
		expect(tucked()).toBe(true);
	});
});
