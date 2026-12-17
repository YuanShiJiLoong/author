'use client';

// 电子表格主题（visualTheme === 'sheet'）的外围部件：列号、行号、当前格子、
// 名称框/公式栏、底部工作表标签，以及偏好设置里的切换快捷键。只是外观，正文仍由原编辑器负责。

import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { Check, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../lib/useI18n';
import { DEFAULT_SHEET_SHORTCUT, formatShortcut, shortcutFromEvent } from '../lib/sheet-shortcut';

const COLUMN_COUNT = 64;

export function columnLabel(index) {
    let n = index + 1;
    let label = '';
    while (n > 0) {
        const r = (n - 1) % 26;
        label = String.fromCharCode(65 + r) + label;
        n = Math.floor((n - 1) / 26);
    }
    return label;
}

const COLUMN_LABELS = Array.from({ length: COLUMN_COUNT }, (_, i) => columnLabel(i));

// 光标所在行、所在段落文字、需要画多少行号。只给表格外观用，不保存。
const useSheetCursorStore = create(() => ({ row: -1, value: '', rows: 0 }));

// 格子尺寸由 CSS 决定（跟字号走），这里从工作区的背景格子读回实际像素。
function readRowHeight(workspace) {
    const match = /([\d.]+)px\s+([\d.]+)px/.exec(getComputedStyle(workspace).backgroundSize || '');
    const rowH = match ? parseFloat(match[2]) : 0;
    return rowH > 0 ? rowH : 20;
}

// 光标所在行的竖直中点（屏幕坐标）。光标处可能有零高度的小部件（如光标辅助），
// 先量光标前一个字，量不到再量后一个字，最后退回到所在段落的顶部。
function readCaretY(view, selection) {
    const head = selection.head;
    for (const side of [-1, 1]) {
        const coords = view.coordsAtPos(head, side);
        if (coords.bottom > coords.top) return (coords.top + coords.bottom) / 2;
    }
    const { $head } = selection;
    if ($head.depth > 0) {
        const block = view.nodeDOM($head.before($head.depth));
        if (block?.getBoundingClientRect) return block.getBoundingClientRect().top + 1;
    }
    return null;
}

export function useSheetCursorTracking(editor, workspaceRef, enabled) {
    useEffect(() => {
        if (!enabled || !editor) return undefined;
        let frame = 0;

        const measure = () => {
            frame = 0;
            const workspace = workspaceRef.current;
            if (!workspace || editor.isDestroyed || !workspace.classList.contains('sheet-workspace')) return;
            const rowH = readRowHeight(workspace);
            const rect = workspace.getBoundingClientRect();
            const rows = Math.ceil(workspace.scrollHeight / rowH) + 1;

            let row = -1;
            let value = '';
            try {
                const { view } = editor;
                const { selection } = editor.state;
                const caretY = readCaretY(view, selection);
                if (caretY !== null) row = Math.max(0, Math.floor((caretY - rect.top) / rowH));
                value = selection.$head.parent.textContent;
            } catch {
                // 编辑器还没挂到页面上时拿不到坐标，下次再算
            }

            const current = useSheetCursorStore.getState();
            if (current.row !== row || current.value !== value || current.rows !== rows) {
                useSheetCursorStore.setState({ row, value, rows });
            }
        };

        const schedule = () => {
            if (!frame) frame = requestAnimationFrame(measure);
        };

        editor.on('transaction', schedule);
        editor.on('focus', schedule);
        window.addEventListener('resize', schedule);
        const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
        if (observer && workspaceRef.current) observer.observe(workspaceRef.current);
        schedule();

        return () => {
            if (frame) cancelAnimationFrame(frame);
            editor.off('transaction', schedule);
            editor.off('focus', schedule);
            window.removeEventListener('resize', schedule);
            observer?.disconnect();
            useSheetCursorStore.setState({ row: -1, value: '', rows: 0 });
        };
    }, [editor, enabled, workspaceRef]);
}

export function SheetFormulaBar() {
    const row = useSheetCursorStore(state => state.row);
    const value = useSheetCursorStore(state => state.value);

    return (
        <div className="sheet-formula-bar" aria-hidden="true">
            <div className="sheet-name-box">{row >= 0 ? `A${row + 1}` : ''}</div>
            <div className="sheet-formula-icons">
                <X size={14} strokeWidth={2} />
                <Check size={14} strokeWidth={2} />
                <span className="sheet-fx">fx</span>
            </div>
            <div className="sheet-formula-value"><span>{value}</span></div>
        </div>
    );
}

export function SheetColumnHeader() {
    const row = useSheetCursorStore(state => state.row);

    return (
        <div className="sheet-col-header" aria-hidden="true">
            <div className="sheet-corner" />
            {COLUMN_LABELS.map((label, i) => (
                <div key={label} className={`sheet-col-cell${i === 0 && row >= 0 ? ' active' : ''}`}>{label}</div>
            ))}
        </div>
    );
}

export function SheetRowHeader() {
    const rows = useSheetCursorStore(state => state.rows);
    const numbers = useMemo(
        () => Array.from({ length: Math.max(rows, 60) }, (_, i) => i + 1).join('\n'),
        [rows],
    );

    return <div className="sheet-row-header" aria-hidden="true">{numbers}</div>;
}

export function SheetActiveCell() {
    const row = useSheetCursorStore(state => state.row);
    if (row < 0) return null;

    return (
        <>
            <div className="sheet-row-active" aria-hidden="true" style={{ top: `calc(${row} * var(--sheet-row-h))` }}>
                {row + 1}
            </div>
            <div
                className="sheet-active-cell"
                aria-hidden="true"
                style={{
                    top: `calc(${row} * var(--sheet-row-h) - 1px)`,
                    left: -1,
                    width: 'calc(var(--sheet-col-w) + 1px)',
                    height: 'calc(var(--sheet-row-h) + 1px)',
                }}
            />
        </>
    );
}

export function SheetTabs() {
    const { text } = useI18n();
    const chapters = useAppStore(state => state.chapters);
    const activeChapterId = useAppStore(state => state.activeChapterId);
    const setActiveChapterId = useAppStore(state => state.setActiveChapterId);
    const stripRef = useRef(null);

    const sheets = useMemo(
        () => chapters.filter(ch => (ch.type || 'chapter') !== 'volume'),
        [chapters],
    );

    // 当前章节的标签滚到看得见的位置
    useEffect(() => {
        const strip = stripRef.current;
        const tab = strip?.querySelector('.sheet-tab.active');
        if (!strip || !tab) return;
        const left = tab.offsetLeft;
        const right = left + tab.offsetWidth;
        if (left < strip.scrollLeft) strip.scrollLeft = left;
        else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth;
    }, [activeChapterId, sheets.length]);

    // 鼠标滚轮在标签栏上时横着滚
    useEffect(() => {
        const strip = stripRef.current;
        if (!strip) return undefined;
        const onWheel = (e) => {
            if (e.deltaY !== 0 && strip.scrollWidth > strip.clientWidth) {
                strip.scrollLeft += e.deltaY;
                e.preventDefault();
            }
        };
        strip.addEventListener('wheel', onWheel, { passive: false });
        return () => strip.removeEventListener('wheel', onWheel);
    }, []);

    const scrollBy = (delta) => stripRef.current?.scrollBy({ left: delta, behavior: 'smooth' });

    return (
        <div className="sheet-tabs">
            <div className="sheet-tabs-nav">
                <button type="button" onClick={() => scrollBy(-240)} title={text('往前翻', 'Scroll left', 'Прокрутить влево')}>
                    <ChevronLeft size={14} strokeWidth={2.2} />
                </button>
                <button type="button" onClick={() => scrollBy(240)} title={text('往后翻', 'Scroll right', 'Прокрутить вправо')}>
                    <ChevronRight size={14} strokeWidth={2.2} />
                </button>
            </div>
            <div className="sheet-tabs-strip" ref={stripRef} role="tablist">
                {sheets.map((ch, i) => {
                    const active = ch.id === activeChapterId;
                    const title = ch.title || `Sheet${i + 1}`;
                    return (
                        <button
                            key={ch.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            className={`sheet-tab${active ? ' active' : ''}`}
                            title={title}
                            onClick={() => { if (!active) setActiveChapterId(ch.id); }}
                        >
                            {title}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

function isMacPlatform() {
    if (typeof navigator === 'undefined') return false;
    return /Mac|iPhone|iPad/i.test(navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || '');
}

// 偏好设置：一键切换电子表格外观的快捷键。点按钮，再按想用的组合键；Esc 取消。
export function SheetShortcutSetting() {
    const { t } = useI18n();
    const shortcut = useAppStore(state => state.sheetShortcut);
    const setSheetShortcut = useAppStore(state => state.setSheetShortcut);
    const [recording, setRecording] = useState(false);
    const [notice, setNotice] = useState(null); // 'saved' | 'invalid' | null
    const mac = isMacPlatform();

    const handleKeyDown = (e) => {
        if (!recording) return;
        e.preventDefault();
        e.stopPropagation();
        if ((e.code === 'Escape' || e.key === 'Escape') && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
            setRecording(false);
            setNotice(null);
            return;
        }
        const result = shortcutFromEvent(e);
        if (result.pending) return;
        if (result.error) {
            setNotice('invalid');
            return;
        }
        setSheetShortcut(result.shortcut);
        setRecording(false);
        setNotice('saved');
    };

    return (
        <div className="sheet-shortcut-setting">
            <div className="sheet-shortcut-title">{t('preferences.sheetShortcutLabel')}</div>
            <div className="sheet-shortcut-desc">{t('preferences.sheetShortcutDesc')}</div>
            <div className="sheet-shortcut-row">
                <button
                    type="button"
                    className="sheet-shortcut-recorder"
                    data-shortcut-recorder={recording ? 'recording' : 'idle'}
                    onClick={() => { setRecording(true); setNotice(null); }}
                    onKeyDown={handleKeyDown}
                    onBlur={() => setRecording(false)}
                >
                    {recording ? t('preferences.sheetShortcutRecording') : formatShortcut(shortcut, { mac })}
                </button>
                {!recording && shortcut !== DEFAULT_SHEET_SHORTCUT && (
                    <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => { setSheetShortcut(DEFAULT_SHEET_SHORTCUT); setNotice('saved'); }}
                    >
                        {t('preferences.sheetShortcutReset').replace('{key}', formatShortcut(DEFAULT_SHEET_SHORTCUT, { mac }))}
                    </button>
                )}
                {notice === 'saved' && <span className="sheet-shortcut-saved">{t('preferences.sheetShortcutSaved')}</span>}
            </div>
            {notice === 'invalid' && <div className="sheet-shortcut-error" role="alert">{t('preferences.sheetShortcutInvalid')}</div>}
        </div>
    );
}
