/**
 * @file AdminPushSubscriptions.mjs
 * @description Reads and displays browser push subscriptions stored by Blog Records.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

/**
 * Initializes the administrative push subscription list.
 * @param {Object} options
 * @param {Object} options.recordsManager - Existing authenticated Records API client.
 * @param {HTMLElement} options.root - Subscription list container.
 * @param {HTMLElement|null} options.refreshButton - Subscription refresh button.
 * @return {{load: Function}} The subscription list controller.
 */
export const initAdminPushSubscriptions = ({
    recordsManager,
    root,
    refreshButton = null
} = {}) => {
    if (!recordsManager || !root) {
        throw new TypeError("Push subscriptions dependencies are unavailable.");
    }

    let loading = false;

    /**
     * Escapes text before placing it in an HTML attribute or text template.
     * @param {*} value
     * @return {string}
     */
    const escapeHTML = value => String(value ?? "").replace(
        /[&<>"']/g,
        character => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[character]
    );

    /**
     * Returns a compact endpoint preview containing only its protocol and host.
     * @param {string} endpoint
     * @return {string}
     */
    const getEndpointPreview = endpoint => {
        try {
            const url = new URL(String(endpoint));
            return `${url.protocol}//${url.host}/...`;
        } catch {
            return "Invalid endpoint";
        }
    };

    /**
     * Renders the subscriptions returned by Blog Records.
     * @param {Array<Object>} subscriptions
     * @param {number} total
     * @return {void}
     */
    const render = (subscriptions, total) => {
        if (!subscriptions.length) {
            root.innerHTML = `
                <div class="border bg-white text-center text-muted p-4">
                    <p class="font-weight-bold mb-1">No subscriptions found.</p>
                    <p class="small mb-0">0 registered browsers.</p>
                </div>
            `;
            return;
        }

        root.innerHTML = `
            <div class="small text-muted mb-3">
                Registered subscriptions: <strong>${total}</strong>
            </div>
            <div class="list-group">
                ${subscriptions.map((subscription, index) => `
                    <article class="list-group-item">
                        <div class="d-flex flex-wrap justify-content-between align-items-center mb-2">
                            <strong>Browser subscription #${index + 1}</strong>
                            <span class="badge badge-success">Saved</span>
                        </div>
                        <p class="small text-break mb-2">${escapeHTML(getEndpointPreview(subscription.endpoint))}</p>
                        <div class="small text-muted">
                            p256dh: ${subscription.p256dh ? "Available" : "Missing"}
                            <span class="mx-2">·</span>
                            auth: ${subscription.auth ? "Available" : "Missing"}
                        </div>
                    </article>
                `).join("")}
            </div>
        `;
    };

    /**
     * Retrieves the saved subscriptions from the authenticated Blog Records endpoint.
     * @return {Promise<void>}
     */
    const load = async () => {
        if (loading) return;

        loading = true;
        if (refreshButton) refreshButton.disabled = true;
        root.textContent = "Loading registered subscriptions...";

        try {
            const token = recordsManager.getAccessToken();
            if (!token) {
                throw new Error("No valid JWT for blog-records was found. Create or renew a credential in the Credentials section.");
            }

            const data = await recordsManager.request(
                "/v1/push/subscriptions",
                { token }
            );

            if (
                data.success !== true ||
                !Array.isArray(data.subscriptions) ||
                !Number.isSafeInteger(data.total) ||
                data.total < 0
            ) {
                throw new Error("Invalid subscription list response.");
            }

            render(data.subscriptions, data.total);
        } catch (error) {
            root.innerHTML = `
                <div class="alert alert-danger rounded-0 mb-0">${escapeHTML(error.message || "Could not load push subscriptions.")}</div>
            `;
            console.error("[WEB PUSH]: Failed to load admin subscriptions.", error);
        } finally {
            loading = false;
            if (refreshButton) refreshButton.disabled = false;
        }
    };

    refreshButton?.addEventListener("click", load);

    return { load };
};
