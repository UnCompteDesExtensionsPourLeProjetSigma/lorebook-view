// SPDX-License-Identifier: MIT
// The view: a book picker in the top bar, the open book's entries on the left, the entry form
// on the right. The split is draggable and remembered per user. On a phone the two panes are
// one screen each, with a back button. It paints from the store's draft and writes every
// keystroke back into it; the store owns the save.

import { entryUid, sortedEntries } from './store.js';
import { badgesHtml, bookNoteHtml, entryEditorHtml, entryTitle, keysPreview, readField } from './editor.js';

const ROW_CHUNK = 200;
const LIST_W_DEFAULT = 300;
const LIST_W_MIN = 200;
const LIST_W_MAX = 620;
const EDITOR_W_MIN = 380;
const RESIZE_STEP = 16;

const shellHtml = () => `
<div class="lbv" data-pane="list">
    <div class="lbv-bar">
        <button class="lbv-back" data-act="back" title="Back" aria-label="Back" hidden><i class="fa-solid fa-arrow-left"></i></button>
        <div class="lbv-picker" data-role="picker">
            <button class="lbv-picker-btn" data-act="toggle-picker" aria-haspopup="listbox" aria-expanded="false">
                <i class="fa-solid fa-book-atlas lbv-picker-icon" aria-hidden="true"></i>
                <span class="lbv-picker-name" data-role="picker-name">Select a lorebook</span>
                <span class="lbv-picker-meta" data-role="picker-meta"></span>
                <span class="lbv-dot" data-role="dirty-dot" hidden></span>
                <i class="fa-solid fa-chevron-down lbv-picker-caret" aria-hidden="true"></i>
            </button>
            <div class="lbv-picker-pop" data-role="picker-pop" hidden>
                <input class="cl-input" type="search" data-role="book-search" placeholder="Search lorebooks..." autocomplete="off" role="combobox" aria-expanded="true" aria-controls="lbv-book-list" aria-autocomplete="list" aria-label="Lorebooks">
                <div class="lbv-picker-list" data-role="books" id="lbv-book-list" role="listbox" aria-label="Lorebooks"></div>
                <div class="lbv-picker-foot">
                    <button class="lbv-menu-item" data-act="new"><i class="fa-solid fa-plus"></i> New lorebook…</button>
                    <button class="lbv-menu-item" data-act="import"><i class="fa-solid fa-file-import"></i> Import…</button>
                </div>
            </div>
        </div>
        <div class="lbv-bar-actions">
            <button class="cl-btn cl-btn-sm" data-act="save" disabled>Saved</button>
            <button class="cl-btn cl-btn-sm" data-act="revert" disabled>Revert</button>
            <button class="cl-btn cl-btn-sm lbv-icon" data-act="menu" aria-label="More actions" aria-haspopup="true"><i class="fa-solid fa-ellipsis"></i></button>
            <div class="lbv-menu" data-role="menu" hidden>
                <button class="lbv-menu-item" data-act="new"><i class="fa-solid fa-plus"></i> New lorebook…</button>
                <button class="lbv-menu-item" data-act="import"><i class="fa-solid fa-file-import"></i> Import…</button>
                <button class="lbv-menu-item" data-act="open-manager"><i class="fa-solid fa-up-right-from-square"></i> Open full manager</button>
                <button class="lbv-menu-item" data-act="rename-book"><i class="fa-solid fa-pen"></i> Rename…</button>
                <button class="lbv-menu-item" data-act="duplicate-book"><i class="fa-solid fa-copy"></i> Duplicate</button>
                <button class="lbv-menu-item" data-act="export-book"><i class="fa-solid fa-file-export"></i> Export</button>
                <button class="lbv-menu-item" data-act="open-usage"><i class="fa-solid fa-link"></i> Usage</button>
                <button class="lbv-menu-item danger" data-act="delete-book"><i class="fa-solid fa-trash-can"></i> Delete lorebook</button>
            </div>
        </div>
    </div>
    <div class="lbv-banner" data-role="banner" hidden></div>
    <div class="lbv-body" data-role="body">
        <section class="lbv-list">
            <div class="lbv-list-head">
                <input class="cl-input" type="search" data-role="entry-search" placeholder="Filter entries..." autocomplete="off">
                <button class="cl-btn cl-btn-sm cl-btn-primary" data-act="add-entry" title="Add entry"><i class="fa-solid fa-plus"></i> Add</button>
            </div>
            <div class="lbv-rows" data-role="rows"></div>
        </section>
        <div class="lbv-gutter" data-role="gutter" role="separator" aria-orientation="vertical" aria-label="Resize the entry list" tabindex="0"></div>
        <section class="lbv-edit">
            <div class="lbv-edit-scroll" data-role="editor"></div>
        </section>
    </div>
    <input type="file" data-role="import-input" accept=".json,application/json" multiple hidden>
</div>`;

/** The app's own filename rules, so a name typed here is the name the server stores. */
function sanitizeName(name) {
    let text = `${(name ?? '').trim()}.json`
        .replace(/[\/\?<>\\:\*\|"]/g, '')
        .replace(/[\x00-\x1f\x80-\x9f]/g, '')
        .replace(/^\.+$/, '')
        .replace(/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i, '')
        .replace(/[\. ]+$/, '');
    if (text.length > 255) text = text.slice(0, 255);
    return text.replace(/\.json$/, '');
}

const isPhone = () => document.documentElement.classList.contains('cl-mobile');

export function mountView(el, { api, store, ctx }) {
    el.classList.add('lbv-host');
    el.innerHTML = shellHtml();

    const esc = api.esc;
    const root = el.querySelector('.lbv');
    const refs = {
        back: el.querySelector('[data-act="back"]'),
        pickerBtn: el.querySelector('[data-act="toggle-picker"]'),
        pickerPop: el.querySelector('[data-role="picker-pop"]'),
        pickerName: el.querySelector('[data-role="picker-name"]'),
        pickerMeta: el.querySelector('[data-role="picker-meta"]'),
        bookSearch: el.querySelector('[data-role="book-search"]'),
        books: el.querySelector('[data-role="books"]'),
        dot: el.querySelector('[data-role="dirty-dot"]'),
        save: el.querySelector('[data-act="save"]'),
        revert: el.querySelector('[data-act="revert"]'),
        menu: el.querySelector('[data-role="menu"]'),
        banner: el.querySelector('[data-role="banner"]'),
        body: el.querySelector('[data-role="body"]'),
        rows: el.querySelector('[data-role="rows"]'),
        editor: el.querySelector('[data-role="editor"]'),
        gutter: el.querySelector('[data-role="gutter"]'),
        importInput: el.querySelector('[data-role="import-input"]'),
    };

    const ui = {
        bookFilter: '',
        entryFilter: '',
        selectedUid: null,
        pane: 'list',
        rowLimit: ROW_CHUNK,
        menuOpen: false,
        pickerOpen: false,
        pickerIndex: 0,
        pickerRows: [],
        showUsage: null,
    };

    let subscribed = false;
    let onLorebook = null;
    let onLibrary = null;
    let rowsRaf = 0;

    // ---- store -> DOM ----------------------------------------------------

    const offStore = store.subscribe((why) => {
        if (why === 'shelf') { renderPicker(); updateChrome(); }
        else if (why === 'book') { renderPicker(); renderBook(); renderBanner(); }
        else if (why === 'remote') { renderBanner(); updateChrome(); }
        else if (why === 'saving') updateChrome();
    });

    function renderAll() {
        renderPicker();
        renderBook();
        renderBanner();
        updateChrome();
    }

    function renderPicker() {
        const st = store.state;
        if (st.shelfState === 'loading' || st.shelfState === 'unread') {
            ui.pickerRows = [];
            refs.books.innerHTML = '<p class="lbv-note">Reading the shelf...</p>';
            refs.bookSearch.removeAttribute('aria-activedescendant');
            return;
        }
        if (st.shelfState === 'failed') {
            ui.pickerRows = [];
            refs.books.innerHTML = '<div class="lbv-note"><p>Could not read the shelf.</p><button class="cl-btn cl-btn-sm" data-act="retry-shelf">Retry</button></div>';
            refs.bookSearch.removeAttribute('aria-activedescendant');
            return;
        }
        const query = ui.bookFilter.trim().toLowerCase();
        const rows = st.shelf
            .filter((book) => !query || String(book.name).toLowerCase().includes(query))
            .sort((a, b) => String(a.name).localeCompare(String(b.name)));
        ui.pickerRows = rows.map((book) => String(book.name));
        if (ui.pickerIndex >= rows.length) ui.pickerIndex = Math.max(0, rows.length - 1);
        if (!rows.length) {
            refs.books.innerHTML = `<p class="lbv-note">${st.shelf.length ? 'No lorebook matches that search.' : 'No lorebooks yet.'}</p>`;
            refs.bookSearch.removeAttribute('aria-activedescendant');
            return;
        }
        refs.books.innerHTML = rows.map((book, index) => {
            const active = st.open?.name === book.name;
            const count = Number(book.entryCount) || 0;
            return `<button class="lbv-pick${active ? ' active' : ''}${index === ui.pickerIndex ? ' hl' : ''}" role="option" id="lbv-pick-${index}" data-book="${esc(book.name)}" aria-selected="${active ? 'true' : 'false'}" tabindex="-1">
                <span class="lbv-pick-name">${esc(book.name)}</span>
                <span class="lbv-pick-count">${count} ${count === 1 ? 'entry' : 'entries'}</span>
            </button>`;
        }).join('');
        if (ui.pickerOpen) {
            refs.bookSearch.setAttribute('aria-activedescendant', `lbv-pick-${ui.pickerIndex}`);
            refs.books.querySelector('.lbv-pick.hl')?.scrollIntoView({ block: 'nearest' });
        } else {
            refs.bookSearch.removeAttribute('aria-activedescendant');
        }
    }

    function renderBook() {
        renderRows();
        renderEditorPane();
        updateChrome();
    }

    function renderRows() {
        const open = store.state.open;
        if (!open) {
            refs.rows.innerHTML = '<div class="lbv-note"><p>No lorebook open.</p><button class="cl-btn cl-btn-sm cl-btn-primary" data-act="open-picker">Choose a lorebook</button></div>';
            return;
        }
        if (store.state.loadingBook) {
            refs.rows.innerHTML = `<p class="lbv-note">Reading "${esc(open.name)}"...</p>`;
            return;
        }
        if (open.missing) {
            refs.rows.innerHTML = '<div class="lbv-note"><p>This lorebook no longer exists.</p><button class="cl-btn cl-btn-sm" data-act="open-picker">Pick another</button></div>';
            return;
        }
        if (open.loadError) {
            refs.rows.innerHTML = `<div class="lbv-note"><p>${esc(open.loadError)}</p><button class="cl-btn cl-btn-sm" data-act="retry-book">Retry</button></div>`;
            return;
        }
        if (!open.draft) {
            refs.rows.innerHTML = '<p class="lbv-note">Reading...</p>';
            return;
        }

        const all = sortedEntries(open.draft);
        const query = ui.entryFilter.trim().toLowerCase();
        const hay = (entry) => `${entry.comment || ''} ${Array.isArray(entry.key) ? entry.key.join(' ') : ''} ${Array.isArray(entry.keysecondary) ? entry.keysecondary.join(' ') : ''} ${entry.content || ''}`.toLowerCase();
        const matches = query ? all.filter((entry) => hay(entry).includes(query)) : all;

        if (!all.length) {
            refs.rows.innerHTML = '<div class="lbv-note"><p>This book has no entries.</p><button class="cl-btn cl-btn-sm cl-btn-primary" data-act="add-entry">Add the first</button></div>';
            return;
        }
        if (!matches.length) {
            refs.rows.innerHTML = '<p class="lbv-note">No entry matches that filter.</p>';
            return;
        }

        const shown = matches.slice(0, ui.rowLimit);
        const left = matches.length - shown.length;
        refs.rows.innerHTML = shown.map(rowHtml).join('')
            + (left > 0 ? `<button class="cl-btn cl-btn-sm lbv-more" data-act="show-more">Show ${Math.min(left, ROW_CHUNK)} more (${left} left)</button>` : '');
    }

    function rowHtml(entry) {
        const uid = entryUid(entry);
        return `<button class="lbv-row${ui.selectedUid === uid ? ' active' : ''}${entry.disable ? ' off' : ''}" data-uid="${uid}">
            <span class="lbv-row-main">
                <span class="lbv-row-title">${esc(entryTitle(entry))}</span>
                <span class="lbv-row-keys">${esc(keysPreview(entry))}</span>
            </span>
            <span class="lbv-row-tags">${badgesHtml(entry)}</span>
        </button>`;
    }

    function renderEditorPane() {
        const open = store.state.open;
        if (!open) {
            refs.editor.innerHTML = '<div class="lbv-note"><p>Pick a lorebook from the bar above to start.</p></div>';
            return;
        }
        if (open.missing) {
            refs.editor.innerHTML = '<div class="lbv-note"><p>This lorebook no longer exists.</p></div>';
            return;
        }
        if (!open.draft) {
            refs.editor.innerHTML = open.loadError
                ? `<div class="lbv-note"><p>${esc(open.loadError)}</p><button class="cl-btn cl-btn-sm" data-act="retry-book">Retry</button></div>`
                : '';
            return;
        }
        if (ui.showUsage) {
            refs.editor.innerHTML = usageHtml(ui.showUsage.usage, ui.showUsage.name);
            return;
        }
        const entry = ui.selectedUid != null ? open.draft.entries[String(ui.selectedUid)] : null;
        refs.editor.innerHTML = entry
            ? entryEditorHtml(entry)
            : bookNoteHtml(open.draft, open.name, Object.keys(open.draft.entries).length);
    }

    function renderBanner() {
        const open = store.state.open;
        if (!open?.remoteChanged) {
            refs.banner.hidden = true;
            refs.banner.innerHTML = '';
            return;
        }
        refs.banner.hidden = false;
        refs.banner.innerHTML = `<span>This lorebook changed on disk.</span>
            <button class="cl-btn cl-btn-sm" data-act="reload-open">Reload from disk</button>
            <button class="cl-btn cl-btn-sm" data-act="dismiss-remote">Dismiss</button>`;
    }

    function usageHtml(usage, name) {
        const chars = usage.chars || [];
        const chats = usage.chats || [];
        const personas = usage.personas || [];
        const isGlobal = usage.global;
        const parts = [];
        if (chars.length) parts.push(`<span class="lbv-usage-count">${chars.length} character${chars.length === 1 ? '' : 's'}</span>`);
        if (chats.length) parts.push(`<span class="lbv-usage-count">${chats.length} chat${chats.length === 1 ? '' : 's'}</span>`);
        if (personas.length) parts.push(`<span class="lbv-usage-count">${personas.length} persona${personas.length === 1 ? '' : 's'}</span>`);
        if (isGlobal) parts.push(`<span class="lbv-usage-count">Global</span>`);
        return `
        <div class="lbv-usage">
            <div class="lbv-usage-head">
                <h2 class="lbv-booknote-title">${esc(name)}</h2>
                <button class="cl-btn cl-btn-sm" data-act="close-usage"><i class="fa-solid fa-xmark"></i> Close</button>
            </div>
            <div class="lbv-usage-summary">
                ${parts.length ? parts.join(' + ') : '<span class="lbv-hint">Not linked anywhere</span>'}
            </div>
            ${chars.length ? `
            <div class="lbv-usage-section">
                <h3>Characters (${chars.length})</h3>
                <div class="lbv-usage-chips">${chars.map(c => `<span class="lbv-usage-chip">${esc(c.name)}</span>`).join('')}</div>
            </div>` : ''}
            ${chats.length ? `
            <div class="lbv-usage-section">
                <h3>Chats (${chats.length})</h3>
                <div class="lbv-usage-chips">${chats.map(c => `<span class="lbv-usage-chip">${esc(c.name || c.charName || 'Unnamed')}</span>`).join('')}</div>
            </div>` : ''}
            ${personas.length ? `
            <div class="lbv-usage-section">
                <h3>Personas (${personas.length})</h3>
                <div class="lbv-usage-chips">${personas.map(p => `<span class="lbv-usage-chip">${esc(p.name)}</span>`).join('')}</div>
            </div>` : ''}
        </div>`;
    }

    function toggleAdvanced(btn) {
        const body = btn.nextElementSibling;
        const isOpen = !body.hidden;
        body.hidden = isOpen;
        btn.setAttribute('aria-expanded', String(!isOpen));
        btn.querySelector('i').className = isOpen ? 'fa-solid fa-chevron-right' : 'fa-solid fa-chevron-down';
    }

    function updateChrome() {
        const open = store.state.open;
        const dirty = !!open?.dirty;
        const saving = !!store.state.saving;
        refs.save.disabled = !dirty || saving;
        refs.save.textContent = saving ? 'Saving...' : dirty ? 'Save *' : 'Saved';
        refs.revert.disabled = !dirty || saving;
        refs.dot.hidden = !dirty;
        refs.pickerName.textContent = open ? open.name : 'Select a lorebook';
        refs.pickerName.classList.toggle('muted', !open);
        const count = open?.draft ? Object.keys(open.draft.entries).length : null;
        refs.pickerMeta.textContent = count == null ? '' : `${count} ${count === 1 ? 'entry' : 'entries'}`;
        refs.pickerBtn.setAttribute('aria-expanded', String(ui.pickerOpen));
        refs.pickerPop.hidden = !ui.pickerOpen;
        refs.menu.hidden = !ui.menuOpen;
        refs.back.hidden = ui.pane !== 'editor';
        root.dataset.pane = ui.pane;
    }

    // ---- picker ----------------------------------------------------------

    function openPicker() {
        ui.menuOpen = false;
        ui.pickerOpen = true;
        ui.bookFilter = '';
        refs.bookSearch.value = '';
        const st = store.state;
        const names = st.shelf.map((book) => String(book.name)).sort((a, b) => a.localeCompare(b));
        const at = st.open ? names.indexOf(st.open.name) : -1;
        ui.pickerIndex = at >= 0 ? at : 0;
        renderPicker();
        updateChrome();
        refs.bookSearch.focus();
        refs.bookSearch.select?.();
        if (st.shelfState === 'unread' || st.shelfState === 'failed') void store.loadShelf();
    }

    function closePicker() {
        if (!ui.pickerOpen) return;
        ui.pickerOpen = false;
        ui.bookFilter = '';
        ui.pickerIndex = 0;
        refs.bookSearch.value = '';
        updateChrome();
    }

    function togglePicker() {
        if (ui.pickerOpen) closePicker();
        else openPicker();
    }

    // ---- actions ---------------------------------------------------------

    const currentEntry = () => {
        const open = store.state.open;
        if (!open?.draft || ui.selectedUid == null) return null;
        return open.draft.entries[String(ui.selectedUid)] || null;
    };

    async function selectBook(name, { force = false } = {}) {
        closePicker();
        const open = store.state.open;
        if (open?.name === name) {
            ui.pane = 'list';
            updateChrome();
            return;
        }
        if (!force && open?.dirty) {
            const go = await api.confirm({
                title: 'Discard unsaved changes?',
                message: `You have unsaved edits to "${open.name}". Discard them?`,
                confirmLabel: 'Discard',
                cancelLabel: 'Cancel',
                danger: true,
            });
            if (!go) return;
        }
        ui.selectedUid = null;
        ui.entryFilter = '';
        ui.rowLimit = ROW_CHUNK;
        const search = el.querySelector('[data-role="entry-search"]');
        if (search) search.value = '';
        ui.pane = 'list';
        await store.openBook(name);
    }

    function selectEntry(uid) {
        ui.selectedUid = uid;
        ui.pane = 'editor';
        renderRows();
        renderEditorPane();
        updateChrome();
    }

    function back() {
        if (ui.pane !== 'editor') return;
        ui.pane = 'list';
        updateChrome();
    }

    async function newBook() {
        closePicker();
        const raw = await api.confirm({
            title: 'New lorebook',
            message: 'Name the lorebook. The name is also its file name.',
            input: { value: '', placeholder: 'Lorebook name' },
            confirmLabel: 'Create',
            cancelLabel: 'Cancel',
        });
        if (typeof raw !== 'string') return;
        const name = sanitizeName(raw);
        if (!name) {
            api.toast('That name has no usable filename characters.', 'warning');
            return;
        }
        if (store.state.shelf.some((book) => String(book.name).toLowerCase() === name.toLowerCase())) {
            api.toast('A lorebook with that name already exists.', 'warning');
            return;
        }
        const open = store.state.open;
        if (open?.dirty) {
            const go = await api.confirm({
                title: 'Discard unsaved changes?',
                message: `You have unsaved edits to "${open.name}". Discard them?`,
                confirmLabel: 'Discard',
                cancelLabel: 'Cancel',
                danger: true,
            });
            if (!go) return;
        }
        if (!(await store.createBook(name))) return;
        await selectBook(name, { force: true });
    }

    async function deleteBook() {
        const open = store.state.open;
        if (!open) return;
        const count = open.draft ? Object.keys(open.draft.entries).length : 0;
        const go = await api.confirm({
            title: 'Delete this lorebook?',
            message: `"${open.name}" and its ${count} ${count === 1 ? 'entry' : 'entries'} will be deleted, and every character, chat and persona link to it removed. This cannot be undone.`,
            confirmLabel: 'Delete',
            cancelLabel: 'Cancel',
            danger: true,
        });
        if (!go) return;
        if (!(await store.deleteBook(open.name))) return;
        ui.selectedUid = null;
        ui.pane = 'list';
        renderAll();
    }

    async function deleteEntry() {
        const open = store.state.open;
        const uid = ui.selectedUid;
        const entry = open?.draft?.entries?.[String(uid)];
        if (!entry) return;
        const go = await api.confirm({
            title: 'Delete this entry?',
            message: `"${entryTitle(entry)}" will be removed from "${open.name}". The change is written when you save.`,
            confirmLabel: 'Delete',
            cancelLabel: 'Cancel',
            danger: true,
        });
        if (!go) return;
        const order = sortedEntries(open.draft).map(entryUid);
        const at = order.indexOf(uid);
        store.removeEntry(uid);
        ui.selectedUid = order[at + 1] ?? order[at - 1] ?? null;
        ui.pane = ui.selectedUid == null ? 'list' : 'editor';
        renderBook();
    }

    function setState(state) {
        const entry = currentEntry();
        if (!entry) return;
        entry.constant = state === 'constant';
        entry.vectorized = state === 'vectorized';
        store.markDirty();
        renderEditorPane();
        refreshRow(ui.selectedUid);
    }

    async function openManager() {
        const open = store.state.open;
        if (open?.dirty) {
            const go = await api.confirm({
                title: 'Save before opening the full manager?',
                message: 'The full manager reads the file on disk. Save your changes here first, or cancel to keep editing.',
                confirmLabel: 'Save & Open',
                cancelLabel: 'Cancel',
            });
            if (!go) return;
            if (!(await store.save())) return;
        }
        try {
            await api.openManager(open ? { name: open.name } : {});
        } catch (error) {
            api.toast(`Could not open the manager: ${error?.message || 'unknown error'}`, 'error');
        }
    }

    async function runAction(name, target) {
        switch (name) {
            case 'back': return back();
            case 'save': void store.save(); return;
            case 'revert': void store.revert(); return;
            case 'toggle-picker': return togglePicker();
            case 'open-picker': return openPicker();
            case 'menu': ui.menuOpen = !ui.menuOpen; updateChrome(); return;
            case 'open-manager': ui.menuOpen = false; updateChrome(); return openManager();
            case 'delete-book': ui.menuOpen = false; updateChrome(); return deleteBook();
            case 'rename-book': ui.menuOpen = false; updateChrome(); return renameBook();
            case 'duplicate-book': ui.menuOpen = false; updateChrome(); return duplicateBook();
            case 'export-book': ui.menuOpen = false; updateChrome(); return exportBook();
            case 'open-usage': ui.menuOpen = false; updateChrome(); return openUsage();
            case 'close-usage': ui.showUsage = null; renderEditorPane(); return;
            case 'new': ui.menuOpen = false; updateChrome(); return newBook();
            case 'import': ui.menuOpen = false; updateChrome(); closePicker(); refs.importInput.click(); return;
            case 'retry-shelf': void store.loadShelf(); return;
            case 'retry-book':
            case 'reload-open': return void store.reloadOpen();
            case 'dismiss-remote':
                if (store.state.open) {
                    store.state.open.remoteChanged = false;
                    renderBanner();
                }
                return;
            case 'add-entry': {
                const uid = store.addEntry();
                if (uid != null) selectEntry(uid);
                return;
            }
            case 'duplicate-entry': {
                const uid = store.duplicateEntry(ui.selectedUid);
                if (uid != null) selectEntry(uid);
                return;
            }
            case 'delete-entry': return deleteEntry();
            case 'set-state': return setState(target.dataset.state);
            case 'toggle-advanced': return toggleAdvanced(target);
            case 'show-more': ui.rowLimit += ROW_CHUNK; renderRows(); return;
            default: return;
        }
    }

    async function renameBook() {
        const open = store.state.open;
        if (!open) return;
        const raw = await api.confirm({
            title: 'Rename lorebook',
            message: 'Enter the new name. This renames the file and updates all links.',
            input: { value: open.name, placeholder: 'New name' },
            confirmLabel: 'Rename',
            cancelLabel: 'Cancel',
        });
        if (typeof raw !== 'string') return;
        const name = sanitizeName(raw);
        if (!name || name === open.name) return;
        if (store.state.shelf.some((book) => String(book.name).toLowerCase() === name.toLowerCase())) {
            api.toast('A lorebook with that name already exists.', 'warning');
            return;
        }
        if (open.dirty) {
            const go = await api.confirm({
                title: 'Save before renaming?',
                message: 'The rename moves the file. Save your changes first, or cancel to keep editing.',
                confirmLabel: 'Save & Rename',
                cancelLabel: 'Cancel',
            });
            if (!go) return;
            if (!(await store.save())) return;
        }
        if (!(await store.renameBook(open.name, name))) return;
        await store.reloadOpen();
        api.toast(`Renamed to "${name}".`, 'success');
    }

    async function duplicateBook() {
        const open = store.state.open;
        if (!open) return;
        if (open.dirty) {
            const go = await api.confirm({
                title: 'Save before duplicating?',
                message: 'The duplicate copies the saved file. Save your changes first, or cancel to keep editing.',
                confirmLabel: 'Save & Duplicate',
                cancelLabel: 'Cancel',
            });
            if (!go) return;
            if (!(await store.save())) return;
        }
        const newName = await store.duplicateBook(open.name);
        if (!newName) return;
        await selectBook(newName, { force: true });
        api.toast(`Duplicated as "${newName}".`, 'success');
    }

    async function exportBook() {
        const open = store.state.open;
        if (!open) return;
        if (!(await store.exportBook(open.name))) return;
        api.toast(`Exported "${open.name}".json`, 'success');
    }

    async function openUsage() {
        const open = store.state.open;
        if (!open) return;
        const usage = await store.fetchUsage(open.name);
        if (!usage) {
            api.toast('Could not read usage info.', 'error');
            return;
        }
        ui.showUsage = { name: open.name, usage };
        renderEditorPane();
    }

    function setState(state) {
        switch (name) {
            case 'back': return back();
            case 'save': void store.save(); return;
            case 'revert': void store.revert(); return;
            case 'toggle-picker': return togglePicker();
            case 'open-picker': return openPicker();
            case 'menu': ui.menuOpen = !ui.menuOpen; updateChrome(); return;
            case 'open-manager': ui.menuOpen = false; updateChrome(); return openManager();
            case 'delete-book': ui.menuOpen = false; updateChrome(); return deleteBook();
            case 'rename-book': ui.menuOpen = false; updateChrome(); return renameBook();
            case 'duplicate-book': ui.menuOpen = false; updateChrome(); return duplicateBook();
            case 'export-book': ui.menuOpen = false; updateChrome(); return exportBook();
            case 'open-usage': ui.menuOpen = false; updateChrome(); return openUsage();
            case 'close-usage': ui.showUsage = null; renderEditorPane(); return;
            case 'new': ui.menuOpen = false; updateChrome(); return newBook();
            case 'import': ui.menuOpen = false; updateChrome(); closePicker(); refs.importInput.click(); return;
            case 'retry-shelf': void store.loadShelf(); return;
            case 'retry-book':
            case 'reload-open': return void store.reloadOpen();
            case 'dismiss-remote':
                if (store.state.open) {
                    store.state.open.remoteChanged = false;
                    renderBanner();
                }
                return;
            case 'add-entry': {
                const uid = store.addEntry();
                if (uid != null) selectEntry(uid);
                return;
            }
            case 'duplicate-entry': {
                const uid = store.duplicateEntry(ui.selectedUid);
                if (uid != null) selectEntry(uid);
                return;
            }
            case 'delete-entry': return deleteEntry();
            case 'set-state': return setState(target.dataset.state);
            case 'toggle-advanced': return toggleAdvanced(target);
            case 'show-more': ui.rowLimit += ROW_CHUNK; renderRows(); return;
            default: return;
        }
    }

    // ---- fields ----------------------------------------------------------

    function applyEntryField(input) {
        const entry = currentEntry();
        if (!entry) return;
        const { field, value } = readField(input);
        entry[field] = value;
        store.markDirty();
        refreshRow(ui.selectedUid);
        if (field === 'comment') {
            const heading = refs.editor.querySelector('.lbv-editor-title');
            if (heading) heading.textContent = entryTitle(entry);
        }
    }

    function applyBookField(input) {
        const open = store.state.open;
        if (!open?.draft) return;
        const field = input.dataset.bookField;
        if (input.value.trim()) open.draft[field] = input.value;
        else delete open.draft[field];
        store.markDirty();
    }

    function refreshRow(uid) {
        const row = refs.rows.querySelector(`[data-uid="${uid}"]`);
        const entry = store.state.open?.draft?.entries?.[String(uid)];
        if (!row || !entry) return;
        const title = row.querySelector('.lbv-row-title');
        const keys = row.querySelector('.lbv-row-keys');
        const tags = row.querySelector('.lbv-row-tags');
        if (title) title.textContent = entryTitle(entry);
        if (keys) keys.textContent = keysPreview(entry);
        if (tags) tags.innerHTML = badgesHtml(entry);
    }

    function scheduleRows() {
        if (rowsRaf) return;
        rowsRaf = requestAnimationFrame(() => {
            rowsRaf = 0;
            renderRows();
        });
    }

    // ---- split -----------------------------------------------------------

    let prefWidth = LIST_W_DEFAULT;
    let storageDoc = null;
    let persistTimer = 0;
    let drag = null;

    function maxListWidth() {
        const bodyW = refs.body.clientWidth || 0;
        if (!bodyW) return LIST_W_MAX;
        return Math.max(LIST_W_MIN, Math.min(LIST_W_MAX, bodyW - EDITOR_W_MIN));
    }

    function applyListWidth() {
        const max = maxListWidth();
        const width = Math.round(Math.min(Math.max(prefWidth, LIST_W_MIN), max));
        root.style.setProperty('--lbv-list-w', `${width}px`);
        refs.gutter.setAttribute('aria-valuemin', String(LIST_W_MIN));
        refs.gutter.setAttribute('aria-valuemax', String(max));
        refs.gutter.setAttribute('aria-valuenow', String(width));
    }

    function setPrefWidth(px) {
        prefWidth = Math.min(Math.max(Math.round(px), LIST_W_MIN), LIST_W_MAX);
        applyListWidth();
    }

    async function loadPrefs() {
        try {
            const doc = await ctx.storage.load();
            if (doc && typeof doc === 'object') {
                storageDoc = doc;
                const saved = Number(doc.listWidth);
                if (Number.isFinite(saved) && saved > 0) prefWidth = saved;
            }
        } catch { /* prefs are optional; the default width stands */ }
        applyListWidth();
    }

    function persistPrefs() {
        if (persistTimer) clearTimeout(persistTimer);
        persistTimer = setTimeout(() => {
            persistTimer = 0;
            if (!storageDoc) storageDoc = {};
            storageDoc.listWidth = prefWidth;
            Promise.resolve(ctx.storage.save(storageDoc)).catch(() => {});
        }, 250);
    }

    function onGutterPointerDown(event) {
        if (isPhone() || (event.button != null && event.button > 0)) return;
        drag = { id: event.pointerId, left: refs.body.getBoundingClientRect().left };
        refs.gutter.classList.add('dragging');
        document.body.classList.add('lbv-resizing');
        window.addEventListener('pointermove', onGutterPointerMove);
        window.addEventListener('pointerup', onGutterPointerUp);
        window.addEventListener('pointercancel', onGutterPointerUp);
        event.preventDefault();
    }

    function onGutterPointerMove(event) {
        if (!drag || event.pointerId !== drag.id) return;
        setPrefWidth(event.clientX - drag.left);
    }

    function onGutterPointerUp(event) {
        if (!drag || (event.pointerId != null && event.pointerId !== drag.id)) return;
        stopDrag();
        persistPrefs();
    }

    function stopDrag() {
        if (!drag) return;
        drag = null;
        refs.gutter.classList.remove('dragging');
        document.body.classList.remove('lbv-resizing');
        window.removeEventListener('pointermove', onGutterPointerMove);
        window.removeEventListener('pointerup', onGutterPointerUp);
        window.removeEventListener('pointercancel', onGutterPointerUp);
    }

    function onGutterDoubleClick() {
        if (isPhone()) return;
        setPrefWidth(LIST_W_DEFAULT);
        persistPrefs();
    }

    function onGutterKeyDown(event) {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            setPrefWidth(prefWidth + (event.key === 'ArrowRight' ? RESIZE_STEP : -RESIZE_STEP));
            persistPrefs();
        } else if (event.key === 'Home') {
            event.preventDefault();
            setPrefWidth(LIST_W_MIN);
            persistPrefs();
        } else if (event.key === 'End') {
            event.preventDefault();
            setPrefWidth(maxListWidth());
            persistPrefs();
        }
    }

    const onWindowResize = () => applyListWidth();

    // ---- events ----------------------------------------------------------

    function onClick(event) {
        const pick = event.target.closest('[data-book]');
        if (pick) { void selectBook(pick.dataset.book); return; }

        const row = event.target.closest('.lbv-row[data-uid]');
        if (row) { selectEntry(Number(row.dataset.uid)); return; }

        // pill remove button
        const pillRemove = event.target.closest('.lbv-pill-remove');
        if (pillRemove) {
            const pillField = pillRemove.closest('[data-pill-field]');
            if (pillField) {
                const field = pillField.dataset.pillField;
                const value = pillRemove.dataset.value;
                const entry = currentEntry();
                if (entry) {
                    const parts = field.split('.');
                    let obj = entry;
                    for (let i = 0; i < parts.length - 1; i++) {
                        if (!obj[parts[i]]) { obj = null; break; }
                        obj = obj[parts[i]];
                    }
                    if (obj) {
                        obj[parts[parts.length - 1]] = (obj[parts[parts.length - 1]] || []).filter(v => v !== value);
                        store.markDirty();
                        renderEditorPane();
                        refreshRow(ui.selectedUid);
                    }
                }
            }
            return;
        }

        const action = event.target.closest('[data-act]');
        if (action) void runAction(action.dataset.act, action);
    }

    function onInput(event) {
        const target = event.target;
        if (target.matches('select, [type="checkbox"], [type="file"]')) return;
        const role = target.dataset.role;
        if (role === 'book-search') {
            ui.bookFilter = target.value;
            ui.pickerIndex = 0;
            renderPicker();
            return;
        }
        if (role === 'entry-search') {
            ui.entryFilter = target.value;
            ui.rowLimit = ROW_CHUNK;
            scheduleRows();
            return;
        }
        if (target.dataset.bookField) { applyBookField(target); return; }
        if (target.dataset.field) applyEntryField(target);
    }

    function onChange(event) {
        const target = event.target;
        if (target.dataset.role === 'import-input') {
            const files = [...target.files];
            target.value = '';
            void importFiles(files);
            return;
        }
        if (target.dataset.bookField) { applyBookField(target); return; }
        if (!target.dataset.field) return;
        applyEntryField(target);
        if (target.dataset.field === 'position') renderEditorPane();
    }

    function onKeyDown(event) {
        if (event.key === 'Escape') {
            if (ui.pickerOpen) {
                closePicker();
                return;
            }
            if (ui.menuOpen) {
                ui.menuOpen = false;
                updateChrome();
                return;
            }
            if (ui.showUsage) {
                ui.showUsage = null;
                renderEditorPane();
                return;
            }
            if (isPhone()) back();
            return;
        }
        if (ui.pickerOpen && event.target === refs.bookSearch) {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                if (!ui.pickerRows.length) return;
                const delta = event.key === 'ArrowDown' ? 1 : -1;
                ui.pickerIndex = (ui.pickerIndex + delta + ui.pickerRows.length) % ui.pickerRows.length;
                renderPicker();
                return;
            }
            if (event.key === 'Enter') {
                event.preventDefault();
                const name = ui.pickerRows[ui.pickerIndex];
                if (name) void selectBook(name);
                return;
            }
        }
        // pill input: Enter to add a new pill
        if (event.key === 'Enter' && event.target.matches('.lbv-pill-input')) {
            event.preventDefault();
            const input = event.target;
            const value = input.value.trim();
            if (!value) return;
            const pillField = input.closest('[data-pill-field]');
            if (!pillField) return;
            const field = pillField.dataset.pillField;
            const entry = currentEntry();
            if (!entry) return;
            // Add the pill via the field setter
            const pills = Array.from(pillField.querySelectorAll('.lbv-pill')).map(p => p.dataset.value);
            if (!pills.includes(value)) {
                pills.push(value);
                // Set the nested field (e.g., 'key', 'keysecondary', 'characterFilter.names')
                const parts = field.split('.');
                let obj = entry;
                for (let i = 0; i < parts.length - 1; i++) {
                    if (!obj[parts[i]]) obj[parts[i]] = {};
                    obj = obj[parts[i]];
                }
                obj[parts[parts.length - 1]] = pills;
                store.markDirty();
                renderEditorPane();
                refreshRow(ui.selectedUid);
            }
            input.value = '';
            return;
        }
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            if (store.state.open?.dirty) {
                event.preventDefault();
                void store.save();
            }
        }
    }

    function onDocumentClick(event) {
        if (!(event.target instanceof Element)) return;
        // the click that opened the picker from the list pane must not immediately close it
        const opener = event.target.closest('[data-act="open-picker"]');
        if (ui.pickerOpen && !opener && !event.target.closest('.lbv-picker')) closePicker();
        if (ui.menuOpen && !event.target.closest('.lbv-bar-actions')) {
            ui.menuOpen = false;
            updateChrome();
        }
    }

    // ---- import ----------------------------------------------------------

    function toWorldData(raw) {
        if (Array.isArray(raw)) return { entries: fromEntryArray(raw) };
        if (!raw || typeof raw !== 'object') return null;
        // a character card carries its book under data.character_book; a world file carries it at the top
        const card = raw.data && typeof raw.data === 'object' ? raw.data : null;
        const book = raw.character_book || (card && card.character_book) || raw;
        const entries = book.entries ?? raw.entries;
        if (Array.isArray(entries)) return { ...metaOf(book), entries: fromEntryArray(entries) };
        if (entries && typeof entries === 'object') return { ...metaOf(book), entries };
        return null;
    }

    function metaOf(book) {
        const { entries, character_book, ...meta } = book;
        return meta;
    }

    function fromEntryArray(list) {
        const out = {};
        list.forEach((raw, index) => {
            if (!raw || typeof raw !== 'object') return;
            const uid = Number.isFinite(Number(raw.uid)) ? Number(raw.uid) : index;
            const keys = Array.isArray(raw.key) ? raw.key : Array.isArray(raw.keys) ? raw.keys : [];
            const secondary = Array.isArray(raw.keysecondary) ? raw.keysecondary : Array.isArray(raw.secondary_keys) ? raw.secondary_keys : [];
            const entry = {
                ...raw,
                uid,
                key: keys.map(String),
                keysecondary: secondary.map(String),
                comment: String(raw.comment ?? raw.name ?? ''),
                content: String(raw.content ?? ''),
                constant: raw.constant === true,
                disable: raw.disable != null ? !!raw.disable : raw.enabled === false,
                order: Number(raw.order ?? raw.insertion_order ?? 100),
                position: normalizePosition(raw.position),
                selective: !!raw.selective,
                displayIndex: Number(raw.displayIndex ?? raw.display_index ?? index),
            };
            delete entry.keys;
            delete entry.secondary_keys;
            delete entry.name;
            delete entry.insertion_order;
            delete entry.display_index;
            delete entry.enabled;
            out[String(uid)] = entry;
        });
        return out;
    }

    function normalizePosition(value) {
        if (typeof value === 'number' && Number.isFinite(value)) return value;
        const text = String(value ?? '').toLowerCase();
        if (text === 'before_char') return 0;
        if (text === 'after_char') return 1;
        const number = Number(value);
        return Number.isFinite(number) ? number : 0;
    }

    async function importFiles(files) {
        for (const file of files) {
            let raw;
            try {
                raw = JSON.parse(await file.text());
            } catch {
                api.toast(`${file.name}: not a JSON file.`, 'error');
                continue;
            }
            const book = toWorldData(raw);
            if (!book) {
                api.toast(`${file.name}: not a lorebook.`, 'warning');
                continue;
            }
            const base = sanitizeName(file.name.replace(/\.json$/i, '')) || 'Imported Lorebook';
            let name = base;
            let made = await api.createBook(name, book);
            for (let n = 2; made === 'exists' && n <= 50; n++) {
                name = `${base} (${n})`;
                made = await api.createBook(name, book);
            }
            if (made !== 'created') {
                api.toast(`${file.name}: could not be imported.`, 'error');
                continue;
            }
            api.toast(`Imported "${name}".`, 'success');
        }
        await store.loadShelf();
    }

    // ---- lifecycle -------------------------------------------------------

    function subscribe() {
        if (subscribed) return;
        subscribed = true;
        onLorebook = (payload) => store.handleChange(payload);
        onLibrary = () => void store.loadShelf();
        ctx.events.on('lorebook.changed', onLorebook);
        ctx.events.on('library.changed', onLibrary);
    }

    function unsubscribe() {
        if (!subscribed) return;
        subscribed = false;
        ctx.events.off('lorebook.changed', onLorebook);
        ctx.events.off('library.changed', onLibrary);
        onLorebook = onLibrary = null;
    }

    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    root.addEventListener('change', onChange);
    root.addEventListener('keydown', onKeyDown);
    refs.gutter.addEventListener('pointerdown', onGutterPointerDown);
    refs.gutter.addEventListener('dblclick', onGutterDoubleClick);
    refs.gutter.addEventListener('keydown', onGutterKeyDown);
    window.addEventListener('resize', onWindowResize);
    document.addEventListener('click', onDocumentClick);
    void loadPrefs();

    return {
        enter() {
            subscribe();
            if (store.state.shelfState === 'unread' || store.state.shelfState === 'failed') void store.loadShelf();
            if (store.state.open && !store.state.open.dirty && !store.state.open.missing) void store.reloadOpen();
            applyListWidth();
            renderAll();
        },
        leave() {
            unsubscribe();
            closePicker();
            if (ui.menuOpen) {
                ui.menuOpen = false;
                updateChrome();
            }
        },
        async refresh() {
            await store.loadShelf();
            if (store.state.open && !store.state.open.dirty && !store.state.open.missing) await store.reloadOpen();
        },
        dispose() {
            unsubscribe();
            offStore();
            stopDrag();
            if (persistTimer) clearTimeout(persistTimer);
            root.removeEventListener('click', onClick);
            root.removeEventListener('input', onInput);
            root.removeEventListener('change', onChange);
            root.removeEventListener('keydown', onKeyDown);
            refs.gutter.removeEventListener('pointerdown', onGutterPointerDown);
            refs.gutter.removeEventListener('dblclick', onGutterDoubleClick);
            refs.gutter.removeEventListener('keydown', onGutterKeyDown);
            window.removeEventListener('resize', onWindowResize);
            document.removeEventListener('click', onDocumentClick);
            if (rowsRaf) cancelAnimationFrame(rowsRaf);
        },
    };
}
