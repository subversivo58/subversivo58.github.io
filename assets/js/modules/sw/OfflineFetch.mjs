/**
 * @file OfflineFetch.mjs
 * @description Network-first strategy of the Service Worker. Same-origin GET requests try the network first. When the user has enabled the offline copy, each successful response is stored in the offline cache. When the network fails, the stored copy is returned.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
import { getDatabase } from "./SwCore.mjs";
import { OFFLINE_CACHE_NAME } from "../lib/OfflineCache.mjs";

/**
 * Path prefixes that are never stored, even when the offline copy is enabled.
 * Administration pages depend on the GitHub session and must always come from the network.
 * @type {string[]}
 */
const NO_CACHE_PREFIXES = ["/admin", "/admin-auth/"];

/**
 * Reads the offline flag from the user preferences in IndexedDB.
 * @description Reads from IndexedDB on every call, because the Service Worker can be stopped between events and must not keep the value in memory.
 * @return {Promise<boolean>} True when the user enabled the offline copy.
 */
async function isOfflineEnabled() {
    const database = await getDatabase();
    const offlineStorage = await database.read({
        tbn: "config",
        tbk: "offlineStorage"
    });
    return offlineStorage?.enabled === true;
}

/**
 * Decides whether a response may be stored in the offline cache.
 * @param {Request} request - The original request.
 * @param {Response} response - The network response.
 * @return {boolean} True when the response is a successful same-origin GET outside the excluded paths.
 */
function isStorable(request, response) {
    if (request.method !== "GET") return false;
    if (!response.ok || response.type !== "basic") return false;

    const { pathname } = new URL(request.url);
    return !NO_CACHE_PREFIXES.some(prefix => pathname.startsWith(prefix));
}

/**
 * Checks whether the stored copy is the same version as the network response.
 * @description Compares the ETag when the server sends one, otherwise the Last-Modified header. Without either header, the versions cannot be compared and the response is treated as changed.
 * @param {Response} stored - The copy in the offline cache.
 * @param {Response} response - The network response.
 * @return {boolean} True when the stored copy matches the network response.
 */
function isSameVersion(stored, response) {
    const etag = response.headers.get("ETag");
    if (etag) return stored.headers.get("ETag") === etag;

    const lastModified = response.headers.get("Last-Modified");
    if (lastModified) return stored.headers.get("Last-Modified") === lastModified;

    return false;
}

/**
 * Stores the network response in the offline cache, only when it changed.
 * @description The download already happened. When the stored copy has the same version, nothing is cloned or written. When it changed, or there is no copy, the response is cloned and written in the background.
 * @param {FetchEvent} event - The fetch event, used to extend the Service Worker lifetime.
 * @param {Request} request - The request used as the cache key.
 * @param {Response} response - The network response, still unread.
 * @return {Promise<void>}
 */
async function storeIfChanged(event, request, response) {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    const stored = await cache.match(request);

    if (stored && isSameVersion(stored, response)) return;

    event.waitUntil(cache.put(request, response.clone()));
}

/**
 * Finds the stored copy of a request.
 * @description Tries the exact request first. For a URL ending in "/" (the site root), it also tries the same path with "index.html", because the offline install stores the file under that name.
 * @param {Cache} cache - The offline cache.
 * @param {Request} request - The incoming request.
 * @return {Promise<Response|undefined>}
 */
async function matchStored(cache, request) {
    const direct = await cache.match(request);
    if (direct) return direct;

    const url = new URL(request.url);
    if (url.pathname.endsWith("/")) {
        url.pathname += "index.html";
        return cache.match(url.href);
    }

    return undefined;
}

/**
 * Builds the offline "not found" response for a navigation with no stored copy.
 * @description Returns the stored /404.html with status 404, so an unknown page looks the same offline as online. Returns undefined when the 404 page is not stored.
 * @param {Cache} cache - The offline cache.
 * @return {Promise<Response|undefined>}
 */
async function notFoundResponse(cache) {
    const page = await cache.match("/404.html");
    if (!page) return undefined;

    return new Response(await page.blob(), {
        status: 404,
        statusText: "Not Found",
        headers: page.headers
    });
}

/**
 * Handles a same-origin GET request with the network-first strategy.
 * @description The network response is returned as soon as it arrives. When the offline copy is enabled, the store runs in event.waitUntil, so the Service Worker stays alive until it completes. When the network fails, the stored copy is returned; if there is none, the original network error is thrown.
 * @param {FetchEvent} event - The fetch event, used to extend the Service Worker lifetime.
 * @param {Request} request - The incoming request.
 * @return {Promise<Response>}
 * @throws {TypeError} When the network fails and there is no stored copy.
 */
async function networkFirst(event, request) {
    const offlineEnabled = await isOfflineEnabled().catch(() => false);

    // Without the user's choice the site works as usual: network only, nothing stored or read from the cache.
    if (!offlineEnabled) return fetch(request);

    try {
        const response = await fetch(request);

        if (isStorable(request, response)) {
            await storeIfChanged(event, request, response);
        }

        return response;
    } catch (error) {
        const cache = await caches.open(OFFLINE_CACHE_NAME);
        const stored = await matchStored(cache, request);

        if (stored) return stored;

        // Unknown page while offline: serve the stored 404 page, as the site does online.
        if (request.mode === "navigate") {
            const notFound = await notFoundResponse(cache);
            if (notFound) return notFound;
        }

        throw error;
    }
}

export { networkFirst, isOfflineEnabled, isStorable };
