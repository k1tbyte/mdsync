# Locked notes

A note with a password of its own. Its file is `X.mdlock`: one JSON line holding the encrypted text, the same on disk, in the storage, in history and on every device. Opening it asks for the password; the text then lives in memory, in Obsidian's own editor, until the note locks again. Constraints: `.claude/rules/locked.md`.

## File

```json
{"mdsync":"locked-note","v":1,"kdf":{"name":"PBKDF2-SHA-256","iterations":600000,"salt":"…"},"data":"…"}
```

`data` is a `core/crypto` blob (AES-GCM, gzip and padding from 4 KB). The salt stays until the password changes, so saving derives nothing; every save has a new IV. The password is stored nowhere.

## Map

- `format.ts`: the file, sealing and opening it. `open-note.ts`: an unlocked note, saving over a file others write too. `flows.ts`: protect, remove, change, new note.
- `view/locked-note-view.ts`: Obsidian's `MarkdownView` whose loading and saving are replaced. `view/lock-screen.ts`: the password form. `view/obsidian-guards.ts`: what keeps Obsidian from showing or storing the text elsewhere.
- `ui/`: file menu items, password windows. Commands `protect-note`, `new-locked-note` in `app/commands.ts`.

## Flows

- **Protect**: close the note's tabs (they save) -> seal the text inside `X.md` -> rename to `X.mdlock` through `fileManager`, so links follow -> reopen locked. A rename that did not happen puts the text back; one that failed on the links of other notes leaves the note protected. Cut short, it leaves a sealed `X.md`, and **Protect with password** on it only renames.
- **Remove password**: rename to `X.md`, then write the text, so no `.mdlock` ever holds a readable one; a failure renames it back. **Change password** seals under a new salt.
- **Save**: compare-and-swap through `vault.process`. A file changed in between is opened and merged with the typing first (`mergeThreeWay`: a line changed on both sides keeps both).
- **The file cannot take the typing**: it no longer opens with this password (changed on another device, damaged), or the last write of a closing tab fails. The typing goes to a conflict copy under the password the note was opened with, and the note locks.
- **Lock**: the header button, closing the tab, 5 minutes without a key, tap or scroll, a rename to another extension. Cursor and scroll survive it, undo does not.
- **Conflict**: the diff shows no text; **Keep both versions** leaves two files, each with its password.

## Why a view of our own

`TextFileView` writes the editor's text to the file and, when that fails, to File recovery; `loadFileInternal` puts the file's text into the editor. Both are replaced, and `unlock` refuses to run on an Obsidian without the methods the overrides rely on. Other leaks found in 1.16.2 and closed in `obsidian-guards.ts`:

| Obsidian does | Closed by |
| --- | --- |
| Reopens the file as type `markdown` on a mode switch and for some menu items | `setViewState` retypes a `.mdlock` |
| Saves the window's HTML to its profile when it loses focus or closes | an `is` marker: such elements become an empty box |
| Saves pictures of tabs on a phone | `pageSnapshots` skips the view |
| Keeps the undo history of closed notes in memory | the editor is emptied before it unloads |

`pnpm e2e:locked` types a word into a locked note and searches the vault and the whole Obsidian profile for it. Run it against a new Obsidian first.

## Accepted limits

- A forgotten password cannot be recovered.
- File name, size and attachments stay readable. No search, tags, graph, backlinks, embeds, live editing or share links for a locked note; other plugins can read the text while it is open.
- What existed before protection stays: MDSync history, Obsidian's File recovery (7 days by default), the trash of other devices, share links, and the last text live editing agreed on (`features/live/cold/agreed-texts.ts`).
- A device with unsent edits to the note gets `X.mdlock` and a conflict on the deleted `X.md`, whose copy there is still readable.
- A device with an older MDSync keeps the file in sync but cannot open it.
- If neither the note nor a copy next to it can be written while the tab closes, the unsaved text is lost, with a notice: Obsidian's own fallback would store it readable.
- Deleting an open note drops what was typed since its last save (2 seconds).
- What the person takes out of an open note is stored readable by Obsidian: a selection given to global search (`workspace.json`), a property whose type is changed (its name, `types.json`).
- A phone's Obsidian that moves its tab pictures to other methods would keep them until MDSync follows; the note still opens.
- Phones are checked by emulation; the pictures a phone's system takes of the app are outside a plugin's reach.
