import { LOCKED_NOTE_EXTENSION } from "@/core/constants";

const NOTE = ".md";
const LOCKED = `.${LOCKED_NOTE_EXTENSION}`;

export function isLockedPath(path: string): boolean {
	return path.toLowerCase().endsWith(LOCKED);
}

export function lockedPathOf(path: string): string {
	return path.replace(/(\.[^./]*)?$/, LOCKED);
}

export function notePathOf(locked: string): string {
	return locked.slice(0, -LOCKED.length) + NOTE;
}
