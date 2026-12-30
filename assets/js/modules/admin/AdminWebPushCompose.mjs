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
        <style>
            #admin-notification-composer .webpush-section-title {
                font-size: .95rem;
                font-weight: 600;
                margin: 1.5rem 0 1rem;
                padding-bottom: .5rem;
                border-bottom: 1px solid rgba(0, 0, 0, .12);
            }
            #admin-notification-composer .webpush-floating {
                position: relative;
                margin-bottom: 1rem;
            }
            #admin-notification-composer .webpush-floating input,
            #admin-notification-composer .webpush-floating textarea,
            #admin-notification-composer .webpush-floating select {
                width: 100%;
                min-height: 3.5rem;
                padding: 1.25rem .75rem .4rem;
                border: 0;
                border-bottom: 1px solid #9e9e9e;
                border-radius: 0;
                background: #f5f5f5;
                color: inherit;
                outline: 0;
                box-shadow: none;
            }
            #admin-notification-composer .webpush-floating textarea {
                min-height: 6rem;
                padding-top: 1.5rem;
                resize: vertical;
            }
            #admin-notification-composer .webpush-floating label {
                position: absolute;
                top: 1.05rem;
                left: .75rem;
                margin: 0;
                color: #666;
                pointer-events: none;
                transform-origin: left top;
                transition: transform .16s ease, top .16s ease, color .16s ease;
            }
            #admin-notification-composer .webpush-floating input:focus,
            #admin-notification-composer .webpush-floating textarea:focus,
            #admin-notification-composer .webpush-floating select:focus {
                border-bottom: 2px solid #007bff;
                background: #f5f5f5;
                box-shadow: none;
            }
            #admin-notification-composer .webpush-floating input:focus + label,
            #admin-notification-composer .webpush-floating input:not(:placeholder-shown) + label,
            #admin-notification-composer .webpush-floating textarea:focus + label,
            #admin-notification-composer .webpush-floating textarea:not(:placeholder-shown) + label,
            #admin-notification-composer .webpush-floating select:focus + label,
            #admin-notification-composer .webpush-floating select:valid + label {
                top: .35rem;
                transform: scale(.75);
                color: #007bff;
            }
            #admin-notification-composer .webpush-floating select {
                appearance: auto;
                padding-top: 1.3rem;
            }
            #admin-notification-composer .webpush-option {
                display: flex;
                align-items: center;
                min-height: 2.5rem;
                margin-bottom: .35rem;
            }
            #admin-notification-composer .webpush-option input {
                margin-right: .55rem;
            }
            #admin-notification-composer .webpush-help {
                display: block;
                color: #6c757d;
                font-size: .8rem;
                margin-top: -.65rem;
                margin-bottom: 1rem;
            }
        </style>

        <form id="admin-webpush-compose-form" class="p-2 p-md-3" novalidate>
            <h3 class="webpush-section-title mt-0">Content</h3>
            <div class="webpush-floating">
                <input id="admin-webpush-title" name="title" type="text"
                    placeholder=" " maxlength="120" required>
                <label for="admin-webpush-title">Title *</label>
            </div>
            <div class="webpush-floating">
                <textarea id="admin-webpush-body" name="body"
                    placeholder=" " maxlength="2000"></textarea>
                <label for="admin-webpush-body">Message</label>
            </div>
            <div class="webpush-floating">
                <input id="admin-webpush-url" name="url" type="url"
                    placeholder=" " value="${window.location.origin}/">
                <label for="admin-webpush-url">Click destination URL</label>
            </div>

            <h3 class="webpush-section-title">Appearance</h3>
            <div class="webpush-floating">
                <input id="admin-webpush-icon" name="icon" type="url"
                    placeholder=" " value="/favicon-icon-192x192.png">
                <label for="admin-webpush-icon">Icon URL</label>
            </div>
            <div class="webpush-floating">
                <input id="admin-webpush-badge" name="badge" type="url"
                    placeholder=" " value="/assets/media/image/icons/badage-monochrome.webp">
                <label for="admin-webpush-badge">Badge URL</label>
            </div>
            <div class="webpush-floating">
                <input id="admin-webpush-image" name="image" type="url" placeholder=" ">
                <label for="admin-webpush-image">Image URL</label>
            </div>
            <div class="webpush-floating">
                <input id="admin-webpush-tag" name="tag" type="text" placeholder=" ">
                <label for="admin-webpush-tag">Notification tag</label>
            </div>

            <h3 class="webpush-section-title">Behavior</h3>
            <div class="form-row">
                <div class="col-md-6 webpush-floating">
                    <select id="admin-webpush-dir" name="dir">
                        <option value="auto" selected>Auto</option>
                        <option value="ltr">Left to right</option>
                        <option value="rtl">Right to left</option>
                    </select>
                    <label for="admin-webpush-dir">Text direction</label>
                </div>
                <div class="col-md-6 webpush-floating">
                    <input id="admin-webpush-lang" name="lang" type="text"
                        placeholder=" " value="pt-BR">
                    <label for="admin-webpush-lang">Language (BCP 47)</label>
                </div>
            </div>
            <div class="webpush-floating">
                <input id="admin-webpush-timestamp" name="timestamp"
                    type="datetime-local" placeholder=" ">
                <label for="admin-webpush-timestamp">Timestamp</label>
            </div>
            <div class="form-row">
                <div class="col-md-6">
                    <label class="webpush-option">
                        <input name="renotify" type="checkbox"> Renotify when replacing
                    </label>
                    <label class="webpush-option">
                        <input name="requireInteraction" type="checkbox"> Require interaction
                    </label>
                </div>
                <div class="col-md-6">
                    <label class="webpush-option">
                        <input name="silent" type="checkbox"> Silent notification
                    </label>
                </div>
            </div>
            <div class="webpush-floating">
                <input id="admin-webpush-vibrate" name="vibrate" type="text"
                    placeholder=" " value="200, 100, 200">
                <label for="admin-webpush-vibrate">Vibration pattern (milliseconds)</label>
            </div>
            <small class="webpush-help">Vibration and interaction behavior depend on browser and device support. Custom notification sounds are not part of the standard Web Notifications API; sound is controlled by the browser and operating system.</small>

            <h3 class="webpush-section-title">Actions</h3>
            <div class="webpush-floating">
                <textarea id="admin-webpush-actions" name="actions" rows="4"
                    placeholder=" " spellcheck="false">[]</textarea>
                <label for="admin-webpush-actions">Actions JSON</label>
            </div>
            <small class="webpush-help">Array of action objects. Each item supports action, title and optional icon. Example: [{"action":"open","title":"Open"}]</small>
            <div class="webpush-floating">
                <textarea id="admin-webpush-action-urls" name="actionUrls" rows="3"
                    placeholder=" " spellcheck="false">{}</textarea>
                <label for="admin-webpush-action-urls">Action destinations JSON</label>
            </div>
            <small class="webpush-help">Map each action identifier to a same-origin URL. Example: {"open":"/"}</small>

            <h3 class="webpush-section-title">Custom data</h3>
            <div class="webpush-floating">
                <textarea id="admin-webpush-data" name="data" rows="5"
                    placeholder=" " spellcheck="false">{}</textarea>
                <label for="admin-webpush-data">Custom data JSON</label>
            </div>
            <small class="webpush-help">Any additional JSON object fields to attach to the notification.</small>

            <div class="webpush-floating">
                <input id="admin-webpush-ttl" name="ttl" type="number"
                    min="0" max="2419200" value="2419200" placeholder=" ">
                <label for="admin-webpush-ttl">Push message TTL (seconds)</label>
            </div>

            <button id="admin-webpush-send" type="submit"
                class="btn btn-primary rounded-0 px-4">Send notification</button>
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
     * Parses a JSON form field and verifies its expected top-level type.
     * @param {string} value - JSON text.
     * @param {"object"|"array"} expectedType - Expected JSON structure.
     * @param {string} fieldName - Field label used in validation errors.
     * @return {Object|Array}
     * @throws {Error} If the JSON is invalid or has the wrong type.
     */
    const parseJsonField = (value, expectedType, fieldName) => {
        let parsed;
        try {
            parsed = JSON.parse(value);
        } catch {
            throw new Error(fieldName + " must contain valid JSON.");
        }

        const valid = expectedType === "array"
            ? Array.isArray(parsed)
            : parsed !== null && typeof parsed === "object" && !Array.isArray(parsed);

        if (!valid) {
            throw new Error(fieldName + " must be a JSON " + expectedType + ".");
        }

        return parsed;
    };

    /**
     * Validates a URL as a resource belonging to this blog.
     * @param {string} value - URL supplied by the administrator.
     * @param {string} fieldName - Field label used in validation errors.
     * @return {string} Normalized same-origin URL.
     * @throws {Error} If the URL is invalid or cross-origin.
     */
    const validateBlogUrl = (value, fieldName) => {
        const url = new URL(value, window.location.origin);
        if (url.origin !== window.location.origin) {
            throw new Error(fieldName + " must belong to this blog.");
        }
        return url.href;
    };

    /**
     * Builds and validates the notification payload from the composer.
     * @return {{notification: Object, ttl: number}} Notification payload and transport TTL.
     */
    const readComposerPayload = () => {
        const value = name => form.elements[name].value.trim();
        const checked = name => form.elements[name].checked;
        const title = value("title");

        if (!title) throw new Error("A notification title is required.");

        const notification = { title };
        const textFields = ["body", "tag", "lang"];
        textFields.forEach(name => {
            if (value(name)) notification[name] = value(name);
        });

        notification.dir = value("dir") || "auto";

        ["url", "icon", "badge", "image"].forEach(name => {
            if (value(name)) {
                notification[name] = validateBlogUrl(value(name), name);
            }
        });

        ["renotify", "requireInteraction", "silent"].forEach(name => {
            if (checked(name)) notification[name] = true;
        });

        if (notification.renotify && !notification.tag) {
            throw new Error("A notification tag is required when renotify is enabled.");
        }

        const timestamp = value("timestamp");
        if (timestamp) {
            const parsedTimestamp = new Date(timestamp).getTime();
            if (!Number.isFinite(parsedTimestamp)) {
                throw new Error("The notification timestamp is invalid.");
            }
            notification.timestamp = parsedTimestamp;
        }

        const vibration = value("vibrate");
        if (vibration) {
            const pattern = vibration.split(",").map(item => Number(item.trim()));
            if (pattern.some(item => !Number.isInteger(item) || item < 0)) {
                throw new Error("The vibration pattern must be a comma-separated list of non-negative integers.");
            }
            notification.vibrate = pattern;
        }

        const actions = parseJsonField(value("actions") || "[]", "array", "Actions");
        actions.forEach((action, index) => {
            if (
                !action ||
                typeof action.action !== "string" ||
                !action.action.trim() ||
                typeof action.title !== "string" ||
                !action.title.trim()
            ) {
                throw new Error("Action " + (index + 1) + " requires action and title strings.");
            }
            if (action.icon) {
                action.icon = validateBlogUrl(action.icon, "Action icon");
            }
        });
        if (actions.length) notification.actions = actions;

        const actionUrls = parseJsonField(value("actionUrls") || "{}", "object", "Action destinations");
        Object.entries(actionUrls).forEach(([action, url]) => {
            if (typeof url !== "string" || !url.trim()) {
                throw new Error("Each action destination must be a non-empty URL string.");
            }
            actionUrls[action] = validateBlogUrl(url, "Action destination");
        });
        if (Object.keys(actionUrls).length) notification.actionUrls = actionUrls;

        const customData = parseJsonField(value("data") || "{}", "object", "Custom data");
        notification.data = customData;

        const ttl = Number(value("ttl"));
        if (!Number.isInteger(ttl) || ttl < 0 || ttl > 2419200) {
            throw new Error("Push message TTL must be an integer between 0 and 2419200 seconds.");
        }

        return { notification, ttl };
    };

    /**
     * Sends the composed notification to every registered subscription.
     * Payload encryption and VAPID signing are performed in this browser.
     * @param {Object} notification - Notification payload.
     * @param {number} ttl - Push message time-to-live in seconds.
     * @return {Promise<Object>} Delivery totals and individual failures.
     */
    const send = async (notification, ttl = 2419200) => {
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
                notification,
                { TTL: ttl }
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
            const { notification, ttl } = readComposerPayload();
            const result = await send(notification, ttl);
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
