import {
	decryptBytes,
	deriveKey,
	type EncryptionKey,
	encryptCompressible,
	randomBytes,
} from "@/core/crypto";
import { base64UrlToBytes, bytesToBase64Url } from "@/core/utils";

const FORMAT = "locked-note";
const VERSION = 1;
const KDF = "PBKDF2-SHA-256";
/** Above the vault's own: a note's password may be short. */
const ITERATIONS = 600_000;
/** A crafted file must not hang the device. */
const MAX_ITERATIONS = 10_000_000;
const SALT_BYTES = 16;

export interface SealedNote {
	iterations: number;
	/** base64url, as in the file. */
	salt: string;
	data: string;
}

/** A password already turned into a key; saves keep its salt, so opening derives once. */
export interface NoteKey extends Pick<SealedNote, "iterations" | "salt"> {
	key: EncryptionKey;
}

export class WrongPasswordError extends Error {
	constructor() {
		super("Wrong password.");
	}
}

/** The file under its password: a wrong one throws. */
export async function openWithPassword(
	file: string,
	password: string,
): Promise<{ key: NoteKey; text: string }> {
	const sealed = readSealed(file);
	const key = await keyFor(sealed, password);
	return { key, text: await unsealText(sealed, key) };
}

/** The file under a key that already opened it. */
export async function openWithKey(file: string, key: NoteKey): Promise<string> {
	return unsealText(readSealed(file), key);
}

function readSealed(file: string): SealedNote {
	const sealed = parseSealed(file);
	if (!sealed) {
		throw new Error("This file is not a locked note, or it is damaged.");
	}
	return sealed;
}

/** Null for a text that is not a locked note, or a damaged one. */
export function parseSealed(text: string): SealedNote | null {
	let file: {
		mdsync?: unknown;
		v?: unknown;
		kdf?: { name?: unknown; iterations?: unknown; salt?: unknown };
		data?: unknown;
	} | null;
	try {
		file = JSON.parse(text) as typeof file;
	} catch {
		return null;
	}
	if (file?.mdsync !== FORMAT || file.v !== VERSION) return null;
	const { name, iterations, salt } = file.kdf ?? {};
	const { data } = file;
	return name === KDF &&
		typeof iterations === "number" &&
		Number.isInteger(iterations) &&
		iterations > 0 &&
		iterations <= MAX_ITERATIONS &&
		typeof salt === "string" &&
		typeof data === "string"
		? { iterations, salt, data }
		: null;
}

export function newKey(password: string): Promise<NoteKey> {
	return keyFor(
		{ iterations: ITERATIONS, salt: bytesToBase64Url(randomBytes(SALT_BYTES)) },
		password,
	);
}

async function keyFor(
	{ iterations, salt }: Pick<SealedNote, "iterations" | "salt">,
	password: string,
): Promise<NoteKey> {
	const key = await deriveKey(password, base64UrlToBytes(salt), iterations);
	return { iterations, salt, key };
}

export async function sealText(text: string, key: NoteKey): Promise<string> {
	const data = await encryptCompressible(
		key.key,
		new TextEncoder().encode(text),
	);
	return JSON.stringify({
		mdsync: FORMAT,
		v: VERSION,
		kdf: { name: KDF, iterations: key.iterations, salt: key.salt },
		data: bytesToBase64Url(data),
	});
}

async function unsealText({ data }: SealedNote, key: NoteKey): Promise<string> {
	const bytes = await decryptBytes(key.key, base64UrlToBytes(data)).catch(
		(err: unknown) => {
			// AES-GCM reports a wrong key only as an OperationError with no message.
			throw err instanceof DOMException && err.name === "OperationError"
				? new WrongPasswordError()
				: err;
		},
	);
	return new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
}
