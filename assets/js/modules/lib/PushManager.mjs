/**
 * @file PushManager.mjs
 * @description Coordinates browser push subscriptions with the Blog Records API.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

import { base64UrlToBytes } from "../helpers/Base64.mjs";

/**
 * Coordinates Push API subscription creation and persistence in Blog Records.
 */
export default class BlogPushManager {
    /**
     * Creates the push subscription coordinator.
     * @param {Object} options
     * @param {Object} options.settings - Public blog configuration.
     * @param {Promise<ServiceWorkerRegistration>|ServiceWorkerRegistration|null} options.registration
     */
    constructor({ settings, registration } = {}) {
        this.settings = settings || {};
        this.registration = registration || null;
    }

    /**
     * Creates or reuses the browser subscription and stores it in Blog Records.
     * @return {Promise<PushSubscription>}
     * @throws {Error} If Push API support, permission, VAPID configuration or API persistence is unavailable.
     */
    async subscribe() {
        if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
            throw new Error("Push notifications are not supported by this browser.");
        }

        if (typeof Notification === "undefined" || Notification.permission !== "granted") {
            throw new Error("Notification permission has not been granted.");
        }

        const publicKey = this.settings.webpushPublicKey;
        if (typeof publicKey !== "string" || !publicKey) {
            throw new Error("The public VAPID key is not configured.");
        }

        const registration = await this.registration;
        if (!registration || !registration.pushManager) {
            throw new Error("The service worker is not available.");
        }

        let subscription = await registration.pushManager.getSubscription();

        if (!subscription) {
            subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: base64UrlToBytes(publicKey)
            });
        }

        const serialized = subscription.toJSON();
        const endpoint = serialized.endpoint || subscription.endpoint;
        const p256dh = serialized.keys && serialized.keys.p256dh;
        const auth = serialized.keys && serialized.keys.auth;

        if (!endpoint || !p256dh || !auth) {
            throw new Error("The browser returned an incomplete push subscription.");
        }

        const recordsEndpoint = this.settings.jwt && this.settings.jwt.records && this.settings.jwt.records.endpoint;
        if (typeof recordsEndpoint !== "string" || !recordsEndpoint) {
            throw new Error("The Blog Records endpoint is not configured.");
        }

        const response = await fetch(
            recordsEndpoint.replace(/\\/+$/, "") + "/v1/push/subscriptions",
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ endpoint, p256dh, auth }),
                mode: "cors",
                credentials: "omit"
            }
        );

        if (!response.ok) {
            const detail = await response.json().catch(() => null);
            throw new Error(
                (detail && detail.error) || "Blog Records rejected the subscription (" + response.status + ")."
            );
        }

        return subscription;
    }
}
