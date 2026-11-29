/**
 * @file InstallPrompt.mjs
 * @description Automated installation of the site as an app. Captures the beforeinstallprompt event as soon as this module is evaluated, so the browser event is not lost, and shows the drawer button only while the browser offers the installation. Hides the button when the app is already installed or running in standalone mode.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

/**
 * Selector of the drawer button that triggers the installation.
 * @type {string}
 */
const BUTTON_SELECTOR = "#drawer-install-app";

/**
 * Deferred browser event, kept until the user accepts or the app is installed.
 * @type {Event|null}
 */
let deferredPrompt = null;

/**
 * Whether the offline copy is installed. The app install button is only offered after it.
 * @type {boolean}
 */
let offlineInstalled = false;

/**
 * Functions that refresh the button when the install state changes.
 * @type {Function[]}
 */
const listeners = [];

/**
 * Calls every refresh function.
 * @return {void}
 */
const notify = () => listeners.forEach(refresh => refresh());

window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    deferredPrompt = event;
    notify();
});

window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    notify();
    requestPersistentStorage();
});

/**
 * Asks the browser to keep the offline data (cache and IndexedDB) instead of clearing it under storage pressure.
 * No prompt is shown to the user in Chromium; the browser decides and returns true or false.
 * @return {Promise<void>}
 */
const requestPersistentStorage = async () => {
    try {
        if (navigator.storage?.persist) {
            await navigator.storage.persist();
        }
    } catch (error) {
        console.warn("[InstallPrompt]: Could not request persistent storage:", error);
    }
};

/**
 * Checks whether the app is already running as an installed application.
 * @return {boolean} True in standalone or fullscreen display mode, or on iOS home screen.
 */
const isStandalone = () =>
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    window.navigator.standalone === true;

/**
 * Sets whether the offline copy is installed, and refreshes the install button.
 * @param {boolean} value - True when the user has installed the offline copy.
 * @return {void}
 */
export function setOfflineInstalled(value) {
    offlineInstalled = value === true;
    notify();
}

/**
 * Binds the drawer install button.
 * @description The button stays hidden until the offline copy is installed and the browser makes the app installation available. Clicking it opens the browser prompt, which requires a user gesture.
 * @return {void}
 */
export function bindInstallButton() {
    const button = document.querySelector(BUTTON_SELECTOR);
    if (!button || isStandalone()) return;

    const refresh = () => button.classList.toggle("d-none", !(deferredPrompt && offlineInstalled));
    refresh();
    listeners.push(refresh);

    button.addEventListener("click", async () => {
        if (!deferredPrompt) return;

        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;

        if (outcome === "accepted") deferredPrompt = null;
        refresh();
    });
}
