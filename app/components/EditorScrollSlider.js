'use client';

import { useEffect, useRef } from 'react';
import {
    getScrollJump, getScrollTopForThumb, getSliderLeft, getSliderThumb, getVisibleEditorRight,
} from '../lib/editor-scroll';

// 弹窗（设定集、帮助等）会盖住整个窗口；这时快捷键不去动后面的正文。
function isEditorReachable(container) {
    const rect = container.getBoundingClientRect();
    const points = [
        [rect.left + 4, rect.top + 4],
        [rect.left + 4, rect.bottom - 4],
        [(rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2],
    ];
    return points.some(([x, y]) => document.elementFromPoint(x, y)?.closest('.content-row'));
}

/**
 * 贴着正文右边的滚动滑块，代替窗口边上的原生滚动条。
 * 位置直接写到元素样式上，不走 React 状态，滚动时不会带着编辑器重新渲染。
 */
export default function EditorScrollSlider({ containerRef, workspaceRef, title }) {
    const trackRef = useRef(null);
    const thumbRef = useRef(null);
    const grabOffsetRef = useRef(null); // 拖动中：按下的位置离滑块顶端多远

    useEffect(() => {
        const container = containerRef.current;
        const workspace = workspaceRef.current;
        const track = trackRef.current;
        const thumb = thumbRef.current;
        if (!container || !workspace || !track || !thumb) return;

        const placeThumb = () => {
            const next = getSliderThumb({
                scrollTop: container.scrollTop,
                scrollHeight: container.scrollHeight,
                clientHeight: container.clientHeight,
                trackHeight: container.clientHeight,
            });
            track.style.visibility = next ? 'visible' : 'hidden';
            if (!next) return;
            thumb.style.height = `${next.height}px`;
            thumb.style.transform = `translateY(${next.top}px)`;
        };

        const placeTrack = () => {
            const origin = container.parentElement.getBoundingClientRect();
            const left = getSliderLeft({
                pageRight: workspace.getBoundingClientRect().right - origin.left,
                visibleRight: getVisibleEditorRight(container) - origin.left,
            });
            track.style.left = `${left}px`;
            track.style.top = `${container.getBoundingClientRect().top - origin.top}px`;
            track.style.height = `${container.clientHeight}px`;
            placeThumb();
        };

        let frame = 0;
        const schedule = () => {
            if (frame) return;
            frame = requestAnimationFrame(() => {
                frame = 0;
                placeTrack();
            });
        };

        placeTrack();
        container.addEventListener('scroll', placeThumb, { passive: true });
        const sizeObserver = new ResizeObserver(schedule);
        sizeObserver.observe(container);
        sizeObserver.observe(workspace);
        // AI 助手开关、切换“挤开 / 浮在上面”、拖动宽度，都会改这里的 class 或 style
        const layoutObserver = new MutationObserver(schedule);
        const appLayout = container.closest('.app-layout');
        if (appLayout) layoutObserver.observe(appLayout, { attributes: true, attributeFilter: ['class', 'style'] });

        return () => {
            if (frame) cancelAnimationFrame(frame);
            container.removeEventListener('scroll', placeThumb);
            sizeObserver.disconnect();
            layoutObserver.disconnect();
        };
    }, [containerRef, workspaceRef]);

    // Alt+↑ 到开头、Alt+↓ 到结尾：只翻页面，不动光标；在 AI 输入框里按也有效。
    useEffect(() => {
        const onKeyDown = (event) => {
            const jump = getScrollJump(event);
            const container = containerRef.current;
            // 下拉框里 Alt+↓ 是展开选项，留给它
            if (!jump || !container || event.target?.closest?.('select')) return;
            if (!isEditorReachable(container)) return;
            event.preventDefault();
            event.stopPropagation();
            container.scrollTop = jump === 'top' ? 0 : container.scrollHeight;
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [containerRef]);

    const dragTo = (clientY) => {
        const container = containerRef.current;
        const track = trackRef.current;
        if (!container || !track) return;
        container.scrollTop = getScrollTopForThumb({
            thumbTop: clientY - track.getBoundingClientRect().top - grabOffsetRef.current,
            thumbHeight: thumbRef.current.offsetHeight,
            trackHeight: track.clientHeight,
            scrollHeight: container.scrollHeight,
            clientHeight: container.clientHeight,
        });
    };

    const endDrag = () => {
        grabOffsetRef.current = null;
        trackRef.current?.classList.remove('dragging');
    };

    return (
        <div
            ref={trackRef}
            className="editor-scroll-slider"
            title={title}
            aria-hidden="true"
            onMouseDown={(event) => event.preventDefault() /* 拖滑块不抢走正文里的光标 */}
            onPointerDown={(event) => {
                if (event.button !== 0) return;
                const thumbRect = thumbRef.current.getBoundingClientRect();
                const onThumb = event.clientY >= thumbRect.top && event.clientY <= thumbRect.bottom;
                grabOffsetRef.current = onThumb ? event.clientY - thumbRect.top : thumbRect.height / 2;
                event.currentTarget.setPointerCapture(event.pointerId);
                event.currentTarget.classList.add('dragging');
                // 点在滑块外面：直接跳到那里，接着还能继续拖
                if (!onThumb) dragTo(event.clientY);
            }}
            onPointerMove={(event) => {
                if (grabOffsetRef.current !== null) dragTo(event.clientY);
            }}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onLostPointerCapture={endDrag}
            onWheel={(event) => {
                if (event.ctrlKey) return;
                const container = containerRef.current;
                const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? container.clientHeight : 1;
                container.scrollTop += event.deltaY * unit;
            }}
        >
            <div ref={thumbRef} className="editor-scroll-slider-thumb" />
        </div>
    );
}
