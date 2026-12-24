---
paths:
  - 'packages/plugin/src/features/locked/**'
  - 'packages/plugin/tests/features/locked/**'
  - 'tests/e2e/locked.ts'
---

# Locked notes

Breaking one of these writes a protected text in the clear or loses typing. Flows, the table of Obsidian's leaks and accepted limits: `features/locked/README.md`. Paths are relative to `packages/plugin/src/`.

## No readable text outside memory

- A `.mdlock` never holds a readable text: protecting seals inside the `.md` and renames after, removing the password renames first. A failed step leaves a pair that still opens: sealed under `.mdlock`, readable under `.md`.
- `LockedNoteView` never calls the base `save` or lets the base load: `save`, `loadFileInternal`, `onExternalDataChange` and `setViewData` stay overridden. Never hand its text to `vault`, `storeTextFileBackup`, a log or a notice.
- An undocumented method an override depends on joins `REPLACED`: without it `unlock` refuses (fail closed). A new place where Obsidian stores what is on screen gets a guard in `features/locked/view/obsidian-guards.ts` and a check in `tests/e2e/locked.ts`.
- `obsidian-guards.ts` is the only place that patches Obsidian; each patch is undone on unload unless someone wrapped it since.
- Locking empties both editors, `data` and the undo history before the key goes (`drop`).
- Code that attaches to editors by path skips `isLockedPath` (`features/editor-signs/subscriber.ts`): comparing or pushing the editor's text would mix it with the sealed baseline.

## No lost typing

- Loads, saves, unlocking and locking of a view run through one queue (`enqueue`); a job never awaits another job of the same view.
- A save writes only over the text it last saw (`OpenNote.save`), and reads the editor again after every await before it shows anything.
- A lock happens only after a save that left nothing unsaved. Typing the file cannot take (`StrandedError`, a failed write while closing) goes to a sealed copy (`setTypingAside`), read only after the editor is hidden.
- `save` leaves `data` equal to the editor: Obsidian copies it into the other mode right after.
- Flows that rewrite a note close its tabs first (`closedMeanwhile`).

## Format

- `features/locked/format.ts` is the only reader and writer of the file. A change of shape takes a new `v`, and every version stays readable. Iterations come from the file, capped.
- `mdlock` is in `KNOWN_BINARY_EXTENSIONS` (`features/sync/changes/binary-extensions.ts`): sealed text is never diffed, merged or restored by hunks.
