/**
 * @file AdminWebPushCompose.mjs
 * @description Composes, encrypts, signs and sends Web Push notifications from the admin browser.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

import WebPush from "../lib/WebPush.mjs";

const STORAGE_STORE = "credentials";
const STORAGE_KEY = "webpush-keys";

/**
 * Initializes the browser-side Web Push composer.
 * @param {Object} options
 * @param {Object} options.settings - Blog settings.
 * @param {Object} options.database - Existing IndexedDB connection.
 * @param {Object} options.recordsManager - Authenticated Blog Records API client.
 * @param {Object|null} options.analytics - Analytics service.
 * @return {{send: Function}} Composer controller.
 */
export const initAdminWebPushCompose = ({
    settings,
    database,
    recordsManager,
    analytics = null
} = {}) => {
    const root = document.getElementById("admin-notification-composer");
    if (!root) return { send: async () => {} };

    root.innerHTML = `
        <form id="admin-webpush-compose-form" class="border rounded p-3">
            <div class="form-group">
                <label for="admin-webpush-title">Title</label>
                <input id="admin-webpush-title" name="title" type="text"
                    class="form-control rounded-0" maxlength="120" required>
            </div>
            <div class="form-group">
                <label for="admin-webpush-body">Message</label>
                <textarea id="admin-webpush-body" name="body"
                    class="form-control rounded-0" rows="3" maxlength="2000"></textarea>
            </div>
            <div class="form-group">
                <label for="admin-webpush-url">Destination URL</label>
                <input id="admin-webpush-url" name="url" type="url"
                    class="form-control rounded-0" placeholder="https://subversivo58.github.io/">
            </div>
            <button id="admin-webpush-send" type="submit"
                class="btn btn-primary btn-sm rounded-0">Send notification</button>
            <p id="admin-webpush-send-status" class="small text-muted mt-3 mb-0"
                role="status" aria-live="polite"></p>
        </form>
    `;

    const form = root.querySelector("#admin-webpush-compose-form");
    const sendButton = root.querySelector("#admin-webpush-send");
    const status = root.querySelector("#admin-webpush-send-status");

    /**
     * Loads the administrator's browser-local VAPID key pair.
     * @return {Promise<Object>}
     * @throws {Error} If the key pair is missing or incomplete.
     */
    const loadVapidKeys = async () => {
        if (!database || typeof database.read !== "function") {
            throw new Error("IndexedDB connection is unavailable.");
        }

        const keys = await database.read({
            tbn: STORAGE_STORE,
            tbk: STORAGE_KEY
        });

        if (
            !keys ||
            typeof keys.publicKey !== "string" ||
            typeof keys.privateKey !== "string"
        ) {
            throw new Error("Generate and publish the VAPID key pair in Web Push Configuration first.");
        }

        if (keys.publicKey !== settings.webpushPublicKey) {
            throw new Error("The local VAPID public key does not match the published blog key.");
        }

        return keys;
    };

    /**
     * Retrieves all registered subscriptions from Blog Records.
     * @return {Promise<Array<Object>>}
     */
    const loadSubscriptions = async () => {
        const token = recordsManager.getAccessToken();
        if (!token) {
            throw new Error("No valid Blog Records JWT is available.");
        }

        const response = await recordsManager.request(
            "/v1/push/subscriptions",
            { token }
        );

        if (
            response.success !== true ||
            !Array.isArray(response.subscriptions)
        ) {
            throw new Error("Blog Records returned an invalid subscription list.");
        }

        return response.subscriptions.filter(subscription =>
            subscription &&
            typeof subscription.endpoint === "string" &&
            typeof subscription.p256dh === "string" &&
            typeof subscription.auth === "string"
        );
    };

    /**
     * Sends the composed notification to every registered subscription.
     * Payload encryption and VAPID signing are performed in this browser.
     * @param {Object} notification - Notification payload.
     * @return {Promise<Object>} Delivery totals and individual failures.
     */
    const send = async notification => {
        const keys = await loadVapidKeys();
        const subscriptions = await loadSubscriptions();

        if (!subscriptions.length) {
            throw new Error("There are no valid push subscriptions to send to.");
        }

        const proxy = settings.jwt?.proxy?.endpoint;
        const subject = settings.jwt?.sub;

        if (typeof proxy !== "string" || !proxy) {
            throw new Error("The Web Push proxy endpoint is not configured.");
        }
        if (typeof subject !== "string" || !subject) {
            throw new Error("The VAPID subject is not configured.");
        }

        const webPush = new WebPush(proxy, { analytics });
        webPush.setVapidDetails(subject, keys.publicKey, keys.privateKey);

        const results = await Promise.allSettled(subscriptions.map(subscription =>
            webPush.sendNotification(
                {
                    endpoint: subscription.endpoint,
                    keys: {
                        p256dh: subscription.p256dh,
                        auth: subscription.auth
                    }
                },
                notification
            )
        ));

        const delivered = results.filter(result => result.status === "fulfilled").length;
        const failed = results.length - delivered;

        return {
            total: results.length,
            delivered,
            failed,
            errors: results
                .map((result, index) => result.status === "rejected"
                    ? { endpoint: subscriptions[index].endpoint, message: result.reason?.message || "Delivery failed." }
                    : null)
                .filter(Boolean)
        };
    };

    form.addEventListener("submit", async event => {
        event.preventDefault();
        if (sendButton.disabled) return;

        sendButton.disabled = true;
        status.className = "small text-muted mt-3 mb-0";
        status.textContent = "Encrypting and sending notifications from this browser...";

        try {
            const title = form.elements.title.value.trim();
            const body = form.elements.body.value.trim();
            const url = form.elements.url.value.trim();

            if (!title) throw new Error("A notification title is required.");

            if (url) {
                const destination = new URL(url, window.location.origin);
                if (destination.origin !== window.location.origin) {
                    throw new Error("The notification destination must belong to this blog.");
                }
            }

            const result = await send({ title, body, ...(url ? { url } : {}) });
            status.className = result.failed
                ? "small text-warning mt-3 mb-0"
                : "small text-success mt-3 mb-0";
            status.textContent = `Delivery requests completed: ${result.delivered} successful, ${result.failed} failed, out of ${result.total} subscriptions.`;

            if (result.errors.length) {
                console.error("[WEB PUSH]: Some push requests failed.", result.errors);
            }
        } catch (error) {
            status.className = "small text-danger mt-3 mb-0";
            status.textContent = error.message || "Could not send the notification.";
            console.error("[WEB PUSH]: Notification sending failed.", error);
        } finally {
            sendButton.disabled = false;
        }
    });

    return { send };
};
