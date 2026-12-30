/**
 * @file AdminWebPushConfig.mjs
 * @description Manages browser-local VAPID keys and publishes the public key to the blog settings.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

import { generateVAPIDKeys } from "../lib/WebPush.mjs";

const STORAGE_STORE = "credentials";
const STORAGE_KEY = "webpush-keys";
const SETTINGS_PATH = "config/settings.json";

/**
 * Decodes a GitHub Contents API Base64 response as UTF-8 text.
 * @param {string} content
 * @return {string}
 */
const decodeGitHubContent = content => {
    const binary = atob(content.replace(/\s/g, ""));
    const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
    return new TextDecoder().decode(bytes);
};

/**
 * Initializes VAPID key generation, local persistence and public-key publication.
 * @param {Object} options
 * @param {Object} options.settings - Loaded blog settings.
 * @param {Object} options.database - Existing IndexedDB connection.
 * @param {Object} options.adminSession - Authenticated GitHub session controller.
 * @return {void}
 */
export const initAdminWebPushConfig = ({ settings, database, adminSession } = {}) => {
    const status = document.getElementById("admin-webpush-keys-status");
    const publishStatus = document.getElementById("admin-webpush-publish-status");
    const generateButton = document.getElementById("admin-webpush-generate");
    const publishButton = document.getElementById("admin-webpush-publish");

    if (!status || !publishStatus || !generateButton || !publishButton) return;

    let storedKeys = null;

    /**
     * Updates the configuration status and available actions.
     * @return {void}
     */
    const render = () => {
        const hasKeys = Boolean(
            storedKeys &&
            typeof storedKeys.publicKey === "string" &&
            typeof storedKeys.privateKey === "string"
        );
        const published = hasKeys && settings.webpushPublicKey === storedKeys.publicKey;

        status.textContent = !hasKeys
            ? "No VAPID key pair has been generated in this browser."
            : published
              ? "VAPID key pair generated and stored in this browser. Public key successfully published."
              : "VAPID key pair generated and stored in this browser. Public key is not published or differs from the published key.";

        generateButton.hidden = hasKeys;
        publishButton.hidden = !hasKeys || published;
        generateButton.disabled = false;
        publishButton.disabled = false;
    };

    /**
     * Loads the VAPID key pair from the existing credentials Object Store.
     * @return {Promise<void>}
     */
    const loadKeys = async () => {
        if (!database || typeof database.read !== "function") {
            throw new Error("IndexedDB connection is unavailable.");
        }
        storedKeys = await database.read({
            tbn: STORAGE_STORE,
            tbk: STORAGE_KEY
        });
        if (!storedKeys || typeof storedKeys !== "object" || Array.isArray(storedKeys)) {
            storedKeys = null;
        }
        render();
    };

    generateButton.addEventListener("click", async () => {
        generateButton.disabled = true;
        status.textContent = "Generating VAPID keys...";
        publishStatus.textContent = "";

        try {
            await loadKeys();
            if (storedKeys) {
                render();
                return;
            }

            const keys = await generateVAPIDKeys();
            await database.update([{
                tbn: STORAGE_STORE,
                tbk: STORAGE_KEY,
                tbv: {
                    publicKey: keys.publicKey,
                    privateKey: keys.privateKey
                }
            }]);
            storedKeys = keys;
            render();
        } catch (error) {
            status.textContent = "Could not generate or store VAPID keys.";
            console.error("[WEB PUSH]: VAPID key generation failed.", error);
            generateButton.disabled = false;
        }
    });

    publishButton.addEventListener("click", async () => {
        publishButton.disabled = true;
        publishStatus.className = "small text-muted mb-0";
        publishStatus.textContent = "Publishing the public key to GitHub...";

        try {
            const sessionOk = await adminSession.ensureValidSession(false);
            const api = adminSession.getApi();
            if (!sessionOk || !api) {
                throw new Error("GitHub authentication is unavailable.");
            }

            const { owner, name, branch } = adminSession.repository;
            const repository = api.GHInstance.getRepo(owner, name);
            const response = await repository.getContents(
                branch,
                SETTINGS_PATH
            );
            const fileContent = response?.data?.content;
            if (typeof fileContent !== "string" || !fileContent) {
                throw new Error("GitHub did not return the settings file content.");
            }

            const remoteSettings = JSON.parse(decodeGitHubContent(fileContent));
            remoteSettings.webpushPublicKey = storedKeys.publicKey;

            api.setRepo(owner, name);
            await api.setBranch(branch);
            await api.pushFiles(
                "Configure Web Push public VAPID key",
                [{
                    path: SETTINGS_PATH,
                    content: JSON.stringify(remoteSettings, null, 4) + "\n"
                }]
            );

            settings.webpushPublicKey = storedKeys.publicKey;
            publishStatus.className = "small text-success mb-0";
            publishStatus.textContent = "Public VAPID key published successfully.";
            render();
        } catch (error) {
            publishStatus.className = "small text-danger mb-0";
            publishStatus.textContent = "Could not publish the public VAPID key.";
            console.error("[WEB PUSH]: Public VAPID key publication failed.", error);
            publishButton.disabled = false;
        }
    });

    loadKeys().catch(error => {
        status.textContent = "Could not read VAPID keys from IndexedDB.";
        console.error("[WEB PUSH]: Could not load VAPID keys.", error);
    });
};
