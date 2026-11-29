/**
 * @file ServiceWorker.mjs
 * @description Service worker entry point: route registration, request interception and lifecycle listeners.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
import {
    Routes,
    RegisterRoute,
    Router,
    jsonResponse,
    loadSettings,
    appendSubmission
} from "./assets/js/modules/sw/SwCore.mjs";
import { handleAdminPage } from "./assets/js/modules/sw/AdminShell.mjs";
import {
    startGitHubOAuth,
    refreshGitHubToken,
    logoutGitHub,
    getAuthDiagnostics
} from "./assets/js/modules/sw/GitHubOAuth.mjs";
import {
    syncPendingRecords,
    syncPendingAnalytics
} from "./assets/js/modules/sw/RecordsSync.mjs";
import { networkFirst } from "./assets/js/modules/sw/OfflineFetch.mjs";

RegisterRoute("/admin.html", handleAdminPage);
RegisterRoute("/admin-auth/start", startGitHubOAuth);
RegisterRoute("/admin-auth/refresh", refreshGitHubToken);
RegisterRoute("/admin-auth/logout", logoutGitHub);
RegisterRoute("/admin-auth/diagnostics", getAuthDiagnostics);

/**
 * Handles POST requests.
 * @description Requests to the same origin that match a registered route are handled by it. Form data for the configured routes is saved to the queue. Feedback and bug reports trigger a synchronization.
 * @param {Request} request
 * @return {Promise<Response>}
 */
async function handlePost(request) {
    const url = new URL(request.url);

    if (url.origin !== self.location.origin) {
        return fetch(request);
    }

    const routeHandler = Routes.get(url.pathname);

    if (routeHandler) {
        return routeHandler(request);
    }

    const settings = await loadSettings().catch(() => null);
    const route = settings?.submissions?.routes?.[url.pathname];

    if (!route) {
        return fetch(request);
    }

    try {
        const form = await request.formData();

        await appendSubmission(route.store, route.key, {
            ...serializeFormData(form),
            id: createSubmissionId(),
            sentAt: new Date().toISOString()
        });

        if (route.key === "feedback" || route.key === "bug") {
            await syncPendingRecords();
        }

        return jsonResponse(
            {
                ok: true
            },
            200
        );
    } catch (error) {
        console.error("[SW] Failed to store the submission:", error);

        return jsonResponse(
            {
                ok: false
            },
            500
        );
    }
}

/**
 * Converts a FormData instance into a plain object, preserving array fields (`key[]`).
 * @param {FormData} form
 * @return {Object}
 */
function serializeFormData(form) {
    const payload = {};

    for (const key of new Set(form.keys())) {
        const values = form.getAll(key);
        if (key.endsWith("[]")) {
            payload[key.slice(0, -2)] = values;
        } else {
            payload[key] = values.length > 1 ? values : values[0];
        }
    }

    return payload;
}

/**
 * Creates a unique identifier for a stored submission.
 * @description Uses crypto.randomUUID when available, with a timestamp and random fallback for older browsers.
 * @return {string} Unique identifier.
 */
function createSubmissionId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
    }

    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

self.addEventListener("install", event => {
    event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", event => {
    event.waitUntil(
        self.clients
            .claim()
            .then(() =>
                Promise.allSettled([
                    syncPendingRecords(),
                    syncPendingAnalytics()
                ])
            )
    );
});

/**
 * Minimum time between two queue synchronizations, in milliseconds.
 * @type {number}
 */
const SYNC_INTERVAL = 60 * 1000;

/**
 * Time of the last queue synchronization started by this Service Worker.
 * @description Kept in memory on purpose: if the Service Worker restarts, the worst case is one extra synchronization.
 * @type {number}
 */
let lastSyncAt = 0;

/**
 * Runs the pending queue synchronization, at most once per SYNC_INTERVAL.
 * @description Called only for page navigations, so images, CSS and scripts do not read IndexedDB. Pending records stay in IndexedDB until they are sent.
 * @param {FetchEvent} event - The fetch event, used to extend the Service Worker lifetime.
 * @return {void}
 */
function scheduleSync(event) {
    const now = Date.now();
    if (now - lastSyncAt < SYNC_INTERVAL) return;

    lastSyncAt = now;
    event.waitUntil(
        Promise.allSettled([
            syncPendingRecords().catch(error => {
                console.error("[SW] Queue check failed:", error);
            }),
            syncPendingAnalytics().catch(error => {
                console.error("[SW] Analytics check failed:", error);
            })
        ])
    );
}

self.addEventListener("fetch", event => {
    const request = event.request;
    const url = new URL(request.url);

    if (url.origin !== self.location.origin) {
        return;
    }

    if (request.method === "POST") {
        event.respondWith(handlePost(request));
        return;
    }

    if (request.method !== "GET") {
        return;
    }

    if (request.mode === "navigate") {
        scheduleSync(event);
    }

    const response = Router(request);

    if (response) {
        event.respondWith(Promise.resolve(response));
        return;
    }

    event.respondWith(networkFirst(event, request));
});

export { Router, RegisterRoute, Routes };
