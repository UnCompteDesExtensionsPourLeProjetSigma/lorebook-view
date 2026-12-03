// SPDX-License-Identifier: MIT
// The only module that talks to ctx.CoreAPI. Its names are the app's stable doors; the shapes
// they take and answer may drift, so every call lives here.

export function makeApi(ctx) {
    const { CoreAPI } = ctx;
    const enc = encodeURIComponent;

    return {
        /** The shelf, walked a page at a time; null means it could not be read, not that it is empty. */
        listBooks: () => CoreAPI.listWorldInfoFiles({ placeholders: 'all' }),

        /** One book's data as its PUT body: meta plus entries keyed by uid. Throws on an unreadable book. */
        readBook: (name) => CoreAPI.getWorldInfoData(name, { throwUnread: true }),

        /** Whole-document PUT; answers false on any refusal. Fires lorebook.changed. */
        saveBook: (name, data) => CoreAPI.saveWorldInfoData(name, data, 'lorebook-view'),

        /** Creates only when the name is free: 'created' | 'exists' | null. */
        createBook: (name, data) => CoreAPI.createWorldInfoData(name, data, { expect: 'absent', source: 'lorebook-view' }),

        /** Renames a book and its bindings: { ok, touched } or false. */
        renameBook: (oldName, newName) => CoreAPI.apiRequest(`/worlds/${enc(oldName)}/rename`, 'POST', { rename: { from: oldName, to: newName } }).then(CoreAPI.readAnswer).catch(() => null),

        /** Deletes a book and its bindings: { ok, unbound } or false. */
        deleteBook: (name) => CoreAPI.deleteWorldInfo(name),

        /** Opens the app's own full-screen manager, optionally on a book. */
        openManager: (args = {}) => ctx.commands.run('lorebook.open', args),

        /** Who and what links this book, read from the usage door. */
        async usage(name) {
            const resp = await CoreAPI.apiRequest(`/worlds/${enc(name)}/usage`, 'GET');
            return CoreAPI.readAnswer(resp);
        },

        exportBook(name, data) {
            const blob = new Blob([JSON.stringify(data, null, 4)], { type: 'application/json' });
            CoreAPI.downloadBlobAsFile(blob, `${name}.json`);
        },

        toast: (message, type = 'info') => CoreAPI.showToast(message, type),

        /** Boolean, or the trimmed string when the dialog asked for one. */
        confirm: (opts) => CoreAPI.showConfirm(opts),

        esc: (text) => CoreAPI.escapeHtml(text),

        isMobile: () => {
            try { return !!CoreAPI.isMobileMode(); } catch { return false; }
        },
    };
}
