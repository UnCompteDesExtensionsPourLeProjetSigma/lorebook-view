// SPDX-License-Identifier: MIT
// The entry form: all fields including the advanced collapsible section, plus the book's own
// note when no entry is selected. Rendered from a draft entry, read back field by field.

import {
    LOGIC_OPTIONS,
    NUMBER_BLANKS,
    POSITION_OPTIONS,
    ROLE_OPTIONS,
    TRISTATE_OPTIONS,
    TRIGGER_TYPES,
    MATCH_SOURCES,
} from './constants.js';

const esc = (text) => String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

const option = (value, label, current) =>
    `<option value="${esc(value)}"${Number(value) === Number(current) || value === current ? ' selected' : ''}>${esc(label)}</option>`;

const field = (label, control, hint = '') =>
    `<label class="lbv-field"><span class="lbv-field-label">${esc(label)}</span>${control}${hint ? `<span class="lbv-field-hint">${esc(hint)}</span>` : ''}</label>`;

const textInput = (name, value, { type = 'text', placeholder = '', attrs = '' } = {}) =>
    `<input class="cl-input" data-field="${name}" data-type="${type}" type="${type === 'number' ? 'number' : 'text'}" value="${esc(value)}" placeholder="${esc(placeholder)}"${attrs ? ` ${attrs}` : ''}>`;

const textArea = (name, value, rows = 6, placeholder = '') =>
    `<textarea class="cl-input lbv-textarea" data-field="${name}" data-type="text" rows="${rows}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`;

const numberInput = (name, value, placeholder, attrs = '') =>
    `<input class="cl-input" data-field="${name}" data-type="number" type="number" value="${value == null ? '' : esc(value)}" placeholder="${esc(placeholder)}"${attrs ? ` ${attrs}` : ''}>`;

const selectInput = (name, options, current) =>
    `<select class="cl-input" data-field="${name}" data-type="int">${options.map(([value, label]) => option(value, label, current)).join('')}</select>`;

const tristateSelect = (name, current) =>
    `<select class="cl-input" data-field="${name}" data-type="tristate">${TRISTATE_OPTIONS.map(([value, label]) => option(value, label, current)).join('')}</select>`;

const check = (name, value, label) =>
    `<label class="lbv-check"><input type="checkbox" data-field="${name}" data-type="bool"${value ? ' checked' : ''}><span class="lbv-check-box"></span><span class="lbv-check-label">${esc(label)}</span></label>`;

const stateOf = (entry) => (entry.constant ? 'constant' : entry.vectorized ? 'vectorized' : 'normal');

const STATE_HINTS = {
    normal: 'Activated when a primary keyword appears in chat.',
    constant: 'Always sent to the AI, regardless of keywords.',
    vectorized: 'Activated by vector similarity. Keywords below are the vector source.',
};

const keyList = (value) => (Array.isArray(value) ? value.filter(Boolean) : []);

export function entryTitle(entry) {
    const title = String(entry?.comment || '').trim();
    if (title) return title;
    const keys = keyList(entry?.key);
    if (keys.length) return keys.join(', ');
    return 'Untitled Entry';
}

export function keysPreview(entry) {
    const keys = keyList(entry?.key);
    return keys.length ? keys.join(', ') : '(no keys)';
}

export function badgesHtml(entry) {
    const out = [];
    if (entry.constant) out.push('<span class="lbv-badge constant">Constant</span>');
    if (entry.vectorized) out.push('<span class="lbv-badge vector">Vector</span>');
    if (Array.isArray(entry.keysecondary) && entry.keysecondary.length) out.push('<span class="lbv-badge filter">Filter</span>');
    if (entry.disable) out.push('<span class="lbv-badge off">Off</span>');
    if (entry.excludeRecursion) out.push('<span class="lbv-badge">No Recurse</span>');
    if (entry.preventRecursion) out.push('<span class="lbv-badge">Block Recurse</span>');
    return out.join('');
}

function pillFieldHtml(name, values, placeholder) {
    const keys = Array.isArray(values) ? values.filter(Boolean) : [];
    return `
    <div class="lbv-pill-field" data-pill-field="${name}">
        <div class="lbv-pills">${keys.map(k => `<span class="lbv-pill">${esc(k)}<button type="button" class="lbv-pill-remove" data-value="${esc(k)}" aria-label="Remove ${esc(k)}">&times;</button></span>`).join('')}</div>
        <input class="cl-input lbv-pill-input" type="text" data-field="${name}" data-type="pills" placeholder="${esc(placeholder)}" autocomplete="off" aria-label="Add keyword">
    </div>`;
}

function triggersHtml(entry) {
    const current = Array.isArray(entry.triggers) ? new Set(entry.triggers) : new Set();
    return `
    <div class="lbv-trigger-grid" data-field="triggers">
        ${TRIGGER_TYPES.map(([t, label]) => `
        <label class="lbv-check">
            <input type="checkbox" data-field="triggers" data-trigger="${t}" data-type="trigger"${current.has(t) ? ' checked' : ''}>
            <span class="lbv-check-box"></span>
            <span class="lbv-check-label">${esc(label)}</span>
        </label>`).join('')}
    </div>`;
}

function characterFilterHtml(entry) {
    const cf = entry.characterFilter && typeof entry.characterFilter === 'object' ? entry.characterFilter : { names: [], tags: [], isExclude: false };
    const names = Array.isArray(cf.names) ? cf.names.filter(Boolean) : [];
    const tags = Array.isArray(cf.tags) ? cf.tags.filter(Boolean) : [];
    return `
    <div class="lbv-grid two">
        ${field('Characters', pillFieldHtml('characterFilter.names', names, 'Type a name, Enter to add'))}
        ${field('Tags', pillFieldHtml('characterFilter.tags', tags, 'Type a tag, Enter to add'))}
    </div>
    <div class="lbv-field"><span class="lbv-field-label">&nbsp;</span>${check('characterFilter.isExclude', cf.isExclude, 'Exclude these instead (never fires for them)')}</div>`;
}

export function entryEditorHtml(entry) {
    const state = stateOf(entry);
    const atDepth = Number(entry.position) === 4;
    const isOutlet = Number(entry.position) === 7;
    const keyDriven = state !== 'constant';

    const stateSeg = `
        <div class="cl-seg lbv-seg" role="group" aria-label="Entry status">
            ${['normal', 'constant', 'vectorized'].map((name) =>
                `<button type="button" class="cl-seg-btn${state === name ? ' active' : ''}" data-act="set-state" data-state="${name}">${name[0].toUpperCase() + name.slice(1)}</button>`).join('')}
        </div>`;

    return `
    <div class="lbv-editor">
        <div class="lbv-editor-head">
            <span class="lbv-editor-title" title="${esc(entryTitle(entry))}">${esc(entryTitle(entry))}</span>
            <div class="lbv-editor-tools">
                <button class="cl-btn cl-btn-sm" data-act="duplicate-entry"><i class="fa-solid fa-copy"></i> Duplicate</button>
                <button class="cl-btn cl-btn-sm cl-btn-danger" data-act="delete-entry"><i class="fa-solid fa-trash-can"></i> Delete</button>
            </div>
        </div>

        <div class="lbv-grid two">
            ${field('Title / Memo', textInput('comment', entry.comment, { placeholder: 'A label for this entry' }))}
            <div class="lbv-field"><span class="lbv-field-label">Status</span>${stateSeg}<span class="lbv-field-hint">${esc(STATE_HINTS[state])}</span></div>
        </div>

        ${field('Content', textArea('content', entry.content, 7, 'The lore text injected when this entry triggers...'))}

        ${keyDriven ? `
        <div class="lbv-grid three">
            ${field(state === 'vectorized' ? 'Keywords (vector source)' : 'Primary Keywords', pillFieldHtml('key', entry.key, 'comma, separated'))}
            ${field('Logic', selectInput('selectiveLogic', LOGIC_OPTIONS, entry.selectiveLogic))}
            ${field('Optional Filter', pillFieldHtml('keysecondary', entry.keysecondary, 'comma, separated'), 'Ignored when empty')}
        </div>` : ''}

        <div class="lbv-section-title">Activation</div>
        <div class="lbv-grid ${atDepth ? 'three' : 'two'}">
            ${field('Position', selectInput('position', POSITION_OPTIONS, entry.position))}
            ${atDepth ? field('Depth', numberInput('depth', entry.depth, '4', 'min="0"')) : ''}
            ${atDepth ? field('Role', selectInput('role', ROLE_OPTIONS, entry.role)) : ''}
            ${isOutlet ? field('Outlet Name', textInput('outletName', entry.outletName, { placeholder: 'macro name' })) : ''}
        </div>
        <div class="lbv-grid three">
            ${field('Insertion Order', numberInput('order', entry.order, '0'), 'Lower inserts higher')}
            ${field('Trigger %', numberInput('probability', entry.probability, '100', 'min="0" max="100"'))}
            <div class="lbv-field"><span class="lbv-field-label">&nbsp;</span>${check('useProbability', entry.useProbability, 'Use trigger %')}</div>
        </div>
        <div class="lbv-grid two">
            <div class="lbv-field"><span class="lbv-field-label">&nbsp;</span>${check('disable', entry.disable, 'Disabled (never activates)')}</div>
            <div class="lbv-field"><span class="lbv-field-label">&nbsp;</span>${check('ignoreBudget', entry.ignoreBudget, 'Ignore token budget')}</div>
        </div>

        <!-- Advanced (collapsible) -->
        <div class="lbv-advanced">
            <button class="lbv-advanced-toggle" data-act="toggle-advanced" aria-expanded="false">
                <i class="fa-solid fa-chevron-right"></i> Advanced
            </button>
            <div class="lbv-advanced-body" hidden>
                <div class="lbv-section-title">Recursion</div>
                <div class="lbv-toggle-row">
                    ${check('excludeRecursion', entry.excludeRecursion, "Non-recursable (won't be activated by others)")}
                    ${check('preventRecursion', entry.preventRecursion, 'Prevent further recursion')}
                </div>
                <div class="lbv-grid two">
                    ${field('Delay until recursion', numberInput('delayUntilRecursion', entry.delayUntilRecursion, '0', 'min="0"'))}
                    <div></div>
                </div>

                <div class="lbv-section-title">Inclusion Group</div>
                <div class="lbv-grid three">
                    ${field('Group label(s)', textInput('group', entry.group, { placeholder: 'comma,separated' }))}
                    ${field('Group weight', numberInput('groupWeight', entry.groupWeight, '100', 'min="0"'))}
                    ${field('Use group scoring', tristateSelect('useGroupScoring', entry.useGroupScoring))}
                </div>
                <div class="lbv-toggle-row">
                    ${check('groupOverride', entry.groupOverride, 'Prioritize (group override)')}
                </div>

                <div class="lbv-section-title">Scan Overrides <span class="lbv-section-sub">(blank = use global)</span></div>
                <div class="lbv-grid three">
                    ${field('Scan depth', numberInput('scanDepth', entry.scanDepth, 'global', 'min="0"'))}
                    ${field('Case-sensitive', tristateSelect('caseSensitive', entry.caseSensitive))}
                    ${field('Match whole words', tristateSelect('matchWholeWords', entry.matchWholeWords))}
                </div>

                <div class="lbv-section-title">Timed Effects <span class="lbv-section-sub">(blank = off)</span></div>
                <div class="lbv-grid three">
                    ${field('Sticky', numberInput('sticky', entry.sticky, 'off', 'min="0"'))}
                    ${field('Cooldown', numberInput('cooldown', entry.cooldown, 'off', 'min="0"'))}
                    ${field('Delay', numberInput('delay', entry.delay, 'off', 'min="0"'))}
                </div>

                <div class="lbv-section-title">Generation Types <span class="lbv-section-sub">(none = every kind)</span></div>
                <div class="lbv-trigger-grid">${triggersHtml(entry)}</div>

                <div class="lbv-section-title">Character Filter <span class="lbv-section-sub">(blank = everyone)</span></div>
                ${characterFilterHtml(entry)}

                <div class="lbv-section-title">Additional Matching Sources</div>
                <div class="lbv-toggle-grid">
                    ${MATCH_SOURCES.map(([f, label]) => `
                        <label class="lbv-check">
                            <input type="checkbox" data-field="${f}" data-type="bool"${entry[f] ? ' checked' : ''}>
                            <span class="lbv-check-box"></span>
                            <span class="lbv-check-label">${esc(label)}</span>
                        </label>`).join('')}
                </div>

                <div class="lbv-section-title">Misc</div>
                <div class="lbv-toggle-row">
                    ${check('ignoreBudget', entry.ignoreBudget, 'Ignore token budget')}
                </div>
                <div class="lbv-grid two">
                    ${field('Automation ID', textInput('automationId', entry.automationId, { placeholder: 'optional' }))}
                    <div></div>
                </div>
            </div>
        </div>
    </div>`;
}

export function bookNoteHtml(draft, name, count) {
    return `
    <div class="lbv-booknote">
        <h2 class="lbv-booknote-title">${esc(name)}</h2>
        <p class="lbv-hint">${count} ${count === 1 ? 'entry' : 'entries'}</p>
        <label class="lbv-field">
            <span class="lbv-field-label">Note (saved inside the book)</span>
            <textarea class="cl-input lbv-textarea" data-book-field="description" rows="6" placeholder="Notes about this lorebook (saved inside the book, travels with exports)">${esc(draft.description || '')}</textarea>
        </label>
        <p class="lbv-hint">Select an entry to edit it, or add one.</p>
    </div>`;
}

/** A field input's stored value, coerced by its data-type. */
export function readField(el) {
    const field = el.dataset.field;
    const type = el.dataset.type;
    if (type === 'bool') return { field, value: el.checked };
    if (type === 'trigger') {
        const trigger = el.dataset.trigger;
        const triggers = Array.isArray(el.closest('[data-field="triggers"]').querySelectorAll('input[data-type="trigger"]:checked')) ? Array.from(el.closest('[data-field="triggers"]').querySelectorAll('input[data-type="trigger"]:checked')).map(i => i.dataset.trigger) : [];
        return { field, value: triggers };
    }
    if (type === 'keys') {
        return { field, value: el.value.split(',').map((part) => part.trim()).filter(Boolean) };
    }
    if (type === 'pills') {
        const pillField = el.closest('[data-pill-field]');
        const pills = pillField ? Array.from(pillField.querySelectorAll('.lbv-pill')).map(p => p.dataset.value) : [];
        return { field, value: pills };
    }
    if (type === 'number') {
        const raw = el.value.trim();
        if (raw === '') return { field, value: NUMBER_BLANKS[field] ?? null };
        const value = Number(raw);
        return { field, value: Number.isFinite(value) ? value : (NUMBER_BLANKS[field] ?? null) };
    }
    if (type === 'int') return { field, value: Number(el.value) };
    if (type === 'tristate') {
        const v = el.value;
        return { field, value: v === '' ? null : v === 'true' };
    }
    return { field, value: el.value };
}