// SPDX-License-Identifier: MIT
// The shelf and the one open book: its draft, its baseline on disk, the dirty flag, the save
// with its divergence check, and what the change feed says. No DOM in here.

import { newEntry } from './constants.js';

/** Key-order-insensitive JSON: the server recomposes {...meta, entries}, so a plain stringify reads a rewrite as changed. */
export function stableStringify(value) {
    if (value && typeof value === 'object') {
        if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
        let body = '';
        for (const key of Object.keys(value).sort()) body += `${body ? ',' : ''}${JSON.stringify(key)}:${stableStringify(value[key])}`;
        return `{${body}}`;
    }
    const text = JSON.stringify(value);
    return text === undefined ? 'null' : text;
}

export const clone = (value) => (typeof structuredClone === 'function'
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value)));

/** Entries keyed by string uid, each with a numeric uid and displayIndex. */
function normalizeBook(data) {
    const doc = data && typeof data === 'object' ? clone(data) : {};
    if (!doc.entries || typeof doc.entries !== 'object' || Array.isArray(doc.entries)) doc.entries = {};
    for (const key of Object.keys(doc.entries)) {
        const entry = doc.entries[key];
        if (!entry || typeof entry !== 'object') { delete doc.entries[key]; continue; }
        if (!Number.isFinite(Number(entry.uid))) entry.uid = Number(key);
        if (!Number.isFinite(Number(entry.displayIndex))) entry.displayIndex = Number(entry.order) || 0;
    }
    return doc;
}

export const entryUid = (entry) => Number(entry?.uid);

/** The list's order: displayIndex, then insertion order, then uid. */
export function sortedEntries(draft) {
    if (!draft?.entries) return [];
    return Object.values(draft.entries)
        .filter((entry) => entry && typeof entry === 'object')
        .sort((a, b) => (Number(a.displayIndex) || 0) - (Number(b.displayIndex) || 0)
            || (Number(a.order) || 0) - (Number(b.order) || 0)
            || entryUid(a) - entryUid(b));
}

/** The save-time derivations the app's manager also applies: secondary keys imply selective; a title implies a memo. */
export function deriveEntry(entry) {
    if (!entry || typeof entry !== 'object') return;
    if (Array.isArray(entry.keysecondary) && entry.keysecondary.length) entry.selective = true;
    entry.addMemo = !!String(entry.comment || '').trim();
}

export function createStore(api) {
    const state = {
        shelf: [],
        shelfState: 'unread', // 'unread' | 'loading' | 'read' | 'failed'
        open: null,           // { name, draft, baseline, dirty, remoteChanged, missing, loadError, selfSaving }
        loadingBook: false,
        saving: false,
    };

    const subs = new Set();
    const notify = (why = 'book') => { for (const fn of subs) fn(why); };
    let openToken = 0;

    const store = {
        state,

        subscribe(fn) {
            subs.add(fn);
            return () => subs.delete(fn);
        },

        notify,

        async loadShelf() {
            state.shelfState = 'loading';
            notify('shelf');
            try {
                const rows = await api.listBooks();
                if (rows == null) {
                    state.shelfState = 'failed';
                    state.shelf = [];
                } else {
                    state.shelf = rows;
                    state.shelfState = 'read';
                }
            } catch {
                state.shelfState = 'failed';
                state.shelf = [];
            }
            notify('shelf');
        },

        async openBook(name) {
            const token = ++openToken;
            state.loadingBook = true;
            state.open = {
                name, draft: null, baseline: '', dirty: false,
                remoteChanged: false, missing: false, loadError: null, selfSaving: false,
            };
            notify('book');
            try {
                const data = await api.readBook(name);
                if (token !== openToken || state.open?.name !== name) return;
                if (!data) {
                    state.open.missing = true;
                } else {
                    state.open.draft = normalizeBook(data);
                    state.open.baseline = stableStringify(state.open.draft);
                }
            } catch (error) {
                if (token !== openToken) return;
                state.open.loadError = error?.message || 'The lorebook could not be read.';
            } finally {
                if (token === openToken) {
                    state.loadingBook = false;
                    notify('book');
                }
            }
        },

        async reloadOpen() {
            const open = state.open;
            if (!open?.name) return;
            const name = open.name;
            try {
                const data = await api.readBook(name);
                if (state.open !== open) return;
                if (!data) {
                    open.missing = true;
                    open.draft = null;
                    notify('book');
                    return;
                }
                open.draft = normalizeBook(data);
                open.baseline = stableStringify(open.draft);
                open.dirty = false;
                open.remoteChanged = false;
                open.missing = false;
                open.loadError = null;
                notify('book');
            } catch (error) {
                open.loadError = error?.message || 'The lorebook could not be read.';
                notify('book');
            }
        },

        closeBook() {
            openToken++;
            state.open = null;
            notify('book');
        },

        markDirty() {
            if (!state.open) return;
            state.open.dirty = true;
            notify('saving');
        },

        async save() {
            const open = state.open;
            if (!open?.draft || state.saving) return false;
            state.saving = true;
            notify('saving');
            try {
                let fresh = null;
                let unreadable = false;
                try {
                    fresh = await api.readBook(open.name);
                } catch {
                    unreadable = true;
                }

                if (unreadable) {
                    const go = await api.confirm({
                        title: 'Lorebook could not be read',
                        message: `"${open.name}" could not be read from the server, so changes made elsewhere cannot be checked. Save anyway?`,
                        confirmLabel: 'Save Anyway',
                        cancelLabel: 'Cancel',
                        danger: true,
                    });
                    if (!go) return false;
                } else if (fresh == null) {
                    const go = await api.confirm({
                        title: 'Lorebook no longer exists',
                        message: `"${open.name}" was deleted on the server. Save anyway to recreate it?`,
                        confirmLabel: 'Recreate',
                        cancelLabel: 'Cancel',
                        danger: true,
                    });
                    if (!go) return false;
                } else if (stableStringify(fresh) !== open.baseline) {
                    const go = await api.confirm({
                        title: 'Lorebook changed on disk',
                        message: `"${open.name}" was changed outside this view. Overwrite those changes?`,
                        confirmLabel: 'Overwrite',
                        cancelLabel: 'Cancel',
                        danger: true,
                    });
                    if (!go) return false;
                }

                for (const entry of Object.values(open.draft.entries)) deriveEntry(entry);

                open.selfSaving = true;
                let ok = false;
                try {
                    ok = await api.saveBook(open.name, open.draft);
                } finally {
                    open.selfSaving = false;
                }

                if (!ok) {
                    api.toast('The lorebook could not be saved.', 'error');
                    return false;
                }
                open.baseline = stableStringify(open.draft);
                open.dirty = false;
                open.remoteChanged = false;
                api.toast('Lorebook saved.', 'success');
                return true;
            } finally {
                state.saving = false;
                notify('saving');
            }
        },

        async revert() {
            const open = state.open;
            if (!open) return;
            if (open.dirty) {
                const go = await api.confirm({
                    title: 'Discard unsaved changes?',
                    message: `You have unsaved edits to "${open.name}". Discard them?`,
                    confirmLabel: 'Discard',
                    cancelLabel: 'Keep Editing',
                    danger: true,
                });
                if (!go) return;
            }
            await store.reloadOpen();
        },

        async createBook(name, data = { entries: {} }) {
            const made = await api.createBook(name, data);
            if (made === 'created') {
                await store.loadShelf();
                return true;
            }
            if (made === 'exists') api.toast('A lorebook with that name already exists.', 'warning');
            else api.toast('The lorebook could not be created.', 'error');
            return false;
        },

        async deleteBook(name) {
            const out = await api.deleteBook(name);
            if (!out) {
                api.toast('The lorebook could not be deleted.', 'error');
                return false;
            }
            if (state.open?.name === name) store.closeBook();
            await store.loadShelf();
            return true;
        },

        async renameBook(oldName, newName) {
            const open = state.open;
            if (!open || open.name !== oldName) return false;
            const result = await api.renameBook(oldName, newName);
            if (!result?.ok) {
                api.toast('Rename failed.', 'error');
                return false;
            }
            // server already moved the file; we just reload the shelf and keep the open book
            await store.loadShelf();
            // reloadOpen will fetch the fresh data under the new name
            return true;
        },

        async duplicateBook(name) {
            const data = await api.readBook(name);
            if (!data) return false;
            let newName = `${name} (copy)`;
            let n = 2;
            const shelfNames = new Set(state.shelf.map(b => b.name.toLowerCase()));
            while (shelfNames.has(newName.toLowerCase())) newName = `${name} (copy ${n++})`;
            if (!(await store.createBook(newName, data))) return false;
            return newName;
        },

        async exportBook(name) {
            const data = await api.readBook(name);
            if (!data) {
                api.toast('Could not read the lorebook.', 'error');
                return false;
            }
            api.exportBook(name, data);
            return true;
        },

        async fetchUsage(name) {
            try {
                return await api.usage(name);
            } catch {
                return null;
            }
        },

        /** The change feed: a book we are not editing reloads quietly; a dirty draft raises the banner instead. */
        handleChange({ name } = {}) {
            const open = state.open;
            if (!open) return;
            if (open.selfSaving) return;
            if (name && name !== open.name) return;
            if (!open.dirty) {
                void store.reloadOpen();
                return;
            }
            open.remoteChanged = true;
            notify('remote');
        },

        addEntry() {
            const open = state.open;
            if (!open?.draft) return null;
            const uids = Object.keys(open.draft.entries).map(Number).filter(Number.isFinite);
            const uid = uids.length ? Math.max(...uids) + 1 : 0;
            const indexes = Object.values(open.draft.entries).map((entry) => Number(entry?.displayIndex) || 0);
            const displayIndex = indexes.length ? Math.max(...indexes) + 1 : 0;
            open.draft.entries[String(uid)] = newEntry(uid, displayIndex);
            open.dirty = true;
            notify('book');
            return uid;
        },

        duplicateEntry(uid) {
            const open = state.open;
            const source = open?.draft?.entries?.[String(uid)];
            if (!source) return null;
            const made = store.addEntry();
            if (made == null) return null;
            const copy = clone(source);
            copy.uid = made;
            copy.displayIndex = open.draft.entries[String(made)].displayIndex;
            open.draft.entries[String(made)] = copy;
            notify('book');
            return made;
        },

        removeEntry(uid) {
            const open = state.open;
            if (!open?.draft?.entries?.[String(uid)]) return;
            delete open.draft.entries[String(uid)];
            open.dirty = true;
            notify('book');
        },
    };

    return store;
}
