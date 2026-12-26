import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    SCROLL_SLIDER_WIDTH, getScrollJump, getScrollTopForThumb, getSliderLeft, getSliderThumb,
} from '../app/lib/editor-scroll.js';

const RESIZE_HANDLE_WIDTH = 5;
const key = (code, mods = {}) => ({ code, altKey: false, ctrlKey: false, shiftKey: false, metaKey: false, ...mods });

test('the slider sits right beside the page when there is room', () => {
    assert.equal(getSliderLeft({ pageRight: 900, visibleRight: 1300 }), 904);
});

test('the slider never reaches the strip that resizes the AI panel', () => {
    for (const pageRight of [600, 624, 640, 2000]) {
        const right = getSliderLeft({ pageRight, visibleRight: 640 }) + SCROLL_SLIDER_WIDTH;
        assert.ok(right <= 640 - RESIZE_HANDLE_WIDTH, `page ending at ${pageRight} puts the slider at ${right}`);
    }
});

test('the slider width matches the stylesheet', () => {
    const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
    const rule = css.match(/\.editor-scroll-slider \{([^}]*)\}/)[1];
    assert.match(rule, new RegExp(`\\bwidth: ${SCROLL_SLIDER_WIDTH}px;`));
});

test('there is no slider when the chapter fits on one screen', () => {
    assert.equal(getSliderThumb({ scrollTop: 0, scrollHeight: 600, clientHeight: 600, trackHeight: 600 }), null);
    assert.equal(getSliderThumb({ scrollTop: 0, scrollHeight: 0, clientHeight: 0, trackHeight: 0 }), null);
});

test('the slider spans the track and stays large enough to grab in long chapters', () => {
    const long = { scrollHeight: 500000, clientHeight: 600, trackHeight: 600 };
    const start = getSliderThumb({ ...long, scrollTop: 0 });
    const end = getSliderThumb({ ...long, scrollTop: 499400 });
    assert.equal(start.top, 0);
    assert.ok(start.height >= 40);
    assert.equal(end.top + end.height, 600);
});

test('dragging the slider and scrolling the text agree with each other', () => {
    const view = { scrollHeight: 21696, clientHeight: 637, trackHeight: 637 };
    for (const scrollTop of [0, 5000, 16614, 21059]) {
        const thumb = getSliderThumb({ ...view, scrollTop });
        const back = getScrollTopForThumb({ ...view, thumbTop: thumb.top, thumbHeight: thumb.height });
        assert.ok(Math.abs(back - scrollTop) < 0.01);
    }
    // dragged past either end
    assert.equal(getScrollTopForThumb({ ...view, thumbTop: -80, thumbHeight: 44 }), 0);
    assert.equal(getScrollTopForThumb({ ...view, thumbTop: 9999, thumbHeight: 44 }), 21059);
});

test('only Alt with the up or down arrow jumps to the start or end', () => {
    assert.equal(getScrollJump(key('ArrowUp', { altKey: true })), 'top');
    assert.equal(getScrollJump(key('ArrowDown', { altKey: true })), 'bottom');
    assert.equal(getScrollJump({ key: 'ArrowUp', altKey: true }), 'top');
    assert.equal(getScrollJump(key('ArrowUp')), null);
    assert.equal(getScrollJump(key('ArrowUp', { altKey: true, shiftKey: true })), null);
    assert.equal(getScrollJump(key('ArrowUp', { altKey: true, ctrlKey: true })), null);
    assert.equal(getScrollJump(key('ArrowLeft', { altKey: true })), null);
    // Alt with the number pad types special characters on Windows
    assert.equal(getScrollJump({ code: 'Numpad8', key: 'ArrowUp', altKey: true }), null);
    assert.equal(getScrollJump(key('ArrowUp', { altKey: true, isComposing: true })), null);
});
