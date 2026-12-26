// 正文旁边的滚动滑块：放在哪、多高、拖到某处对应滚到哪；以及“到开头 / 到结尾”快捷键。

export const SCROLL_SLIDER_WIDTH = 14;
// 滑块离纸张右边的距离
const PAGE_GAP = 4;
// 可见区域最右边留给“调整 AI 助手宽度”的拖拽条（5px），滑块不能压上去
const RESIZE_HANDLE_RESERVE = 6;
// 章节再长，滑块也要够大、抓得住
const MIN_THUMB_HEIGHT = 44;

/** 滑块靠右放时占掉的宽度；备注卡片要让开这么多。 */
export const SCROLL_SLIDER_SPACE = SCROLL_SLIDER_WIDTH + RESIZE_HANDLE_RESERVE;

/** 滑块的左边位置：贴着纸张右边；右边空隙不够时往里收，始终露在外面。 */
export function getSliderLeft({ pageRight, visibleRight }) {
    return Math.max(0, Math.min(pageRight + PAGE_GAP, visibleRight - SCROLL_SLIDER_SPACE));
}

/** 滑块的高度和位置；正文一屏就放得下时返回 null。 */
export function getSliderThumb({ scrollTop, scrollHeight, clientHeight, trackHeight }) {
    const range = scrollHeight - clientHeight;
    if (!(range > 1) || !(trackHeight > 0)) return null;
    const height = Math.min(trackHeight, Math.max(MIN_THUMB_HEIGHT, trackHeight * clientHeight / scrollHeight));
    const progress = Math.min(1, Math.max(0, scrollTop / range));
    return { top: progress * (trackHeight - height), height };
}

/** 滑块顶端拖到 thumbTop 时，正文该滚到哪里。 */
export function getScrollTopForThumb({ thumbTop, thumbHeight, trackHeight, scrollHeight, clientHeight }) {
    const travel = trackHeight - thumbHeight;
    if (!(travel > 0)) return 0;
    const progress = Math.min(1, Math.max(0, thumbTop / travel));
    return progress * Math.max(0, scrollHeight - clientHeight);
}

/** Alt+↑ 返回 'top'，Alt+↓ 返回 'bottom'，其他按键返回 null。 */
export function getScrollJump(event) {
    if (!event?.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return null;
    // 优先认键位：Windows 上 Alt 加小键盘是输入特殊字符，不能当成方向键
    const key = event.code || event.key;
    if (key === 'ArrowUp') return 'top';
    if (key === 'ArrowDown') return 'bottom';
    return null;
}

/** 正文区域真正看得见的右边界：AI 助手浮在正文上面时，要扣掉被它挡住的部分。 */
export function getVisibleEditorRight(container) {
    const right = container.getBoundingClientRect().right;
    const appLayout = container.closest('.app-layout');
    if (!appLayout?.classList.contains('ai-open') || !appLayout.classList.contains('ai-overlay')) return right;
    // 用布局宽度算，不用当前位置：面板滑入的动画还没走完时也是对的
    const aiWidth = appLayout.querySelector('.ai-sidebar:not(.collapsed)')?.offsetWidth || 0;
    return aiWidth > 0 ? Math.min(right, container.parentElement.getBoundingClientRect().right - aiWidth) : right;
}
