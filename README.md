# Lorebook View

A Project Σ extension that puts lorebook management in a top-level view of its own, beside
Characters, Chats and Online.

This is the scratch copy used during development. It sits in the extensions directory
(`CL_EXTENSIONS_DIR`, the folder that also holds `library-stats`, `evolutia` and
`sigma-lan-sync`), so the server picks it up on its next start.

## What this build covers

Phases 1–2 of the plan, plus the phone layout:

- **Book picker**: a searchable dropdown in the top bar (type to filter, arrows/Enter to pick,
  entry counts, dirty dot). New (native worlds, character books, and ST entry arrays), Import,
  Open full manager, Rename, Duplicate, Export, Usage and Delete live in the `⋯` menu; the
  picker's footer also offers New/Import.
- **Entries**: narrow left column with filter, add, duplicate, delete, and status/disabled
  badges.
- **Editor**: wide right column — all entry fields:
  - Basics: title, content, primary/secondary keywords (as pills), logic, status
    (normal / constant / vectorized), position, depth/role at `@ Depth`, outlet name,
    insertion order, trigger %, enabled.
  - **Advanced (collapsible)**: recursion (exclude/prevent, delay), inclusion group
    (label, weight, scoring, override), scan overrides (depth, case-sensitive, whole words),
    timed effects (sticky, cooldown, delay), generation types (trigger checkboxes),
    character filter (names/tags + exclude), additional matching sources
    (persona/character description, personality, note, scenario, creator notes),
    misc (ignore budget, automation ID).
- **Split**: drag the divider between the columns to resize; double-click resets it to 300px,
  arrow keys nudge it, and the width is remembered per user.
- **Save**: whole-document save with a divergence check, revert, and a banner when the file
  changes on disk while the draft is dirty.
- **Book ops**: Rename, Duplicate, Export (from the `⋯` menu).
- **Usage panel**: shows which characters, chats, global, and personas link to this book.
- **Phone**: book picker in the bar, then entry list → editor, one pane at a time, with a back
  button and the dirty guard on every transition.

## Loading it

1. Restart the server so it scans the extensions directory.
2. Settings → Extensions → **Lorebook View** → switch it on.
3. A **Lorebooks** button appears in the view toggle, after Online.

If the server keeps its own extensions directory, point `CL_EXTENSIONS_DIR` at this folder's
parent, or copy `lorebook-view/` into `extensions/installed/` and restart.

## Files

| File | Job |
| --- | --- |
| `manifest.json` | id, lazy `shell.view` declaration, client and style entries |
| `client/index.js` | the entry: contributes the view and wires its lifecycle |
| `client/api.js` | the only place that calls `ctx.CoreAPI` |
| `client/store.js` | shelf, draft, baseline, dirty, save/conflict, change feed |
| `client/view.js` | shell, book picker, entry list, editor pane, splitter, mobile panes |
| `client/editor.js` | the entry form and field coercion |
| `client/constants.js` | entry defaults and option lists |
| `client/style.css` | layout, tokens, phone rules |

## Doors used

- `ctx.ui.contribute('shell.view', …)`
- `ctx.commands.run('lorebook.open', …)`
- `ctx.events.on('lorebook.changed' | 'library.changed', …)`
- `ctx.storage.load/save` for the remembered column width
- `ctx.CoreAPI.listWorldInfoFiles / getWorldInfoData / saveWorldInfoData /
  createWorldInfoData / deleteWorldInfo / apiRequest / readAnswer / showConfirm /
  showToast / escapeHtml / downloadBlobAsFile`
- `POST /worlds/{name}/rename` for renaming a book
- `GET /worlds/{name}/usage` for the usage panel

No app file is edited and no app DOM is moved. The view styles its own host container with
`.lbv-host:not(.hidden)` and writes its own `lbv-*` classes; it never touches the manager's
`lb-*` internals.
