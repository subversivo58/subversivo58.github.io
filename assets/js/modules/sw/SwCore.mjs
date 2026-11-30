/**
 * @file SwCore.mjs
 * @description Shared Service Worker router, HTTP response helpers and IndexedDB/settings access.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
import AWIndexedDB from "../lib/AwesomeIndexedDB.mjs";
import { OFFLINE_CACHE_NAME } from "../lib/OfflineCache.mjs";

const Routes = new Map();

/**
 * Registers a route handler for a pathname.
 * @param {string} path
 * @param {Function} handler
 */
function RegisterRoute(path, handler) {
    Routes.set(path, handler);
}

/**
 * Matches an incoming request pathname against registered routes.
 * @param {Request} request
 * @return {*|null}
 */
function Router(request) {
    const url = new URL(request.url);
    const handler = Routes.get(url.pathname);
    if (!handler) return null;
    return handler(request);
}

/**
 * Creates a non-cached UTF-8 HTML response.
 * @param {string} html
 * @param {number} [status=200]
 * @return {Response}
 */
function htmlResponse(html, status = 200) {
    return new Response(html, {
        status,
        headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store"
        }
    });
}

/**
 * Creates a non-cached JSON response with security headers.
 * @param {*} body
 * @param {number} [status=200]
 * @return {Response}
 */
function jsonResponse(body, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            Pragma: "no-cache",
            "X-Content-Type-Options": "nosniff"
        }
    });
}

/**
 * Checks whether the request URL and Origin header match the Service Worker origin.
 * @param {Request} request
 * @return {boolean}
 */
function isSameOrigin(request) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");

    return (
        url.origin === self.location.origin &&
        (!origin || origin === self.location.origin)
    );
}

let settingsPromise = null;
let databasePromise = null;
let databaseConnection = null;

const CONFIG_PATH = "/config/settings.json";

/**
 * Reads settings.json from the offline cache, used when the network is unavailable.
 * @param {Error} error - The network error, rethrown when there is no cached copy.
 * @return {Promise<Object>}
 */
async function readCachedSettings(error) {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    const cached = await cache.match(CONFIG_PATH);
    if (!cached) throw error;
    return cached.json();
}

/**
 * Loads settings.json for the Service Worker lifecycle.
 * @description Tries the network first and falls back to the offline cache, so the database can still be opened without connection.
 * @return {Promise<Object>}
 */
function loadSettings() {
    if (!settingsPromise) {
        settingsPromise = fetch(
            new URL(CONFIG_PATH, self.location.origin),
            { cache: "no-store" }
        )
            .then(response => {
                if (!response.ok)
                    throw new Error(`settings.json (${response.status})`);
                return response.json();
            })
            .catch(readCachedSettings);
        settingsPromise.catch(() => {
            settingsPromise = null;
        });
    }
    return settingsPromise;
}

/**
 * Opens or reuses the main IndexedDB connection configured in settings.json.
 * @return {Promise<Object>}
 */
function getDatabase() {
    if (
        databaseConnection &&
        (!databaseConnection.db || !databaseConnection.opened)
    ) {
        databasePromise = null;
        databaseConnection = null;
    }

    if (!databasePromise) {
        databasePromise = loadSettings().then(async settings => {
            const database = settings.database;
            const connection = new AWIndexedDB(
                database.name,
                database.version,
                false
            );
            databaseConnection = connection;

            const db = await connection.open(database.indexed);

            db.onChange(event => {
                if (event?.type === "deleted") {
                    databasePromise = null;
                    databaseConnection = null;
                }
            });

            return db;
        });
        databasePromise.catch(() => {
            databasePromise = null;
            databaseConnection = null;
        });
    }
    return databasePromise;
}

/**
 * Appends an entry to a list stored in the database under a given key.
 * The read, the change and the write run inside one "readwrite" transaction, so
 * concurrent submissions cannot overwrite each other: each one sees the latest list.
 * @param {string} store - Object Store name.
 * @param {string} key - Record key.
 * @param {Object} entry - Entry to add to the end of the list.
 * @return {Promise<void>}
 */
async function appendSubmission(store, key, entry) {
    await getDatabase();
    // The public connection wrapper does not expose transactions, so use the raw IDBDatabase it holds.
    const connection = databaseConnection;
    const idb = connection?.db;
    if (!idb) throw new Error("IndexedDB connection is not open.");
    if (!idb.objectStoreNames.contains(store)) {
        throw new Error(`Object Store "${store}" does not exist.`);
    }

    await new Promise((resolve, reject) => {
        const transaction = idb.transaction([store], "readwrite");
        const objectStore = transaction.objectStore(store);
        const hasKeyPath = objectStore.keyPath !== null && objectStore.keyPath !== undefined;

        transaction.oncomplete = () => resolve();
        transaction.onabort = () =>
            reject(transaction.error || new Error("IndexedDB transaction aborted."));
        transaction.onerror = () =>
            reject(transaction.error || new Error("IndexedDB transaction failed."));

        const readRequest = objectStore.get(key);
        readRequest.onsuccess = () => {
            const previous = readRequest.result;
            if (previous !== undefined && !Array.isArray(previous)) {
                // Unexpected record shape: abort instead of overwriting it.
                transaction.abort();
                return;
            }
            const list = Array.isArray(previous) ? [...previous] : [];
            list.push(entry);
            if (hasKeyPath) objectStore.put(list);
            else objectStore.put(list, key);
        };
        readRequest.onerror = () => transaction.abort();
    });

    // Notify other instances of the change, as the wrapper does for its own writes.
    connection._announceChange?.("create", [store]);
}

export {
    Routes,
    RegisterRoute,
    Router,
    htmlResponse,
    jsonResponse,
    isSameOrigin,
    loadSettings,
    getDatabase,
    appendSubmission
};
