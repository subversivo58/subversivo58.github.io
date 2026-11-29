/**
 * @file OfflineCache.mjs
 * @description Offline installation of the site resources in the Cache Storage. Checks whether the offline copy is complete, downloads every listed resource one by one reporting progress, and records the user choice only after the whole installation succeeds. A failed installation removes the partial copy.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

/**
 * Path of the settings file, used as the reference resource to confirm the offline copy.
 * @type {string}
 */
const CONFIG_PATH = "/config/settings.json";

/**
 * IndexedDB location of the user preferences (same store and key used by setup.mjs).
 * @type {{tbn: string, tbk: string}}
 */
const PREFERENCES_STORE = { tbn: "config", tbk: "preferences" };

/**
 * Preference key that records the offline installation.
 * @type {string}
 */
const PREFERENCE_KEY = "offlineStorage";

/**
 * Shared promise of the installation in progress, so a second click does not start another one.
 * @type {Promise<void>|null}
 */
let pending = null;

/**
 * Does nothing. Used as default for optional callbacks.
 * @return {void}
 */
const noop = () => {};

/**
 * Makes a path absolute, adding a single leading slash.
 * @param {string} path - Relative or absolute path.
 * @return {string} Absolute path.
 */
const toAbsolute = path => `/${String(path).replace(/^\/+/, "")}`;

/**
 * Name of the Cache Storage bucket that holds the offline copy.
 * @description Fixed on purpose: the Service Worker needs the same name before it can read settings.json, so it cannot depend on the settings file.
 * @type {string}
 */
export const OFFLINE_CACHE_NAME = "subversivo58";

/**
 * Returns the name of the cache used by the offline copy.
 * @param {Object} [settings] - Kept for compatibility; the name does not depend on it.
 * @return {string} Cache name, equal to OFFLINE_CACHE_NAME.
 */
export function getCacheName(settings) {
    return OFFLINE_CACHE_NAME;
}

/**
 * Builds the complete list of resources to store offline.
 * @description Combines the flat list in settings.files with the HTML, cover and images of every post in settings.articles.storage, and the footoodle images. Paths are made absolute and duplicates are removed, keeping the first occurrence.
 * @param {Object} settings - Parsed config/settings.json.
 * @return {string[]} Absolute paths, in download order.
 */
export function buildResourceList(settings) {
    const list = [];

    /**
     * Adds a path to the list when it is valid and not already present.
     * @param {*} path - Candidate path; anything that is not a non-empty string is ignored.
     * @return {void}
     */
    const add = path => {
        if (typeof path !== "string" || !path.trim()) return;
        const absolute = toAbsolute(path.trim());
        if (!list.includes(absolute)) list.push(absolute);
    };

    (settings.files ?? []).forEach(add);

    (settings.articles?.storage ?? []).forEach(post => {
        add(post.path);
        add(post.cover);
        (post.images ?? []).forEach(add);
    });

    (settings.articles?.footoodles ?? []).forEach(item => add(item.image));

    return list;
}

/**
 * Reads the stored user preferences.
 * @private
 * @param {Object} database - Connection returned by AWIndexedDB.open().
 * @return {Promise<Object>} Preferences object, or an empty object when none is stored.
 */
async function readPreferences(database) {
    const stored = await database.read(PREFERENCES_STORE).catch(() => null);
    return stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
}

/**
 * Checks whether the offline copy is complete.
 * @description Requires both conditions: the offline flag is true in the preferences, and the cache exists and contains the settings file. The flag alone is not enough, because the browser may clear the Cache Storage by itself while keeping IndexedDB.
 * @param {Object} database - Connection returned by AWIndexedDB.open().
 * @param {Object} settings - Parsed config/settings.json.
 * @return {Promise<boolean>} True when the offline copy is installed and complete.
 */
export async function isInstalled(database, settings) {
    if (typeof caches === "undefined") return false;

    const preferences = await readPreferences(database);
    if (preferences[PREFERENCE_KEY] !== true) return false;

    const name = getCacheName(settings);
    if (!(await caches.has(name))) return false;

    const cache = await caches.open(name);
    const reference = await cache.match(CONFIG_PATH);
    return Boolean(reference);
}

/**
 * Stores the offline flag in the preferences.
 * @description Reads the current preferences and writes them back with the new flag, so the other keys are kept.
 * @private
 * @param {Object} database - Connection returned by AWIndexedDB.open().
 * @param {boolean} value - Value of the flag.
 * @return {Promise<Object>} The preferences object that was written.
 */
async function writeOfflineFlag(database, value) {
    const current = await readPreferences(database);
    const next = { ...current, [PREFERENCE_KEY]: value };
    await database.update([{ ...PREFERENCES_STORE, tbv: next }]);
    return next;
}

/**
 * Downloads and stores every resource of the site, one at a time.
 * @description Each resource is fetched with its HTTP cache bypassed and stored only if the response is OK. After every resource, onProgress is called. The flag is written only after all resources are stored. On any failure, the whole cache is removed, so the site never keeps a partial offline copy, and the flag stays false.
 * Calls made while an installation is running return the same promise.
 * @param {Object} options
 * @param {Object} options.settings - Parsed config/settings.json.
 * @param {Object} options.database - Connection returned by AWIndexedDB.open().
 * @param {function({total: number}): void} [options.onStart] - Called once before the first download.
 * @param {function({current: number, total: number, url: string, status: string}): void} [options.onProgress] - Called after each resource. status is "ok".
 * @param {function({total: number}): void} [options.onDone] - Called after the flag is written.
 * @param {function({url: string|null, message: string}): void} [options.onError] - Called once when the installation fails, before the partial copy is removed.
 * @return {Promise<void>} Resolves when the installation completes; rejects on failure.
 * @throws {Error} When the Cache API is not available (it needs a secure context) or when any resource fails.
 */
export function installOffline({
    settings,
    database,
    onStart = noop,
    onProgress = noop,
    onDone = noop,
    onError = noop
}) {
    if (pending) return pending;

    pending = runInstallation({ settings, database, onStart, onProgress, onDone, onError })
        .finally(() => {
            pending = null;
        });

    return pending;
}

/**
 * Runs the installation. Used by installOffline.
 * @private
 * @param {Object} options - Same options as installOffline.
 * @return {Promise<void>}
 */
async function runInstallation({ settings, database, onStart, onProgress, onDone, onError }) {
    if (typeof caches === "undefined") {
        const message = "Cache API unavailable: a secure context (HTTPS or localhost) is required.";
        onError({ url: null, message });
        throw new Error(message);
    }

    const name = getCacheName(settings);
    const list = buildResourceList(settings);
    const total = list.length;
    let currentUrl = null;

    try {
        onStart({ total });

        // A new installation starts from an empty bucket, so leftovers of an interrupted attempt are not mixed in.
        await caches.delete(name);
        const cache = await caches.open(name);

        for (let index = 0; index < total; index++) {
            currentUrl = list[index];

            const response = await fetch(currentUrl, { cache: "reload" });
            if (!response.ok) {
                throw new Error(`HTTP ${response.status} while downloading ${currentUrl}`);
            }

            await cache.put(currentUrl, response);
            onProgress({ current: index + 1, total, url: currentUrl, status: "ok" });
        }

        await writeOfflineFlag(database, true);
        onDone({ total });
    } catch (error) {
        // An incomplete copy is never kept: the flag stays false and the cache is removed.
        onError({ url: currentUrl, message: error?.message || String(error) });
        await caches.delete(name).catch(() => {});
        throw error;
    }
}

/**
 * Stores the offline choice of the user, without installing anything.
 * @description Used by the caller when the user has the flag set but the copy is missing, to keep the preference consistent. Does not remove or create cache entries.
 * @param {Object} database - Connection returned by AWIndexedDB.open().
 * @param {boolean} value - Value of the flag.
 * @return {Promise<Object>} The preferences object that was written.
 */
export function setOfflineFlag(database, value) {
    return writeOfflineFlag(database, value);
}

/**
 * Removes the offline cache when the user has not enabled it.
 * @description Enforces the rule: without the offlineStorage flag set to true there must be no offline cache. Leaves the cache untouched when the flag is true.
 * @param {Object} database - Connection returned by AWIndexedDB.open().
 * @param {Object} settings - Parsed config/settings.json.
 * @return {Promise<void>}
 */
export async function clearIfDisabled(database, settings) {
    if (typeof caches === "undefined") return;

    const preferences = await readPreferences(database);
    if (preferences[PREFERENCE_KEY] === true) return;

    await caches.delete(getCacheName(settings));
}
