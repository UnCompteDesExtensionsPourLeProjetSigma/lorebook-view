// SPDX-License-Identifier: MIT
// Lorebook View: one top-level view beside Characters, Chats and Online. The host lazy-loads this
// file on the view's first entry, then hands the container to render() and calls enter/leave.

import { makeApi } from './api.js';
import { createStore } from './store.js';
import { mountView } from './view.js';

let mounted = null;

export default {
    init(ctx) {
        const api = makeApi(ctx);
        const store = createStore(api);

        ctx.ui.contribute('shell.view', {
            id: 'lorebooks',
            label: 'Lorebooks',
            icon: 'fa-book-atlas',
            render(el) { mounted = mountView(el, { api, store, ctx }); },
            enter: () => mounted?.enter(),
            leave: () => mounted?.leave(),
            refresh: () => mounted?.refresh(),
        });
    },

    dispose() {
        mounted?.dispose();
        mounted = null;
    },
};
