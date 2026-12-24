/** A resting thumb drifts less than this. */
const STEP_PX = 4;

/** Scrolling down a list tucks the bottom bar beside `panel` away; scrolling up, a tap or either end brings it back. */
export function tuckBarsOnScroll(panel: HTMLElement): void {
	// Null at first: a redraw puts its scroll back, which is nobody scrolling.
	let last: number | null = null;
	const tuck = (tucked: boolean): void =>
		panel.toggleClass("is-scrolled-down", tucked);
	// Capturing: some tabs scroll a list inside the panel, and a scroll does not bubble.
	panel.addEventListener(
		"scroll",
		({ target }) => {
			const { scrollTop, clientHeight, scrollHeight } = target as HTMLElement;
			const end = scrollHeight - clientHeight;
			if (end <= 0) return tuck(false);
			const moved = last === null ? 0 : scrollTop - last;
			const atEnd = scrollTop <= 0 || scrollTop >= end - 1;
			if (last !== null && !atEnd && Math.abs(moved) < STEP_PX) return;
			last = scrollTop;
			tuck(moved > 0 && !atEnd);
		},
		{ capture: true, passive: true },
	);
	// Capturing: a checkbox keeps its click from bubbling, and brings up the selection bar.
	panel.addEventListener("click", () => tuck(false), { capture: true });
}
