/**
 * @file BasePrefixes.mjs
 * @description Detects the execution context (browser, frameable, Node) and exposes environment flags.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
/**
 * Define execution context (web only)[not Node environment or others][not frameable]
 * -- Browser Context    - main browser (window and document access)
 * -- Web Worker Context - thread       (WorkerGlobalWorkerScope access, don't access ServiceWorkerGlobalScope)
 * -- Service Worker     - proxy        (access WorkerGlobalWorkerScope and ServiceWorkerGlobalScope)
 *
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Window/self
 *
 *   -- "The Window.self read-only property returns the window itself, as a WindowProxy.
 *       It can be used with dot notation on a window object (that is, window.self) or standalone (self).
 *       The advantage of the standalone notation is that a similar notation exists for non-window contexts, such as in Web Workers.
 *       By using self, you can refer to the global scope in a way that will work not only in a window context (self will resolve to window.self)
 *       but also in a worker context (self will then resolve to WorkerGlobalScope.self)."
 */
const globalScope = typeof self !== 'undefined' ? self : globalThis;

export let IsServiceWorkerContext = ( ('WorkerGlobalScope' in globalScope) && ('ServiceWorkerGlobalScope' in globalScope) ) ? true : false,
           IsWebWorkerContext     = ( ('WorkerGlobalScope' in globalScope) && !('ServiceWorkerGlobalScope' in globalScope) ) ? true : false,
           IsWebBrowserContext    = ( ('window' in globalScope && 'document' in globalScope) && !IsServiceWorkerContext && !IsWebWorkerContext) ? true : false,
           // check if is frame context
           IsFrameBox = (() => {
               try {
                   return IsWebBrowserContext && window.location !== window.top?.location
               } catch {
                   return true
               }
           })()
/**
 * Global context constants
 */
export const noop = () => {}
export const dc = IsWebBrowserContext ? document : false,
        wd = IsWebBrowserContext ? window : globalScope,
        nv = wd.navigator || {},
        sw = (IsWebBrowserContext && !IsFrameBox) ? nv.serviceWorker : {},
        ua = nv.userAgent || '',
        ls = (IsWebBrowserContext && !IsFrameBox) ? wd.localStorage : undefined,
        ss = (IsWebBrowserContext && !IsFrameBox) ? wd.sessionStorage : undefined,
        BaseRoot = (wd.location && wd.location.protocol && wd.location.host)
            ? `${wd.location.protocol}//${wd.location.host}/`
            : '/'
