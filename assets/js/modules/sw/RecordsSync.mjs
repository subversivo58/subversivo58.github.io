/**
 * @file RecordsSync.mjs
 * @description Periodic synchronization of queued feedback/error submissions and analytics in the Service Worker.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
import { loadSettings, getDatabase } from "./SwCore.mjs";

const RECORDS_SYNC_INTERVAL = 60 * 60 * 1000;
const RECORDS_QUEUE = {
    feedback: {
        store: "analytics",
        key: "feedback",
        marker: "records-sync-feedback",
        path: "/v1/feedback"
    },
    errors: {
        store: "analytics",
        key: "bug",
        marker: "records-sync-errors",
        path: "/v1/errors"
    }
};

let recordsSyncPromise = null;

/**
 * Validates and normalizes a feedback submission entry.
 * @param {Object} entry
 * @return {{rating: number, message: string}|null}
 */
function normalizeFeedback(entry) {
    const rating = Number(entry?.rating);
    const message =
        typeof entry?.message === "string" ? entry.message.trim() : "";

    if (
        !Number.isInteger(rating) ||
        rating < 1 ||
        rating > 5 ||
        message.length < 1 ||
        message.length > 500
    ) {
        return null;
    }

    return { rating, message };
}

/**
 * Validates and normalizes an error submission entry.
 * @param {Object} entry
 * @return {{type: string, message: string}|null}
 */
function normalizeError(entry) {
    const allowedTypes = [
        "custom",
        "css",
        "javascript",
        "language",
        "plugin",
        "server"
    ];

    const type = typeof entry?.type === "string" ? entry.type.trim() : "";
    const message =
        typeof entry?.message === "string" ? entry.message.trim() : "";

    if (
        !allowedTypes.includes(type) ||
        message.length < 1 ||
        message.length > 280
    ) {
        return null;
    }

    return { type, message };
}

/**
 * Reads a queue of records from the database.
 * @param {IDBDatabase|Object} db - Database connection.
 * @param {Object} route - Route with store and key.
 * @return {Promise<Array>} The list, or an empty array.
 */
async function readSubmissionList(db, route) {
    const value = await db.read({
        tbn: route.store,
        tbk: route.key
    });

    return Array.isArray(value) ? value : [];
}

/**
 * Writes a queue of records to the database.
 * @param {Object} db - Database connection.
 * @param {Object} route - Route with store and key.
 * @param {Array} list - Queue to save.
 * @return {Promise<void>}
 */
async function writeSubmissionList(db, route, list) {
    await db.create([
        {
            tbn: route.store,
            tbk: route.key,
            tbv: [list]
        }
    ]);
}

/**
 * Sends the pending records of one route to the configured endpoint.
 * @param {Object} settings - Loaded site settings.
 * @param {string} routeName - "feedback" or "errors".
 * @return {Promise<void>}
 * @description Invalid records are discarded. The method respects a minimum interval between attempts (RECORDS_SYNC_INTERVAL), which is stored in the database.
 */
async function syncRecordRoute(settings, routeName) {
    const route = RECORDS_QUEUE[routeName];
    const endpoint = settings?.jwt?.records?.endpoint;

    if (!route || typeof endpoint !== "string" || !endpoint.trim()) {
        return;
    }

    const db = await getDatabase();
    let list = await readSubmissionList(db, route);

    while (list.length) {
        const payload =
            routeName === "feedback"
                ? normalizeFeedback(list[0])
                : normalizeError(list[0]);

        if (payload) break;

        list.shift();
        await writeSubmissionList(db, route, list);
    }

    if (!list.length) return;

    const lastAttempt = await db.read({
        tbn: "config",
        tbk: route.marker
    });

    const lastAttemptTime = Number(lastAttempt) || 0;
    const now = Date.now();

    if (now - lastAttemptTime < RECORDS_SYNC_INTERVAL) {
        return;
    }

    await db.create([
        {
            tbn: "config",
            tbk: route.marker,
            tbv: now
        }
    ]);

    const payload =
        routeName === "feedback"
            ? normalizeFeedback(list[0])
            : normalizeError(list[0]);

    const baseURL = endpoint.trim().replace(/\/+$/, "");
    let response;

    try {
        response = await fetch(baseURL + route.path, {
            method: "POST",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload),
            cache: "no-store"
        });
    } catch (error) {
        console.error(`[SW] Network failure while syncing ${routeName}:`, error);
        return;
    }

    if (response.status === 201 || response.status === 409) {
        list.shift();
        await writeSubmissionList(db, route, list);
        return;
    }

    console.warn(
        `[SW] Backend recusou a sincronização de ${routeName}:`,
        response.status
    );
}

/**
 * Synchronizes the feedback and error queues.
 * @return {Promise<void>}
 * @description Concurrent calls share the same pending synchronization. Each queue is processed independently.
 */
async function syncPendingRecords() {
    if (recordsSyncPromise) return recordsSyncPromise;

    recordsSyncPromise = (async () => {
        try {
            const settings = await loadSettings();

            await Promise.allSettled([
                syncRecordRoute(settings, "feedback"),
                syncRecordRoute(settings, "errors")
            ]);
        } catch (error) {
            console.error(
                "[SW] Não foi possível sincronizar a fila de registros:",
                error
            );
        }
    })();

    try {
        await recordsSyncPromise;
    } finally {
        recordsSyncPromise = null;
    }
}

const ANALYTICS_SYNC_INTERVAL = 15 * 60 * 1000;
const ANALYTICS_SYNC = {
    store: "analytics",
    key: "site-analytics",
    consentKey: "consent",
    marker: "records-sync-analytics",
    path: "/v1/analytics"
};

let analyticsSyncPromise = null;

/**
 * Checks whether the user authorized analytics collection/sync in IndexedDB.
 * @param {Object} db - Database connection.
 * @return {Promise<boolean>}
 */
async function isAnalyticsAuthorized(db) {
    const consent = await db.read({
        tbn: ANALYTICS_SYNC.store,
        tbk: ANALYTICS_SYNC.consentKey
    });

    if (
        consent &&
        typeof consent === "object" &&
        typeof consent.enabled === "boolean"
    ) {
        return consent.enabled;
    }

    const preferences = await db.read({
        tbn: "config",
        tbk: "preferences"
    });

    return Boolean(preferences?.connNotific2);
}

/**
 * Dispatches the site analytics object directly as JSON to the Cloudflare Worker
 * every 15 minutes and clears only user.pages and system after a valid response.
 * @param {Object} settings - Loaded site settings.
 * @return {Promise<void>}
 */
async function syncAnalytics(settings) {
    const endpoint = settings?.jwt?.records?.endpoint;

    if (typeof endpoint !== "string" || !endpoint.trim()) {
        return;
    }

    const db = await getDatabase();
    const authorized = await isAnalyticsAuthorized(db);

    if (!authorized) {
        return;
    }

    const record = await db.read({
        tbn: ANALYTICS_SYNC.store,
        tbk: ANALYTICS_SYNC.key
    });

    if (
        !record ||
        typeof record !== "object" ||
        Array.isArray(record) ||
        typeof record.userId !== "string" ||
        !record.userId
    ) {
        return;
    }

    const pages = Array.isArray(record.user?.pages) ? record.user.pages : [];
    const system = Array.isArray(record.system) ? record.system : [];

    if (!pages.length && !system.length) {
        return;
    }

    const lastAttempt = await db.read({
        tbn: "config",
        tbk: ANALYTICS_SYNC.marker
    });

    const lastAttemptTime = Number(lastAttempt) || 0;
    const now = Date.now();

    if (now - lastAttemptTime < ANALYTICS_SYNC_INTERVAL) {
        return;
    }

    await db.create([
        {
            tbn: "config",
            tbk: ANALYTICS_SYNC.marker,
            tbv: now
        }
    ]);

    const payload = {
        userId: record.userId,
        user: {
            userAgent: String(record.user?.userAgent || ""),
            browser: String(record.user?.browser || ""),
            osVersion: String(record.user?.osVersion || ""),
            language: String(record.user?.language || ""),
            pages: pages.slice()
        },
        system: system.slice()
    };

    const baseURL = endpoint.trim().replace(/\/+$/, "");
    let response;

    try {
        response = await fetch(baseURL + ANALYTICS_SYNC.path, {
            method: "POST",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload),
            cache: "no-store"
        });
    } catch (error) {
        console.error("[SW] Network failure while syncing analytics:", error);
        return;
    }

    if (response.ok || response.status === 409) {
        const latest = await db.read({
            tbn: ANALYTICS_SYNC.store,
            tbk: ANALYTICS_SYNC.key
        });

        if (latest && typeof latest === "object" && !Array.isArray(latest)) {
            const remainingPages = Array.isArray(latest.user?.pages)
                ? latest.user.pages.filter(page => !pages.includes(page))
                : [];
            const remainingSystem = Array.isArray(latest.system)
                ? latest.system.slice(system.length)
                : [];

            await db.create([
                {
                    tbn: ANALYTICS_SYNC.store,
                    tbk: ANALYTICS_SYNC.key,
                    tbv: {
                        ...latest,
                        user: {
                            ...(latest.user || payload.user),
                            pages: remainingPages
                        },
                        system: remainingSystem
                    }
                }
            ]);
        }

        return;
    }

    console.warn(
        "[SW] Backend recusou a sincronização de analytics:",
        response.status
    );
}

/**
 * Synchronizes the site analytics object independently of feedback/errors queues.
 * @return {Promise<void>}
 */
async function syncPendingAnalytics() {
    if (analyticsSyncPromise) return analyticsSyncPromise;

    analyticsSyncPromise = (async () => {
        try {
            const settings = await loadSettings();
            await syncAnalytics(settings);
        } catch (error) {
            console.error(
                "[SW] Não foi possível sincronizar o analytics:",
                error
            );
        }
    })();

    try {
        await analyticsSyncPromise;
    } finally {
        analyticsSyncPromise = null;
    }
}

export {
    normalizeFeedback,
    normalizeError,
    isAnalyticsAuthorized,
    syncPendingRecords,
    syncPendingAnalytics
};
