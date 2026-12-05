/**
 * 带代理支持的 fetch 封装
 * Node.js Runtime 下，如果指定了 proxyUrl，使用 undici 的 ProxyAgent
 */
import { Agent } from 'undici';
import { MAX_AI_REQUEST_TIMEOUT_MS } from './ai-request-lifecycle.js';
import {
    assertSafeOutboundUrl,
    isPrivateNetworkAllowedByDeployment,
    OutboundRequestBlockedError,
    redactSensitiveText,
    rejectOfficialProxy,
    secureDnsLookup,
} from './server-security.mjs';

let secureDispatcher, secureLongWaitDispatcher, longWaitDispatcher;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECTS = 5;
// undici 默认等响应头、等下一段数据各只给 5 分钟，思考很久的模型会被它先掐断。
// AI 请求（policy.longWait）的等待时间由调用方的计时器按用户设置管，这里只留一个兜底上限。
const LONG_WAIT_TIMEOUTS = { headersTimeout: MAX_AI_REQUEST_TIMEOUT_MS, bodyTimeout: MAX_AI_REQUEST_TIMEOUT_MS };

// AI 生成请求传这个：等待交给调用方按用户设置计时，不让 undici 的 5 分钟默认值提前掐断
export const AI_FETCH_POLICY = Object.freeze({ longWait: true });

function getSecureDispatcher(longWait) {
    if (longWait) {
        secureLongWaitDispatcher ||= new Agent({ connect: { lookup: secureDnsLookup }, ...LONG_WAIT_TIMEOUTS });
        return secureLongWaitDispatcher;
    }
    secureDispatcher ||= new Agent({ connect: { lookup: secureDnsLookup } });
    return secureDispatcher;
}

function getLongWaitDispatcher() {
    longWaitDispatcher ||= new Agent(LONG_WAIT_TIMEOUTS);
    return longWaitDispatcher;
}

async function fetchPublicUrl(url, options, longWait) {
    let currentUrl = url;
    let requestOptions = { ...options };
    const redirectMode = options.redirect || 'follow';
    if (!['follow', 'manual', 'error'].includes(redirectMode)) throw new TypeError('Invalid redirect mode');

    for (let count = 0; ; count++) {
        options.signal?.throwIfAborted();
        // Every hop is validated here and again by the connection DNS hook.
        currentUrl = await assertSafeOutboundUrl(currentUrl);
        const response = await fetch(currentUrl, {
            ...requestOptions, redirect: 'manual', dispatcher: getSecureDispatcher(longWait),
        });
        if (!REDIRECT_STATUSES.has(response.status) || redirectMode === 'manual') return response;
        const location = response.headers.get('location');
        if (location === null) return response;

        // Release the intermediate response even when its next URL is blocked.
        await response.body?.cancel().catch(() => {});
        if (redirectMode === 'error') throw new OutboundRequestBlockedError('API 地址发生跳转，请直接填写最终地址');
        if (count >= MAX_REDIRECTS) throw new OutboundRequestBlockedError('API 地址跳转次数过多，请检查地址配置');

        let nextUrl;
        try { nextUrl = new URL(location, currentUrl); }
        catch { throw new OutboundRequestBlockedError('API 返回了无效的跳转地址'); }
        // These requests may carry provider-specific keys or manuscript bodies.
        // Keep same-origin redirects, but never forward them to another origin.
        if (nextUrl.origin !== currentUrl.origin) {
            throw new OutboundRequestBlockedError('API 地址跳转到了其他站点，请直接填写最终地址');
        }

        const method = String(requestOptions.method || 'GET').toUpperCase();
        if (((response.status === 301 || response.status === 302) && method === 'POST')
            || (response.status === 303 && method !== 'GET' && method !== 'HEAD')) {
            const headers = new Headers(requestOptions.headers);
            for (const name of ['content-encoding', 'content-language', 'content-location', 'content-type', 'content-length']) headers.delete(name);
            requestOptions = { ...requestOptions, method: 'GET', body: undefined, headers };
        } else if (requestOptions.body?.getReader || requestOptions.body?.[Symbol.asyncIterator]) {
            throw new OutboundRequestBlockedError('此请求无法在跳转后重新发送，请直接填写最终地址');
        }
        currentUrl = nextUrl;
    }
}

export async function proxyFetch(url, options = {}, proxyUrl, policy = {}) {
    options.signal?.throwIfAborted();
    // Electron's proxy.js gate authenticates every request with a per-launch
    // HttpOnly capability before route code can run. Other deployments stay
    // public-network-only unless a narrowly scoped caller opts in, or a trusted
    // self-hosted operator sets AUTHOR_ALLOW_PRIVATE_NETWORK (ignored on official web).
    const allowPrivateNetwork = policy?.allowPrivateNetwork === true
        || Boolean(process.env.AUTHOR_DESKTOP_CAPABILITY)
        || isPrivateNetworkAllowedByDeployment();
    const longWait = policy?.longWait === true;
    if (!allowPrivateNetwork) {
        rejectOfficialProxy(proxyUrl);
        if (String(proxyUrl || '').trim()) {
            throw new OutboundRequestBlockedError('服务端默认不允许使用自定义 HTTP 代理；不需要代理请清空代理地址，自部署确实要用时，请设置环境变量 AUTHOR_ALLOW_PRIVATE_NETWORK=1 后重启');
        }
        return fetchPublicUrl(url, options, longWait);
    }

    await assertSafeOutboundUrl(url, { allowPrivateNetwork: true });
    const directOptions = longWait ? { ...options, dispatcher: getLongWaitDispatcher() } : options;

    if (proxyUrl) {
        try {
            const { ProxyAgent } = await import('undici');
            const agent = new ProxyAgent(longWait ? { uri: proxyUrl, ...LONG_WAIT_TIMEOUTS } : proxyUrl);
            return fetch(url, { ...options, dispatcher: agent });
        } catch (e) {
            console.warn('[proxy-fetch] ProxyAgent 创建失败，回退到直连:', redactSensitiveText(e?.message || e, 200));
            return fetch(url, directOptions);
        }
    }
    return fetch(url, directOptions);
}
