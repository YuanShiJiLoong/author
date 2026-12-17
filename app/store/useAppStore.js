import { create } from 'zustand';
import { useRef, useState, useEffect } from 'react';
import { persistSet } from '../lib/persistence';
import { DEFAULT_WRITING_FONT_FAMILY, WRITING_FONT_STORAGE_KEY, normalizeWritingFontFamily } from '../lib/typography';
import { DEFAULT_SHEET_SHORTCUT, SHEET_SHORTCUT_STORAGE_KEY, normalizeSheetShortcut } from '../lib/sheet-shortcut';

const UI_FONT_SIZE_KEY = 'author-ui-font-size';
// 切到“电子表格”外观前用的是哪个主题，再按快捷键时切回去（只存在本机）
const VISUAL_BEFORE_SHEET_KEY = 'author-visual-before-sheet';
const DEFAULT_UI_FONT_SIZE = 13;
const MIN_UI_FONT_SIZE = 12;
const MAX_UI_FONT_SIZE = 18;

function normalizeUiFontSize(value) {
    if (value === null || value === undefined || value === '') return DEFAULT_UI_FONT_SIZE;
    const size = Number(value);
    if (!Number.isFinite(size)) return DEFAULT_UI_FONT_SIZE;
    return Math.min(MAX_UI_FONT_SIZE, Math.max(MIN_UI_FONT_SIZE, Math.round(size)));
}

function readStoredUiFontSize() {
    if (typeof window === 'undefined') return DEFAULT_UI_FONT_SIZE;
    return normalizeUiFontSize(localStorage.getItem(UI_FONT_SIZE_KEY));
}

function applyUiFontSize(size) {
    if (typeof document === 'undefined') return;
    document.documentElement.style.setProperty('--ui-font-size', `${normalizeUiFontSize(size)}px`);
}

function readStoredWritingFontFamily() {
    if (typeof window === 'undefined') return DEFAULT_WRITING_FONT_FAMILY;
    return normalizeWritingFontFamily(localStorage.getItem(WRITING_FONT_STORAGE_KEY));
}

function applyWritingFontFamily(fontFamily) {
    if (typeof document === 'undefined') return;
    document.documentElement.style.setProperty('--font-writing', normalizeWritingFontFamily(fontFamily));
}

// ============================================================
// 内部 store
// ============================================================
const store = create((set, get) => ({
    // --- Chapter State ---
    chapters: [],
    editorContentReceipt: null,
    activeChapterId: null,
    activeWorkId: typeof window !== 'undefined' ? localStorage.getItem('author-active-work') || null : null,
    setChapters: (chapters) => set({ chapters: Array.isArray(chapters) ? chapters.filter(ch => ch && typeof ch === 'object' && ch.id) : [], editorContentReceipt: null }),
    applyEditorSave: (workId, result, receipt, previousContent) => set((state) => {
        if ((state.activeWorkId || 'work-default') !== workId) return state;
        const current = state.chapters.find(ch => ch.id === result.chapter.id);
        // A newer store update may have arrived while persistence was pending.
        const apply = current && (current.content === previousContent || current.content === result.chapter.content);
        const chapter = apply ? { ...current, content: result.chapter.content, wordCount: result.chapter.wordCount } : current;
        return {
            chapters: [
                ...state.chapters.map(ch => ch === current ? chapter : ch),
                ...result.backups.filter(backup => !state.chapters.some(ch => ch.id === backup.id)),
            ],
            editorContentReceipt: apply ? { chapter, receipt } : state.editorContentReceipt,
        };
    }),
    setActiveChapterId: (id) => set({ activeChapterId: id }),
    setActiveWorkId: (id) => set({ activeWorkId: id }),
    addChapter: (chapter) => set((state) => ({ chapters: [...state.chapters, chapter] })),
    deleteChapter: (id) => set((state) => ({ chapters: state.chapters.filter((ch) => ch.id !== id) })),
    updateChapter: (id, updates) => set((state) => ({
        chapters: state.chapters.map((ch) => (ch.id === id ? { ...ch, ...updates } : ch))
    })),
    addVolume: (volume) => set((state) => ({ chapters: [...state.chapters, volume] })),
    toggleVolumeCollapsed: (id) => set((state) => ({
        chapters: state.chapters.map((ch) => (ch.id === id && ch.type === 'volume' ? { ...ch, collapsed: !ch.collapsed } : ch))
    })),
    reorderChapters: (newChapters) => set({ chapters: newChapters }),

    // --- UI State ---
    sidebarOpen: true,
    setSidebarOpen: (open) => set({ sidebarOpen: open }),
    toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),

    aiSidebarOpen: false,
    setAiSidebarOpen: (open) => set({ aiSidebarOpen: open }),
    toggleAiSidebar: () => set((state) => ({ aiSidebarOpen: !state.aiSidebarOpen })),

    // --- Sidebar Layout Mode (overlay / push) ---
    sidebarPushMode: false,
    setSidebarPushMode: (push) => set(() => {
        if (typeof window !== 'undefined') localStorage.setItem('author-sidebar-push', String(push));
        return { sidebarPushMode: push };
    }),
    // --- Current Line Highlight (当前段落高亮 + 失焦假光标) ---
    currentLineHighlight: false,
    setCurrentLineHighlight: (on) => set(() => {
        if (typeof window !== 'undefined') localStorage.setItem('author-current-line-highlight', String(on));
        return { currentLineHighlight: !!on };
    }),
    aiSidebarPushMode: true,
    setAiSidebarPushMode: (push) => set(() => {
        if (typeof window !== 'undefined') localStorage.setItem('author-ai-sidebar-push', String(push));
        return { aiSidebarPushMode: push };
    }),
    chatSendShortcutMode: typeof window !== 'undefined' ? localStorage.getItem('author-chat-send-shortcut') || 'enter' : 'enter',
    setChatSendShortcutMode: (mode) => set(() => {
        const normalized = mode === 'ctrlEnter' ? 'ctrlEnter' : 'enter';
        if (typeof window !== 'undefined') localStorage.setItem('author-chat-send-shortcut', normalized);
        return { chatSendShortcutMode: normalized };
    }),
    writingFontFamily: readStoredWritingFontFamily(),
    setWritingFontFamily: (fontFamily) => set(() => {
        const normalized = normalizeWritingFontFamily(fontFamily);
        if (typeof window !== 'undefined') localStorage.setItem(WRITING_FONT_STORAGE_KEY, normalized);
        applyWritingFontFamily(normalized);
        return { writingFontFamily: normalized };
    }),
    uiFontSize: readStoredUiFontSize(),
    setUiFontSize: (size) => set(() => {
        const normalized = normalizeUiFontSize(size);
        if (typeof window !== 'undefined') localStorage.setItem(UI_FONT_SIZE_KEY, String(normalized));
        applyUiFontSize(normalized);
        return { uiFontSize: normalized };
    }),
    _hydrateSidebarModes: () => {
        if (typeof window === 'undefined') return;
        const sp = localStorage.getItem('author-sidebar-push');
        const ap = localStorage.getItem('author-ai-sidebar-push');
        const chatSendShortcut = localStorage.getItem('author-chat-send-shortcut');
        const clh = localStorage.getItem('author-current-line-highlight');
        const uiFontSize = readStoredUiFontSize();
        const writingFontFamily = readStoredWritingFontFamily();
        const updates = {};
        if (sp !== null) updates.sidebarPushMode = sp === 'true';
        if (ap !== null) updates.aiSidebarPushMode = ap === 'true';
        if (chatSendShortcut !== null) updates.chatSendShortcutMode = chatSendShortcut === 'ctrlEnter' ? 'ctrlEnter' : 'enter';
        if (clh !== null) updates.currentLineHighlight = clh === 'true';
        updates.uiFontSize = uiFontSize;
        updates.writingFontFamily = writingFontFamily;
        applyUiFontSize(uiFontSize);
        applyWritingFontFamily(writingFontFamily);
        if (Object.keys(updates).length) set(updates);
    },

    showSettings: false,
    setShowSettings: (show, tab) => set({ showSettings: (show === true ? (tab || 'settings') : show) || false }),

    showLoginModal: false,
    setShowLoginModal: (show) => set({ showLoginModal: !!show }),

    showSyncMethodModal: false,
    setShowSyncMethodModal: (show) => set({ showSyncMethodModal: !!show }),

    showWebdavSyncModal: false,
    setShowWebdavSyncModal: (show) => set({ showWebdavSyncModal: !!show }),

    showLanSyncModal: false,
    setShowLanSyncModal: (show) => set({ showLanSyncModal: !!show }),

    showAccountModal: false,
    accountModalSwitcher: false,
    setShowAccountModal: (show, switcher = false) => set({ showAccountModal: !!show, accountModalSwitcher: !!switcher }),

    showBookInfo: false,
    setShowBookInfo: (show) => set({ showBookInfo: !!show }),

    // 分类独立弹窗
    openCategoryModal: null,
    setOpenCategoryModal: (cat, jumpNodeId) => set({ openCategoryModal: cat || null, jumpToNodeId: jumpNodeId || null }),

    jumpToNodeId: null,
    setJumpToNodeId: (id) => set({ jumpToNodeId: id }),

    showSnapshots: false,
    setShowSnapshots: (show) => set({ showSnapshots: show }),

    theme: 'light',
    setTheme: (theme) => set({ theme }),

    writingMode: 'webnovel',
    setWritingMode: (mode) => set({ writingMode: mode }),

    // --- Localization & Theming ---
    language: typeof window !== 'undefined' ? localStorage.getItem('author-lang') || null : null,
    setLanguage: (lang) => set(() => {
        if (typeof window !== 'undefined') {
            localStorage.setItem('author-lang', lang);
            persistSet('author-lang', lang).catch(() => { });
        }
        return { language: lang };
    }),

    visualTheme: typeof window !== 'undefined' ? localStorage.getItem('author-visual') || null : null,
    setVisualTheme: (vTheme) => set(() => {
        if (typeof window !== 'undefined') {
            localStorage.setItem('author-visual', vTheme);
            persistSet('author-visual', vTheme).catch(() => { });
        }
        return { visualTheme: vTheme };
    }),

    // 快捷键（默认 Alt+X，可在偏好设置里改）：一键切到“电子表格”外观，再按一次回到切换前的主题
    toggleSheetTheme: () => {
        if (typeof window === 'undefined') return;
        const current = get().visualTheme;
        let next = 'sheet';
        if (current === 'sheet') {
            const previous = localStorage.getItem(VISUAL_BEFORE_SHEET_KEY);
            next = previous && previous !== 'sheet' ? previous : 'warm';
        } else {
            localStorage.setItem(VISUAL_BEFORE_SHEET_KEY, current || 'warm');
        }
        get().setVisualTheme(next);
        document.documentElement.setAttribute('data-visual', next);
    },

    sheetShortcut: typeof window !== 'undefined'
        ? normalizeSheetShortcut(localStorage.getItem(SHEET_SHORTCUT_STORAGE_KEY))
        : DEFAULT_SHEET_SHORTCUT,
    setSheetShortcut: (value) => set(() => {
        const sheetShortcut = normalizeSheetShortcut(value);
        if (typeof window !== 'undefined') localStorage.setItem(SHEET_SHORTCUT_STORAGE_KEY, sheetShortcut);
        return { sheetShortcut };
    }),

    showWelcomeModal: typeof window === 'undefined' || !localStorage.getItem('author-lang') || !localStorage.getItem('author-visual'),
    setShowWelcomeModal: (show) => set({ showWelcomeModal: !!show }),

    startTour: false,
    setStartTour: (val) => set({ startTour: val }),

    // --- Toast ---
    toast: null,
    setToast: (toast) => {
        set({ toast });
        if (toast) {
            setTimeout(() => set({ toast: null }), 3000);
        }
    },
    showToast: (message, type = 'info') => get().setToast({ message, type }),

    // --- Context & Settings (RAG Preparation) ---
    contextSelection: typeof window !== 'undefined' && localStorage.getItem('author-context-selection')
        ? new Set(JSON.parse(localStorage.getItem('author-context-selection')))
        : new Set(),
    setContextSelection: (selection) => set((state) => {
        const newSelection = typeof selection === 'function' ? selection(state.contextSelection) : selection;
        if (typeof window !== 'undefined') {
            const arr = Array.from(newSelection);
            localStorage.setItem('author-context-selection', JSON.stringify(arr));
            persistSet('author-context-selection', arr).catch(() => { });
        }
        return { contextSelection: newSelection };
    }),

    contextItems: [],
    setContextItems: (items) => set({ contextItems: items }),

    settingsVersion: 0,
    incrementSettingsVersion: () => set((state) => ({ settingsVersion: state.settingsVersion + 1 })),

    pendingEditorSaveFlusher: null,
    setPendingEditorSaveFlusher: (flusher) => set({ pendingEditorSaveFlusher: typeof flusher === 'function' ? flusher : null }),
    flushPendingEditorSave: async () => {
        const flusher = get().pendingEditorSaveFlusher;
        if (typeof flusher !== 'function') return { changed: false };
        return await flusher();
    },

    pendingLocalSaveFlusher: null,
    setPendingLocalSaveFlusher: (flusher) => set({ pendingLocalSaveFlusher: typeof flusher === 'function' ? flusher : null }),
    flushPendingLocalSave: async () => {
        const flusher = get().pendingLocalSaveFlusher;
        if (typeof flusher !== 'function') return { changed: false };
        return await flusher();
    },

    // --- AI Chat & Generation State ---
    sessionStore: { activeSessionId: null, sessions: [] },
    setSessionStore: (action) => set((state) => ({ sessionStore: typeof action === 'function' ? action(state.sessionStore) : action })),

    chatStreaming: false,
    setChatStreaming: (streaming) => set({ chatStreaming: streaming }),

    generationArchive: [],
    setGenerationArchive: (archive) => set({ generationArchive: typeof archive === 'function' ? archive(get().generationArchive) : archive }),
    addGenerationArchive: (record) => set((state) => ({ generationArchive: [...state.generationArchive, record] })),
}));

const EMPTY_SELECTOR = () => null;

// ============================================================
// 自动追踪 hook — 组件只在实际访问的属性变化时重渲染
//
// 原理：
// 1. 返回一个 Proxy 代理 state — 记录组件访问了哪些属性
// 2. 订阅 store —— 只在被追踪的属性变化时触发 forceUpdate
// 3. 组件从不接触 showSettings → showSettings 变化不重渲染
//
// 效果：
//   Sidebar 访问 chapters, setShowSettings 等
//   showSettings 变化 → Sidebar 不重渲染（setShowSettings 是函数引用，不变）
//   chapters 变化 → Sidebar 重渲染
// ============================================================
function useTrackedAppStore() {
    // -- 自动追踪模式 --
    const [, forceRender] = useState(0);
    const accessedKeysRef = useRef(new Set());
    const proxyRef = useRef(null);
    const stateRef = useRef(store.getState());

    // 订阅 store — 只在被追踪的属性变化时触发重渲染
    useEffect(() => {
        const unsub = store.subscribe((newState, prevState) => {
            const keys = accessedKeysRef.current;
            for (const key of keys) {
                if (newState[key] !== prevState[key]) {
                    stateRef.current = newState;
                    forceRender(c => c + 1);
                    return;
                }
            }
            // 没有被追踪的属性变化 —— 不更新，不重渲染
            stateRef.current = newState;
        });
        return unsub;
    }, []);

    // 每次 render 重新创建 Proxy 以追踪新的访问
    const state = store.getState();
    stateRef.current = state;
    const accessed = new Set();
    accessedKeysRef.current = accessed;

    const proxy = new Proxy(state, {
        get(target, prop) {
            if (typeof prop === 'string') {
                accessed.add(prop);
            }
            return target[prop];
        },
    });

    return proxy;
}

export function useAppStore(selector) {
    // Always call the same hooks in the same order. Selector users subscribe to
    // zustand directly; non-selector users get the tracked proxy below.
    const selectedState = store(selector || EMPTY_SELECTOR);
    const trackedState = useTrackedAppStore();

    if (selector) return selectedState;
    return trackedState;
}

// 保留静态方法供非组件代码使用
useAppStore.getState = store.getState;
useAppStore.setState = store.setState;
useAppStore.subscribe = store.subscribe;
