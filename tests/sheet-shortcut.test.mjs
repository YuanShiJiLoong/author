import test from 'node:test';
import assert from 'node:assert/strict';

import {
    DEFAULT_SHEET_SHORTCUT,
    formatShortcut,
    matchesShortcut,
    normalizeSheetShortcut,
    parseShortcut,
    shortcutFromEvent,
} from '../app/lib/sheet-shortcut.js';

const key = (code, mods = {}) => ({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods });

test('the default is a two-key combination that the switcher accepts', () => {
    assert.equal(DEFAULT_SHEET_SHORTCUT, 'Alt+KeyX');
    assert.equal(normalizeSheetShortcut(DEFAULT_SHEET_SHORTCUT), DEFAULT_SHEET_SHORTCUT);
    assert.deepEqual(shortcutFromEvent(key('KeyX', { altKey: true })), { shortcut: 'Alt+KeyX' });
});

test('recording waits while only modifier keys are held', () => {
    assert.deepEqual(shortcutFromEvent(key('AltLeft', { altKey: true })), { pending: true });
    assert.deepEqual(shortcutFromEvent(key('ControlRight', { ctrlKey: true })), { pending: true });
    assert.deepEqual(shortcutFromEvent(key('ShiftLeft', { shiftKey: true })), { pending: true });
});

test('combinations that would block typing or everyday editing are refused', () => {
    // plain letters and Shift+letter are typing
    assert.equal(shortcutFromEvent(key('KeyQ')).error, 'typing');
    assert.equal(shortcutFromEvent(key('KeyQ', { shiftKey: true })).error, 'typing');
    // Ctrl/⌘ + a letter or digit: copy, paste, undo, bold …
    assert.equal(shortcutFromEvent(key('KeyC', { ctrlKey: true })).error, 'reserved');
    assert.equal(shortcutFromEvent(key('KeyZ', { metaKey: true })).error, 'reserved');
    assert.equal(shortcutFromEvent(key('Digit1', { ctrlKey: true })).error, 'reserved');
    // keys used for moving around and confirming
    assert.equal(shortcutFromEvent(key('Space', { ctrlKey: true })).error, 'unusable');
    assert.equal(shortcutFromEvent(key('Tab', { altKey: true })).error, 'unusable');
    // reload, full screen, developer tools, closing tabs and windows
    assert.equal(shortcutFromEvent(key('F5')).error, 'reserved');
    assert.equal(shortcutFromEvent(key('F5', { shiftKey: true })).error, 'reserved');
    assert.equal(shortcutFromEvent(key('F12')).error, 'reserved');
    assert.equal(shortcutFromEvent(key('KeyW', { ctrlKey: true, shiftKey: true })).error, 'reserved');
    assert.equal(shortcutFromEvent(key('KeyT', { metaKey: true, shiftKey: true })).error, 'reserved');
    assert.equal(shortcutFromEvent(key('F4', { altKey: true })).error, 'reserved');
    // with Alt added, the same letters are free to use
    assert.deepEqual(shortcutFromEvent(key('KeyN', { altKey: true, shiftKey: true })), { shortcut: 'Alt+Shift+KeyN' });
});

test('function keys, Alt combinations and three-key combinations are allowed', () => {
    assert.deepEqual(shortcutFromEvent(key('F2')), { shortcut: 'F2' });
    assert.deepEqual(shortcutFromEvent(key('F9', { shiftKey: true })), { shortcut: 'Shift+F9' });
    assert.deepEqual(shortcutFromEvent(key('KeyQ', { altKey: true })), { shortcut: 'Alt+KeyQ' });
    assert.deepEqual(shortcutFromEvent(key('Backquote', { ctrlKey: true })), { shortcut: 'Ctrl+Backquote' });
    assert.deepEqual(shortcutFromEvent(key('KeyX', { ctrlKey: true, shiftKey: true })), { shortcut: 'Ctrl+Shift+KeyX' });
});

test('a key press matches only the exact saved combination', () => {
    assert.equal(matchesShortcut(key('KeyX', { altKey: true }), 'Alt+KeyX'), true);
    // AltGr arrives as Ctrl+Alt and must not trigger Alt+X
    assert.equal(matchesShortcut(key('KeyX', { altKey: true, ctrlKey: true }), 'Alt+KeyX'), false);
    assert.equal(matchesShortcut(key('KeyX'), 'Alt+KeyX'), false);
    assert.equal(matchesShortcut(key('F2'), 'F2'), true);
    assert.equal(matchesShortcut(key('F2', { shiftKey: true }), 'F2'), false);
});

test('the physical key counts, so other keyboard layouts still match', () => {
    // Russian layout: the X key types "ч" but its code is still KeyX
    assert.equal(matchesShortcut({ ...key('KeyX', { altKey: true }), key: 'ч' }, 'Alt+KeyX'), true);
});

test('broken or unusable saved values fall back to the default', () => {
    assert.equal(normalizeSheetShortcut(null), DEFAULT_SHEET_SHORTCUT);
    assert.equal(normalizeSheetShortcut(''), DEFAULT_SHEET_SHORTCUT);
    assert.equal(normalizeSheetShortcut('Shift+Ctrl+KeyX'), DEFAULT_SHEET_SHORTCUT);
    assert.equal(normalizeSheetShortcut('Ctrl+KeyC'), DEFAULT_SHEET_SHORTCUT);
    assert.equal(normalizeSheetShortcut('Hyper+KeyX'), DEFAULT_SHEET_SHORTCUT);
    assert.equal(normalizeSheetShortcut('F2'), 'F2');
    assert.equal(parseShortcut('Alt'), null);
});

test('shortcuts are shown with everyday key names', () => {
    assert.equal(formatShortcut('Alt+KeyX'), 'Alt+X');
    assert.equal(formatShortcut('Alt+KeyX', { mac: true }), 'Option+X');
    assert.equal(formatShortcut('Ctrl+Shift+KeyX'), 'Ctrl+Shift+X');
    assert.equal(formatShortcut('Meta+Shift+KeyX', { mac: true }), '⌘+Shift+X');
    assert.equal(formatShortcut('Ctrl+Backquote'), 'Ctrl+`');
    assert.equal(formatShortcut('F2'), 'F2');
});

test('a key press without a physical key code is recognised from the typed character', () => {
    const noCode = (k, mods = {}) => ({ ...key('', mods), key: k });
    assert.equal(shortcutFromEvent(noCode('c', { ctrlKey: true })).error, 'reserved');
    assert.deepEqual(shortcutFromEvent(noCode('q', { altKey: true })), { shortcut: 'Alt+KeyQ' });
    assert.deepEqual(shortcutFromEvent(noCode('F2')), { shortcut: 'F2' });
    assert.deepEqual(shortcutFromEvent(noCode('Control', { ctrlKey: true })), { pending: true });
    assert.equal(matchesShortcut(noCode('x', { altKey: true }), 'Alt+KeyX'), true);
    assert.equal(matchesShortcut(noCode('X', { altKey: true, shiftKey: true }), 'Alt+Shift+KeyX'), true);
});
