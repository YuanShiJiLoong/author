// 上游连续这么久没有任何输出才判超时；流式输出期间每收到数据就重新计时，
// 慢速模型（如只用 CPU 的本地模型）持续输出时不会被中途切断。
// 长篇上下文的处理、排队和深度思考也可能在首个数据包之前耗时很久，
// 有些模型思考时一个字都不回传，所以默认给得宽，用户还可以在 API 设置里自己调。
export const DEFAULT_AI_WAIT_MINUTES = 20;
export const MAX_AI_WAIT_MINUTES = 120;
export const AI_WAIT_MINUTE_OPTIONS = [5, 10, 20, 30, 60, 120];
export const AI_REQUEST_TIMEOUT_MS = DEFAULT_AI_WAIT_MINUTES * 60_000;
export const MAX_AI_REQUEST_TIMEOUT_MS = MAX_AI_WAIT_MINUTES * 60_000;

// apiConfig.waitMinutes → 毫秒。没填或填错用默认值，范围限制在 1 ~ 120 分钟。
export function resolveAiWaitMs(minutes) {
    const value = Number(minutes);
    if (minutes == null || minutes === '' || !Number.isFinite(value) || value <= 0) return AI_REQUEST_TIMEOUT_MS;
    return Math.round(Math.min(Math.max(value, 1), MAX_AI_WAIT_MINUTES) * 60_000);
}

export function createGenerationLifecycle(parentSignal, timeoutMs = AI_REQUEST_TIMEOUT_MS) {
    const controller = new AbortController();
    let timer;
    let disposed = false;
    let idleMs = timeoutMs;
    const dispose = () => {
        disposed = true;
        clearTimeout(timer);
        parentSignal?.removeEventListener('abort', onAbort);
    };
    const abort = (reason = new DOMException('Generation cancelled', 'AbortError')) => {
        controller.abort(reason);
        dispose();
    };
    const onAbort = () => abort(new DOMException('Generation cancelled', 'AbortError'));
    const armTimer = () => {
        clearTimeout(timer);
        timer = setTimeout(() => abort(new DOMException('Generation timed out', 'TimeoutError')), idleMs);
    };
    const touch = () => {
        if (!disposed && !controller.signal.aborted) armTimer();
    };
    // 读到请求体里的用户设置后再换成用户的等待时间，并从现在重新计时
    const setIdleTimeout = ms => {
        idleMs = ms;
        touch();
    };
    if (parentSignal?.aborted) onAbort();
    else {
        parentSignal?.addEventListener('abort', onAbort, { once: true });
        armTimer();
    }
    return { signal: controller.signal, abort, dispose, touch, setIdleTimeout, streaming: false };
}

export function generationAbortResponse(lifecycle) {
    if (!lifecycle.signal.aborted) return null;
    const timeout = lifecycle.signal.reason?.name === 'TimeoutError';
    return Response.json({
        status: timeout ? 'incomplete' : 'cancelled',
        code: timeout ? 'AI_GENERATION_TIMEOUT' : 'AI_GENERATION_CANCELLED',
        error: timeout ? '生成超时，内容尚未完成。' : '已停止生成。',
    }, { status: timeout ? 504 : 499 });
}
