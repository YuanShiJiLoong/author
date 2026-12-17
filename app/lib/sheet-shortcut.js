// 一键切换“电子表格”外观的快捷键：存成什么样、哪些组合能用、怎么显示。
// 按键用 KeyboardEvent.code 记，换输入法或键盘布局（如俄文）也能认出来。
// 存法："Alt+KeyX"、"Ctrl+Shift+KeyX"、"F2"（修饰键固定顺序 Meta、Ctrl、Alt、Shift）。

export const SHEET_SHORTCUT_STORAGE_KEY = 'author-sheet-shortcut';
export const DEFAULT_SHEET_SHORTCUT = 'Alt+KeyX';

const MODIFIERS = ['Meta', 'Ctrl', 'Alt', 'Shift'];
const MODIFIER_CODES = /^(?:Shift|Control|Alt|Meta|OS)(?:Left|Right)?$/;
const FUNCTION_KEY = /^F([1-9]|1[0-2])$/;
// 会和浏览器或系统冲突的功能键：帮助、刷新、地址栏、光标浏览、全屏、开发者工具
const RESERVED_FUNCTION_KEYS = new Set(['F1', 'F5', 'F6', 'F7', 'F11', 'F12']);
// 这些键要么用来打字和移动光标，要么系统会抢走
const UNUSABLE_CODES = new Set([
    'Tab', 'Escape', 'Enter', 'NumpadEnter', 'Backspace', 'Delete', 'Space', 'CapsLock',
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown',
    'ContextMenu', 'NumLock', 'ScrollLock', 'Pause', 'PrintScreen',
]);
// 浏览器拦不住的窗口、标签页操作：Ctrl（或 ⌘）+ Shift + N、T、W、Q，以及 Alt+F4。
// 按规则判断而不是列出整串组合，免得被密钥扫描误认成密钥。
function isBrowserReserved({ ctrl, alt, shift, meta, code }) {
    if (code === 'F4') return alt && !ctrl && !shift && !meta;
    const letter = /^Key([A-Z])$/.exec(code)?.[1];
    return !!letter && 'NTWQ'.includes(letter) && shift && !alt && (ctrl || meta);
}

const PUNCTUATION_LABELS = {
    Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
    Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/',
};

// 按键的物理位置。个别情况（远程桌面、虚拟键盘、自动化工具）拿不到时，用按出来的字符推回去。
function eventCode(event) {
    if (event.code) return event.code;
    const key = event.key || '';
    if (/^[a-z]$/i.test(key)) return `Key${key.toUpperCase()}`;
    if (/^\d$/.test(key)) return `Digit${key}`;
    if (key === ' ') return 'Space';
    const punctuation = Object.entries(PUNCTUATION_LABELS).find(([, label]) => label === key);
    if (punctuation) return punctuation[0];
    // F2、Escape、Enter、Control 这类有名字的键，名字就是键位
    return key.length > 1 ? key : '';
}

function buildShortcut({ ctrl, alt, shift, meta, code }) {
    const parts = [];
    if (meta) parts.push('Meta');
    if (ctrl) parts.push('Ctrl');
    if (alt) parts.push('Alt');
    if (shift) parts.push('Shift');
    parts.push(code);
    return parts.join('+');
}

/** 把存下来的字符串拆开；格式不对返回 null。 */
export function parseShortcut(value) {
    if (typeof value !== 'string' || !value) return null;
    const parts = value.split('+');
    const code = parts.pop();
    if (!code || MODIFIERS.includes(code) || MODIFIER_CODES.test(code)) return null;
    const mods = new Set(parts);
    if (parts.some(part => !MODIFIERS.includes(part)) || mods.size !== parts.length) return null;
    const shortcut = { ctrl: mods.has('Ctrl'), alt: mods.has('Alt'), shift: mods.has('Shift'), meta: mods.has('Meta'), code };
    // 只认规范顺序写出来的，避免同一个组合有两种存法
    return buildShortcut(shortcut) === value ? shortcut : null;
}

/** 读存档；没存过或存坏了就用默认值。 */
export function normalizeSheetShortcut(value) {
    const shortcut = parseShortcut(value);
    return shortcut && checkShortcut(shortcut) === null ? value : DEFAULT_SHEET_SHORTCUT;
}

// 能不能用：能用返回 null，不能用返回原因
function checkShortcut(shortcut) {
    const { ctrl, alt, shift, meta, code } = shortcut;
    if (UNUSABLE_CODES.has(code)) return 'unusable';
    if (RESERVED_FUNCTION_KEYS.has(code)) return 'reserved';
    const hasCommand = ctrl || alt || meta;
    if (!hasCommand) {
        // 不带 Ctrl/Alt/⌘ 时只能用功能键，否则会挡住打字
        return FUNCTION_KEY.test(code) ? null : 'typing';
    }
    // 只按 Ctrl 或 ⌘ 加字母、数字：撤销、复制、粘贴、加粗等常用操作都在这里
    if ((ctrl || meta) && !alt && !shift && /^(?:Key[A-Z]|Digit\d)$/.test(code)) return 'reserved';
    if (isBrowserReserved(shortcut)) return 'reserved';
    return null;
}

/**
 * 录快捷键时，从一次按键里读出组合。
 * 返回 { pending: true }（只按了修饰键，还在等）、{ error }（这个组合不能用）或 { shortcut }（存这个字符串）。
 */
export function shortcutFromEvent(event) {
    const code = event ? eventCode(event) : '';
    if (!code || MODIFIER_CODES.test(code)) return { pending: true };
    const shortcut = { ctrl: !!event.ctrlKey, alt: !!event.altKey, shift: !!event.shiftKey, meta: !!event.metaKey, code };
    const error = checkShortcut(shortcut);
    if (error) return { error };
    return { shortcut: buildShortcut(shortcut) };
}

/** 这次按键是不是设好的快捷键。修饰键要完全一致，避免 Alt+X 和 Ctrl+Alt+X 混在一起。 */
export function matchesShortcut(event, value) {
    const shortcut = parseShortcut(value);
    if (!shortcut || !event) return false;
    return eventCode(event) === shortcut.code
        && !!event.ctrlKey === shortcut.ctrl
        && !!event.altKey === shortcut.alt
        && !!event.shiftKey === shortcut.shift
        && !!event.metaKey === shortcut.meta;
}

function keyLabel(code) {
    if (/^Key[A-Z]$/.test(code)) return code.slice(3);
    if (/^Digit\d$/.test(code)) return code.slice(5);
    if (/^Numpad\d$/.test(code)) return `Num${code.slice(6)}`;
    return PUNCTUATION_LABELS[code] || code;
}

/** 给人看的写法，如 “Alt+X”；Mac 上写 “Option+X”“⌘+Shift+X”。 */
export function formatShortcut(value, { mac = false } = {}) {
    const shortcut = parseShortcut(value);
    if (!shortcut) return '';
    const parts = [];
    if (shortcut.meta) parts.push(mac ? '⌘' : 'Win');
    if (shortcut.ctrl) parts.push('Ctrl');
    if (shortcut.alt) parts.push(mac ? 'Option' : 'Alt');
    if (shortcut.shift) parts.push('Shift');
    parts.push(keyLabel(shortcut.code));
    return parts.join('+');
}
