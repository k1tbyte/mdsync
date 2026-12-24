---
paths:
  - 'packages/plugin/src/features/**/ui/**'
  - 'packages/plugin/src/features/{diff,source-control,explorer,status,note-header,editor-signs,setup,settings}/**'
  - 'packages/plugin/src/core/ui/**'
  - 'packages/plugin/src/**/*.css'
---

# UI

Paths are relative to `packages/plugin/src/`. Stylesheet order, tokens and row metrics: the structure rule.

## Reuse `core/ui` (`@/core/ui`) before building

| Need | Use |
|---|---|
| a message | `notifyInfo`, `notifyError`, `notifyAction` (one button, for what a background task cannot open a modal for), `reportError`, `runWithNotice`, `attempt`, `tapTooltip` (`core/ui/notices.ts`); copying, `copyText` (`core/ui/controls/copyable.ts`). Never `new Notice` |
| a window | `renderModalHead` + `modalSection`, `modalCard`, `modalHint`, `modalWarning`, `modalFooter` (`core/ui/modal-frame.ts`): icon tile (red `tone: "danger"` for a destructive question), footer buttons, bottom sheet on a phone (`asDrawer`). The setup wizard keeps its own layout and is a sheet too (`asDrawer`, its sticky footer flush with the safe area) |
| a question | `openConfirmModal`, `openChoiceModal` (`warning` above the text; `typed` holds the destructive choice until a word is typed), `openPromptModal`, `askPassphrase`, `askNewPassphrase`; a custom modal that returns a value uses `openPromiseModal` |
| icon button, labeled button | `appendIconButton`, `appendLabeledButton` |
| clickable non-button | `makeActivatable` (role, tabindex, Enter and Space) |
| one choice of a few | `renderSegments` (native radios, locks while saving) |
| inline state, warning | `callout`, `alertLine`, `copyable`, `renderPath`, `slideWhenCut` / `measureSlide` (cut paths slide) |
| redraw keeping focus | `renderKeepingFocus`, `focusKey`, `onEnter`, `onLongPress` |
| an element's size | `observeResize`: the observer of the element's own window (settings and popouts are windows of their own), rebuilt when Obsidian moves the tab. Never `new ResizeObserver` |
| wizard-only parts | `choiceCard`, `actionRow`, `busyButton` (error line and accent button of a `runAction` step), `busyLine`, `renderTokenForm` (`features/setup/`) |

When one falls short, extend it in `core/ui` instead of writing a second.

## Copy

- Sentence case for headings, buttons and titles. Short, action-oriented imperatives, no jargon, consistent words across windows (the code says `spaces`, the UI says shared folders).
- **Bold** for literal UI labels, "select" for interactions, arrow notation for navigation: **Settings → Community plugins**.
- A destructive or irreversible action says what it deletes and what it keeps, and is confirmation-gated.
- A guard on a feature says why and what to do (needs a relay, read-only, paused), never a bare disabled control.

## Tooltips

- Never set `title`: Obsidian renders its own tooltip from `aria-label`, so both would overlap. `aria-label` (or `setTooltip` on a component) is the only source, worded as one since it is also the accessible name.
- `appendIconButton` and `makeActivatable` set `aria-label`; pass the text, do not add the attribute after. A button with visible text needs none (`appendLabeledButton`).
- On a phone a mark with a tooltip shows it as a notice on tap (`tapTooltip`: file tree marks, activity calendar days).

## Style

- Change states use one palette per theme, not the theme's accents: `--mdsync-added`, `--mdsync-modified`, `--mdsync-deleted` (`-rgb` for tints) in `core/ui/styles/tokens.css`, for letters, chips, size deltas, explorer marks, editor change bars and diff lines. Conflicts, warnings, errors and success stay on theme colours.
- Obsidian variables and tokens first: colors `--color-*`, `--text-*`, `--background-*`; spacing, radii and fonts from Obsidian's scales. A fixed colour is only a fallback inside `var(--color-x, #hex)`, one fixed on-color text (`features/presence/ui/presence.css`), or the change-state palette.
- Class names start `mdsync-`. Obsidian's own classes (`.modal`, `.nav-file-title`, `.cm-line`) appear only as the target of an override.
- A changed file shows its change by colour and a mark (dot, arrow or warning sign); `showChangeMarks` turns only the mark off, the name keeps the colour.

## Phone

- Check `Platform.isPhone` in script, `body.is-phone` / `body.is-tablet` in css. Touch targets are at least `--mdsync-touch`; the pass is `core/ui/styles/mobile.css`, other phone rules sit beside their component. The activity calendar (`features/sync/ui/history/activity-calendar.ts`) is the one exception: larger cells on a phone, and a tap shows the day as a notice.
- A view that renders differently on a phone redraws when the class changes: `redrawOnPhoneChange`.
- Windows rise as a bottom sheet (`mdsync-drawer`); while a field is typed in, the sheet scrolls whole (`is-typing`), the keyboard leaves little room.
- A row keeps one fixed height on a phone: the size goes under the name, the menu shows the whole path, a cut path shows its end.
- Obsidian 1.16 draws its header buttons, navigation bar and sidebar view switcher natively over the page (`body.has-native-chrome`, on by default), whether or not our view shows its header. Nothing tappable of ours goes into the `.view-header` row or the bottom without `--mdsync-bottom-clearance` (`core/ui/styles/tokens.css`), the one source of what covers a view's bottom; lists and bars run under those controls and pad by it. The diff puts its title into `.view-header-title` and its buttons below.
- With it the sidebar is a window of its own: use `el.doc` / `el.win`, listen on the view's own container, never on `document`. Its menus are native and show an item's text alone.
- Bottom bars of source control hide on the way down a list (`tuckBarsOnScroll`, `features/source-control/tuck-bars.ts`).
- `pnpm e2e:phone` checks reach under stand-ins for the native controls; a new bar or header button joins its selectors.
- A phone has no hover: what lives only behind a pointer or a hover also gets a command (`show-live-status`, `show-note-live-menu` in `app/commands.ts`).
- A source-control leaf waits in the right sidebar on mobile (`keepInRightSidebar`, after onload: a reload gets its leaves back only then). Its back arrow closes the drawer and keeps the leaf.
