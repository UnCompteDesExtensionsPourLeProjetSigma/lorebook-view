// SPDX-License-Identifier: MIT
// Entry defaults and option lists, mirrored from the app's lorebook editor so a book made
// here reads the same everywhere. No app module is imported: these are plain values.

export const POSITION_OPTIONS = [
    [0, 'Before Character Defs'],
    [1, 'After Character Defs'],
    [2, "Top of Author's Note"],
    [3, "Bottom of Author's Note"],
    [4, '@ Depth'],
    [5, 'Top of Example Msgs'],
    [6, 'Bottom of Example Msgs'],
    [7, 'Outlet (named macro)'],
];

export const LOGIC_OPTIONS = [
    [0, 'AND ANY'],
    [3, 'AND ALL'],
    [2, 'NOT ANY'],
    [1, 'NOT ALL'],
];

export const ROLE_OPTIONS = [
    [0, 'System'],
    [1, 'User'],
    [2, 'Assistant'],
];

/** Tristate for nullable booleans: blank = inherit global, true = yes, false = no. */
export const TRISTATE_OPTIONS = [
    ['', 'Use Global'],
    ['true', 'Yes'],
    ['false', 'No'],
];

/** The kinds of request an entry can be limited to; none listed means every kind. */
export const TRIGGER_TYPES = [
    ['normal', 'Normal'],
    ['continue', 'Continue'],
    ['impersonate', 'Impersonate'],
    ['swipe', 'Swipe'],
    ['regenerate', 'Regenerate'],
    ['quiet', 'Quiet'],
];

/** The card and persona fields an entry's keys are also looked for in, by stored flag name. */
export const MATCH_SOURCES = [
    ['matchPersonaDescription', 'Persona description'],
    ['matchCharacterDescription', 'Character description'],
    ['matchCharacterPersonality', 'Character personality'],
    ['matchCharacterDepthPrompt', "Character's Note"],
    ['matchScenario', 'Scenario'],
    ['matchCreatorNotes', 'Creator notes'],
];

/** What a cleared number box stores per field: the shipped value, or null where blank means inherit. */
export const NUMBER_BLANKS = Object.freeze({
    probability: 100, groupWeight: 100, delayUntilRecursion: 0, order: 0,
    depth: null, scanDepth: null, sticky: null, cooldown: null, delay: null,
});

/** A new world entry with every field at its default, as world files store them. */
export function newEntry(uid, displayIndex) {
    return {
        uid, key: [], keysecondary: [],
        comment: '', content: '',
        constant: false, vectorized: false,
        selective: true, selectiveLogic: 0,
        addMemo: false, order: 100, position: 0,
        disable: false, ignoreBudget: false,
        excludeRecursion: false, preventRecursion: false,
        matchPersonaDescription: false, matchCharacterDescription: false,
        matchCharacterPersonality: false, matchCharacterDepthPrompt: false,
        matchScenario: false, matchCreatorNotes: false,
        delayUntilRecursion: 0,
        probability: 100, useProbability: true,
        depth: 4, outletName: '',
        group: '', groupOverride: false, groupWeight: 100,
        scanDepth: null, caseSensitive: null, matchWholeWords: null, useGroupScoring: null,
        automationId: '', role: 0,
        sticky: null, cooldown: null, delay: null,
        triggers: [],
        characterFilter: null,
        displayIndex,
    };
}
