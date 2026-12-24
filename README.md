<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="docs/hero/combo-light-2x1.webp">
    <img src="docs/hero/combo-dark-2x1.webp" alt="MDSync: serverless, end-to-end encrypted vault sync for Obsidian, with push and pull, file history and live editing">
  </picture>
</p>

<p align="center">
  <a href="https://community.obsidian.md/plugins/mdsync"><img src="https://img.shields.io/badge/Obsidian-community%20plugin-7C3AED?logo=obsidian&logoColor=white" alt="Obsidian community plugin"></a>
  <a href="https://github.com/k1tbyte/mdsync/releases/latest"><img src="https://img.shields.io/github/v/release/k1tbyte/mdsync" alt="Release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/k1tbyte/mdsync" alt="License"></a>
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#privacy-and-network">Privacy</a> ·
  <a href="#self-hosting-the-relay">Relay</a>
</p>

MDSync syncs your vault through an S3 bucket, a WebDAV server or Google Drive. There is no MDSync server: your devices talk straight to your storage, and everything they upload is encrypted on the device with a key derived from your passphrase. Sync is manual until you turn on automatic sync, so you can review each change before it leaves the device. An optional relay, a Cloudflare Worker you deploy to your own account, adds instant sync, live editing, shared folders and share links.

## Features

**Sync**

- [Storage you choose](#storage): any S3-compatible service, WebDAV or Google Drive.
- [Encryption](#encryption): file contents and the file list, with a passphrase that never leaves your devices.
- [Source control view](#source-control-view): local changes, remote changes and conflicts, with a diff for every file.
- Manual push and pull, or [automatic sync](#automatic-sync) on a timer and after edits.
- [Conflict resolution](#conflicts): automatic merge, a three-way merge editor, or pick a side.
- Renames and moves sync as moves.
- Big files go up in parts, so a small edit to one moves only the parts that changed.
- [Change marks in the editor](#change-marks-in-the-editor) for lines changed since the last sync.
- [Locked notes](#locked-notes): a password of its own for a note, asked each time you open it.
- [Ignore rules](#ignore-rules): a shared `syncignore.md`, patterns per device, symlinks and a size limit.
- [Obsidian settings sync](#obsidian-settings-sync): hotkeys, plugins, snippets and themes, per device.

**History**

- [File history](#file-history): the versions of a note, grouped by age and diffed against the current one.
- [Timeline](#timeline): every push, with a calendar of your activity, and putting the whole vault back to one of them.
- [Deleted files](#deleted-files): restore anything history still holds.

**Real time** (needs the [relay](#self-hosting-the-relay))

- Your other devices pull the moment you push.
- [Live editing](#live-editing): notes and Excalidraw drawings edit together, keystroke by keystroke.
- [Presence](#presence): who has which note open, and following someone through the vault.
- [Shared folders](#shared-folders): share a folder with other people without handing them your storage keys.
- [Share links](#share-links): publish one note as a link anyone can read, with an optional passphrase, a view limit and an expiry.

**Setup and upkeep**

- [Device transfer](#device-transfer): move your setup to a new device with an encrypted link or QR code.
- Integrity check of the remote, and cleanup of objects nothing references.
- Remote reset that rebuilds the remote from this vault (you type `RESET` to confirm).
- A local diagnostics log in the settings.

## Quick start

1. Install [MDSync](https://community.obsidian.md/plugins/mdsync) from **Settings → Community plugins** and enable it. The setup wizard opens on its own; later, run **MDSync: Set up sync**.
2. On the first device, choose **Start syncing this vault**: pick a storage, choose a passphrase (12 characters or more), choose when to sync and what of Obsidian syncs and, if you want real time, deploy the relay. The last step shows what the first sync would move; **Sync N files** runs it.
3. On every other device, choose **Connect to a vault set up on another device** and paste a [setup link](#device-transfer) from the first one.

Give each vault its own bucket prefix. MDSync refuses a prefix that already holds another vault.

Set up the first device alone and let its first sync finish. That sync creates the vault's key. On storage without conditional writes (Google Drive, some WebDAV and S3-compatible servers), two devices starting at the same moment can each create one, and files encrypted by one become unreadable to the other.

<details>
<summary>Manual setup</summary>

1. Open **Settings → MDSync**, pick a storage backend and fill in its fields.
2. Run **MDSync: Compare with remote** and choose a passphrase.
3. Run **MDSync: Push all local changes** for the first upload.
4. On the next device, import a [setup link](#device-transfer) or enter the same storage and passphrase, then pull.

**Cloudflare R2 by hand.** Its free tier (10 GB, 1 million write and list requests and 10 million read requests a month) covers most vaults, downloads cost nothing, and it supports the conditional writes MDSync relies on. Enable R2 on your Cloudflare account, create a bucket, and create an API token with **Object Read & Write** limited to that bucket. R2 shows the access key ID and secret only once. In MDSync pick S3-compatible and set **Endpoint** to `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` (`https://<ACCOUNT_ID>.eu.r2.cloudflarestorage.com` for a bucket created in the EU jurisdiction), leave **Region** as `auto`, and fill in the bucket and the token's keys. The same Cloudflare account can host the [relay](#self-hosting-the-relay).

</details>

## Sync

### Storage

| Backend | Fields | Notes |
| --- | --- | --- |
| S3-compatible | Endpoint, region, bucket, prefix, access key, optional path-style URLs | Required to own a shared folder. |
| WebDAV | Base URL, path, username, password | |
| Google Drive | Folder name, auth server URL | Needs your own [relay](#self-hosting-the-relay) for the sign-in. Best effort: Drive has no conditional writes, so two devices writing the same new object at once can leave two files with one name. |

### Encryption

- **Cache passphrase between launches** keeps it on the device, so you are not asked at every start. **MDSync: Forget cached passphrase** clears it.
- **Rotate passphrase** re-wraps the vault's data key under a new passphrase. Notes are not re-encrypted, so it is instant. Every device has to switch to the new passphrase afterwards.

### Source control view

The panel has four tabs: **Changes**, **History**, **Timeline** and **Deleted**.

**Changes** lists local changes, remote changes and conflicts, with a path filter. Open any file for a side-by-side diff (combined on narrow screens or on request). In a text file you can revert a single local change or accept a single remote one, then apply your choices; leaving the file before you apply them asks first. The search icon on each pane (in the toolbar when combined), or Ctrl/Cmd+F, toggles a find bar over the text of a diff or merge, folded lines included, with match case, whole word and regular expressions; in a merge's result it also replaces. Ctrl/Cmd+Alt+G goes to a line. The tab's menu copies the file's path or the whole text of either side. Binary files show the size change instead, with **Show differences anyway** where the file can be read as text.

<details open>
<summary>Demo</summary>

![Changes tab: diffs of a local and a remote change, list layouts, filter, push and pull](docs/demos/changes.webp)

</details>

### Automatic sync

With everything here off, sync is manual: after startup MDSync only compares, so the file tree, the status bar and **Changes** show what waits, and nothing moves until you push or pull. It skips that compare when it would have to ask for your passphrase.

Under **Automatic sync** in **Settings → MDSync → Sync** you can turn on:

- **Autosync**: compare, pull and push after startup and then at the **Interval** you choose.
- **Push after changes settle**: push once the vault has been quiet for a set delay. It never pulls, so conflicts and incoming changes wait for you.
- **Slow files**: drawings and canvases save every few seconds while you work. A push after changes leaves them until you pause, leave the file or 10 minutes pass, so your notes still go out on time. A push by hand sends them at once.
- **Push after successful pull**.

### Conflicts

A conflict is a file changed both here and on the remote. For each one you can **Keep local**, **Accept remote**, **Keep both versions** (the remote copy lands next to yours as `todo (conflict from Phone 2026-07-05).md`) or **Merge…**. A file added on both devices with different contents has no earlier version to merge from, nor has a binary file: **Compare…** shows the two side by side to keep one, or both. While a conflict is open, nothing else in the vault (or in that shared folder) pushes or pulls.

**Merge…** opens a three-way editor: your version, the result and the remote version side by side. Changes that do not overlap are merged up front, and you review and save. Autosync merges such conflicts in notes (`.md`) on its own, and in Obsidian's and plugins' settings when each device changed different settings. It leaves the rest to you, plugin code and other JSON included: a merge by lines can break them. In a JSON file written by Obsidian or a plugin, keys that only moved show no change, and a result that is not valid JSON is not saved. Unsaved merge edits come back when you close the tab and open **Merge…** again, as long as neither version changed.

From the keyboard, **Take local in merge**, **Take remote in merge**, **Take both in merge, local first**, **Go to next merge conflict** and **Save merge result** act on the change at the cursor; give them hotkeys in **Settings → Hotkeys**.

<details open>
<summary>Demo</summary>

![A note edited on two devices, resolved in the three-way merge editor](docs/demos/merge.webp)

</details>

### Change marks in the editor

The gutter marks lines added, changed or removed since the last sync. Click a mark to see the old text and revert that change.

<details>
<summary>Demo</summary>

![Marks appear while typing; one change is reverted from its popup, another pushed alone](docs/demos/marks.webp)

</details>

### Locked notes

**MDSync: Protect with password** in a note's menu encrypts that note with a password of its own. It becomes a `.mdlock` file, which looks the same on every device, in your storage and in history: encrypted. Opening it asks for the password, then it edits like any other note. It locks again when you close it, select the lock in its header, or leave it alone for 5 minutes. The same menu changes or removes the password.

- A forgotten password cannot be recovered: MDSync stores it nowhere.
- Versions from before stay readable in [history](#history) and in Obsidian's File recovery, and links you shared keep working. **New locked note** creates a note that was never readable.
- The file name and attached files stay readable. Search, tags and links in the graph do not see the text, and live editing and share links are not available for the note.
- While a note is open, other plugins can read it, as they can read any open note.

### Ignore rules

Both sources use gitignore syntax:

- `syncignore.md` in the vault root syncs like a normal note, so every device follows it. A shared folder has its own in its root.
- **Device-local exclusions → Patterns** applies to this device only.

```gitignore
drafts/
*.tmp
README.md
```

Ignoring never deletes anything: a matching file stops syncing, and copies on the remote and other devices stay. To remove a file everywhere, delete it first and then ignore it.

**Ignore symlinks** (on by default, desktop only) skips symbolic links and Windows junctions, which Obsidian shows as ordinary folders. **Max file size** (25 MB by default) skips anything larger. A file of 256 KB or more is stored in parts: editing it uploads only the parts that changed, and a pull downloads only the parts the copy on disk lacks.

### Obsidian settings sync

Under **Obsidian configuration scope** you choose what else to sync: core settings, hotkeys, the list of enabled plugins, plugins, CSS snippets and themes. Every category is off by default and chosen per device. **Plugins** syncs each plugin's settings by default; choose **Code** to sync the plugins themselves (install and update everywhere) or **All** for the rest of their folders too, such as caches. **Per plugin** sets a level for single plugins on this device, and one set that way syncs even while **Plugins** is off. After a sync brings plugin code or the enabled list from another device, restart Obsidian to load it. Turning one off deletes nothing. **Clear on remote** removes a category from the remote without touching local files. MDSync's own plugin folder never syncs.

## History

Every push records what it changed (history is on for a new install; turn it off with **Keep history** in **Settings → MDSync → History**). History keeps every push for an hour, then fewer as they age: one per 10 minutes, hour, day and then week. **Keep history for** (3 months by default) sets how long versions stay; past it only how busy each day was remains. Pinned versions are kept until you unpin them. Every device thins the same history, so the shortest choice among your devices applies.

The **History** page in **Settings → MDSync** draws pushes per day across your devices as a calendar, with the steps a version goes through as it ages. Select a day to open it in the Timeline. Changes to Obsidian's configuration folder are not kept in history. Restoring changes only this device, and a restored file stays out of automatic pushes until you edit, push or pull it.

### File history

The **History** tab lists the open file's past versions, grouped by age and dated by the push that saved them. Each group says how often versions are kept in it. Click one to diff it against the current file, or use its menu to restore it, compare it with the version before, or pin it under a name. Pinned versions sit under their own heading. A restore always shows what it will change first.

<details>
<summary>Demo</summary>

![A note's versions over a few days: a diff, compare with the previous one, a named pin, a restore](docs/demos/history.webp)

</details>

### Timeline

The **Timeline** tab lists every push to the vault, grouped by age, with the files each one changed. Pushes from one device that come close together form a session. The **Activity** card at the top shows pushes per day as a calendar: select a day to see only that day, or filter by path or folder. From any push you can compare a file with its current version, see what the push changed, or put the whole vault back to that point. Before the vault is restored, MDSync lists the files it will move to the trash and the ones it will write, and nothing is pushed until you say so.

<details>
<summary>Demo</summary>

![Every push of the vault, one push's changes, the whole vault put back to an older push](docs/demos/timeline.webp)

</details>

### Deleted files

The **Deleted** tab (or **MDSync: Restore deleted files**) lists files gone from the vault that history still holds: when each went, its size, which device removed it and until when history keeps it. Filter by path or folder. **Restore** puts a file back where it was, **Restore to…** somewhere else, and you can tick several files and restore them together. Pin a version to keep a deleted file for good.

<details>
<summary>Demo</summary>

![Deleted files history still holds: a preview, a restore in place and a restore to another path](docs/demos/deleted.webp)

</details>

## Real time

These features run through the [relay](#self-hosting-the-relay). Turn them on with **Real-time sync** and **Live editing**. If the relay is down, devices fall back to periodic sync.

### Live editing

A note open on two devices edits together, keystroke by keystroke, with the other person's cursor. It works between your own devices and with the people in a shared folder. Excalidraw drawings sync the same way (Excalidraw plugin 2.x).

- **Show who typed what** tints text by the person who typed it.
- If someone deletes a note you have open, MDSync asks whether to delete it here too or bring it back everywhere.

<details open>
<summary>Demos</summary>

**Two people in one note**: typing at once, cursors with names, text tinted by author, then one push and one pull.

![Two people type into one note at once](docs/demos/live.webp)

**Excalidraw**: two people draw on one canvas, each seeing the other's pointer and shapes.

![Two people draw on one Excalidraw canvas](docs/demos/drawing.webp)

</details>

### Presence

The note header shows who else has the note open, as coloured initials. Click one, or **Follow** in the shared folder's window, to follow that person: your tab opens the notes they open and keeps their cursor in view, with a banner to stop. The file explorer colours changed files with a mark for each (a dot for your changes, an arrow for ones to pull, an alert for conflicts), shows headcounts on shared folders and a dot on files others changed that you have not opened yet. On desktop, one status bar item shows where sync stands and the relay state; select it for a menu with Push, Pull and Compare, and each relay with the folders it carries over its one connection. Select a shared folder there to open its window.

Turn off **Show my open note to others** to stay online without showing where you are.

<details>
<summary>Demos</summary>

**Who is where**: people in the explorer and the note header, and a dot on what someone else changed.

![Who is in which note, and a dot on what someone else changed](docs/demos/presence.webp)

**Following**: one person follows another from note to note, their view going where the other types.

![Following another person from note to note](docs/demos/follow.webp)

</details>

### Shared folders

Share a folder from its menu in the file explorer. Owning a share needs S3-compatible storage.

1. **Invite** gives you an `obsidian://mdsync-share` link and a password. Send them separately.
2. The other person opens the link (or pastes it in **Accept an invite**), enters the password and picks an empty folder. They need no storage of their own and never see your credentials.

A **read-only** invite pulls changes but can never push. From the share's window you can see who is in it, revoke a person, pause the share on this device or on all your devices, and stop sharing. When a share ends, its files stay and sync with your vault again. Renaming a shared folder renames it on your other devices too.

<details open>
<summary>Demos</summary>

**Invite**: share a folder from the explorer, send the link and password, the guest joins it.

![Sharing a folder and joining it](docs/demos/share.webp)

**Read-only invite**: the lock, the owner's edits arriving live, a note deleted elsewhere, revoking access.

![A read-only invite, from joining to revoking](docs/demos/readonly.webp)

</details>

### Share links

Publish one note as a link anyone can open in a browser with nothing installed, from its menu in the file explorer (**MDSync: Share link**) or with **Share this note as a link**.

<details open>
<summary>Demo</summary>

![A note shared as a link with a passphrase, read in a browser, then stopped](docs/demos/links.webp)

</details>

- **Expires** (5 minutes to 30 days, an exact date, or never), **Views** and an optional **passphrase** limit who can read it and for how long. Once the time or the views run out, the relay erases the note.
- The note is drawn as Obsidian's reading view draws it, then encrypted on your device.
- The page has an outline, folding headings, copyable code, wide text and **Copy as Markdown**. A reader can tick **Remember on this browser** at the passphrase prompt to skip it next time on that browser.
- Left out: properties, comments, links to other notes (their text stays) and embedded notes. Vault images are embedded and shrunk; **Include images** turns that off. The window lists what was left out before you create the link.
- **Manage share links**, on any of your devices, shows the views left. From there you can copy a link, **Update** it to the note as it is now (the link stays the same) or stop it at once. A globe in the file tree and in the note's header marks a shared note; a dot means it changed since.

A link is a copy: later edits do not reach it until you update it. Anyone who has the link (and the passphrase) can read the note and pass it on.

## Device transfer

**Settings → MDSync → Connection → Export setup** creates an encrypted link and QR code with your main sync settings, storage credentials included. It leaves out the cached passphrase and display preferences. The link is encrypted with your passphrase, so the new device needs the same passphrase and confirms the import before anything is applied.

<details open>
<summary>Demo</summary>

![Export a setup QR on one device and scan it into the import prompt of another](docs/demos/transfer.webp)

</details>

## Commands

<details>
<summary>All commands</summary>

- **Set up sync**: open the setup wizard.
- **Compare with remote**: refresh sync status and open the source control view.
- **Refresh sync status**: compare only.
- **Push all local changes** / **Pull all remote changes**.
- **Open source control**.
- **Open diff for active file**.
- **Show file history**.
- **Restore deleted files**.
- **Verify remote integrity**: check that every object the remote file list names exists.
- **Deep-clean orphaned objects**: delete remote objects nothing references.
- **Reset remote storage**: delete the remote file list, file contents, history and pins, then show local files as new. The key and salt stay, so your passphrase keeps working.
- **Forget cached passphrase**.
- **Manage sharing**: the sharing window of the open file's shared folder.
- **Accept shared folder invite**.
- **Protect this note with a password** / **New locked note**.
- **Share this note as a link** / **Update share links of this note** / **Manage share links**.
- **Show relay status**: relay state per space and who is in shared notes.
- **Show live menu of this note**.
- **Toggle authors in live notes**.
- **Rebuild live note**: restart the open live note's room from its current text, dropping its edit history.

</details>

## Privacy and network

MDSync has no telemetry. It connects only to:

- **Your storage** (S3 endpoint, WebDAV server or the Google Drive API), which gets encrypted files and the encrypted file list.
- **Your relay**, if you set one up. It is a Cloudflare Worker you deploy to your own account.
- **The Cloudflare API** (`api.cloudflare.com`), only when the setup wizard deploys the relay or creates R2 storage for you. The token you paste can edit Workers, KV and R2 on that account. If the account has no workers.dev address yet, the wizard registers a random one.
- **GitHub** (`raw.githubusercontent.com`), only when you open **Show me how** in the setup wizard, to play a short clip of creating the Cloudflare token.

You need an account with your storage provider. The relay needs a Cloudflare account, and Google Drive needs your own Google Cloud OAuth client.

Storage credentials, share keys, share links, the relay secret and the Cloudflare token are stored in the plugin's `data.json` on each device, encrypted with a key kept in Obsidian's keychain for that vault, outside the vault folder. A copy of the vault (a backup, git, a cloud folder) carries none of them; on a copied or moved vault, import a [setup link](#device-transfer) from another device. Diagnostics logs stay on the device and never sync.

**The Cloudflare token.** The wizard keeps it on the device where you paste it, to update the relay later, and never syncs or exports it. The R2 storage the wizard creates uses S3 keys derived from this token, so they can read and write every R2 bucket on the account, including buckets MDSync did not create. Deleting the token in Cloudflare stops sync. For keys limited to one bucket, set up R2 by hand as the manual setup under [Quick start](#quick-start) describes.

**What the relay sees.** It never sees file contents, file names or keys: live edits and presence travel encrypted under each space's key. It does see a hash of your storage identity, a device id per connection, and when each sync and note switch happens. For a shared folder with participants, it keeps your S3 access key in its storage to sign requests for them, plus the names you invited people by. With Google Drive, it exchanges your sign-in for tokens and sees your Drive refresh token.

**Share links.** Creating one sends a rendered copy of that note to your relay, encrypted on your device. The relay stores the ciphertext, a fingerprint of the passphrase check, the view limit and the expiry, and counts views. It never sees the key (it stays in the part of the link after `#`, which browsers never send), the passphrase, or the text. The page a recipient opens is served by your relay and decrypts in their browser. Your other devices get the links, with their keys, through your storage, encrypted with the vault key.

<details>
<summary>What MDSync writes to your storage</summary>

```text
<prefix>/manifest.json.enc        encrypted file list
<prefix>/history/...              encrypted change records, one per push, thinned over time
<prefix>/salt.bin
<prefix>/keys.json                vault key wrapped by your passphrase
<prefix>/objects/<sha256>         encrypted file contents
<prefix>/recipes/<sha256>         how a big file is put together from its parts
<prefix>/chunks/<id>              encrypted parts of big files
<prefix>/pins/<id>.json.enc       full file list of a pinned version
<prefix>/spaces/<id>.json.enc     shared folder records
<prefix>/links/<id>.json.enc      share links, with their keys
<prefix>/shares/<id>/...          each shared folder's own storage
```

</details>

## Self-hosting the relay

The relay is `packages/relay`: one Cloudflare Worker that handles instant sync, live editing, invites to shared folders, share links and the Google Drive sign-in. It fits in the Workers free tier.

**From MDSync (recommended).** Select **Deploy relay** in **Settings → MDSync → Connection → Relay server**, or **Deploy to my Cloudflare** in the setup wizard, and paste a Cloudflare API token. MDSync uploads the relay and connects to it. When a new MDSync version brings a newer relay, the same button reads **Update relay**.

**From GitHub Actions.**

1. Fork this repository.
2. In **Settings → MDSync → Connection → Relay server**, select **Generate**. The secret is copied to your clipboard.
3. In your fork, under **Settings → Secrets and variables → Actions**, add `CLOUDFLARE_API_TOKEN` (the *Edit Cloudflare Workers* template is enough), `CLOUDFLARE_ACCOUNT_ID` and `RELAY_SECRET`.
4. Run the **Deploy Relay** workflow. The run summary shows the worker URL.
5. Paste the URL into **Relay URL** and select **Test**.

<details>
<summary>Google Drive sign-in</summary>

1. In Google Cloud, create an OAuth client of type *Web application* with the redirect URI `https://<your-relay>/auth`, and enable the Google Drive API.
2. Add `GDRIVE_CLIENT_ID` and `GDRIVE_CLIENT_SECRET` as secrets: on a relay deployed from MDSync, in the Cloudflare dashboard under the worker's **Settings → Variables and Secrets** (updates from MDSync keep them); on a fork, to its repository secrets, then run **Deploy Relay** again.
3. In MDSync, set **Auth server URL** to your relay URL and select **Log in**.

While the OAuth consent screen is in testing mode, Google expires refresh tokens after 7 days. Publish it to stay signed in.

</details>

## Roadmap

What comes next, in this order:

1. **Bigger files.** Files are stored in parts already, but each one is still read whole into memory, so anything over **Max file size** (25 MB by default) is skipped. Large files will stream part by part, so videos and big PDFs go through without holding the whole file in memory.
2. **Canvas sync.** Obsidian Canvas boards merge card by card and edit live, as Excalidraw drawings do.
3. **Relay on your own server.** The relay will run outside Cloudflare too, for when the Workers free tier runs short, and as a home for features that need more than it gives.

## Development

```bash
pnpm install
pnpm dev        # watch build
pnpm build
pnpm lint
pnpm typecheck
pnpm test
```

The plugin lives in `packages/plugin`, the relay in `packages/relay`, the page share links open in `packages/viewer` (built into the relay's static assets), and the format both share in `packages/protocol`. The demos in this README are recorded from real Obsidian windows by `tools/demo` on the [`demo/harness`](https://github.com/k1tbyte/mdsync/tree/demo/harness/tools/demo) branch.

## License

[MIT](LICENSE)
