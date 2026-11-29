/**
 * @file OfflineInstaller.mjs
 * @description User interface of the offline installation. Mounts a terminal-like log inside the offline modal, shows the state of the installation, and runs OfflineCache.installOffline when the user confirms. The buttons are hidden while the installation runs and the modal closes itself after a successful installation. The shared preferences object is updated in place, so the next preference save keeps the offline flag.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

import { isInstalled, installOffline, clearIfDisabled } from "../lib/OfflineCache.mjs";
import { setOfflineInstalled } from "../lib/InstallPrompt.mjs";

/**
 * Selector of the modal section that holds the offline installation.
 * @type {string}
 */
const MODAL_SELECTOR = "#modal-offline-resources";

/**
 * Selector of the modal body that receives the terminal.
 * @type {string}
 */
const CONTENT_SELECTOR = "#modal-offline-content";

/**
 * Selector of the row that holds the confirm and cancel buttons.
 * @type {string}
 */
const BUTTONS_ROW_SELECTOR = ".col-12.px-0.pa";

/**
 * Selector of the confirm button. The template must carry the data-offline-install attribute.
 * @type {string}
 */
const INSTALL_SELECTOR = "[data-offline-install]";

/**
 * Selector of the cancel button, which is the modal's own dismiss control.
 * @type {string}
 */
const CANCEL_SELECTOR = ".btn-danger[data-dismiss=\"modal\"]";

/**
 * Delay, in milliseconds, between the success message and the automatic close of the modal.
 * @type {number}
 */
const CLOSE_DELAY = 2000;

/**
 * Key of the offline flag in the shared preferences object.
 * @type {string}
 */
const PREFERENCE_KEY = "offlineStorage";

/**
 * Does nothing. Used as default for optional callbacks.
 * @return {void}
 */
const noop = () => {};

/**
 * Returns a text for the terminal, using the translator when available.
 * @param {Function|undefined} translate - Translator that receives a key and returns a text.
 * @param {string} key - Translation key, without the "modals.offline.log." prefix.
 * @param {string} fallback - Text used when the translator does not return anything.
 * @return {string} The text to show.
 */
const text = (translate, key, fallback) => {
    const value = typeof translate === "function" ? translate(`modals.offline.log.${key}`) : null;
    return value && value !== `modals.offline.log.${key}` ? value : fallback;
};

/**
 * Creates the terminal element. It starts hidden and is shown when the installation starts.
 * Its colors come from the Bootstrap classes bg-dark and text-white.
 * @return {HTMLElement} The terminal container.
 */
const createTerminal = () => {
    const terminal = document.createElement("div");
    terminal.className = "offline-terminal d-none mx-3 mb-2 bg-dark text-white text-monospace p-2 small overflow-auto";
    terminal.style.height = "200px";
    terminal.setAttribute("role", "log");
    terminal.setAttribute("aria-live", "polite");
    return terminal;
};

/**
 * Appends one line to the terminal and scrolls it to the end.
 * @description The text is set with textContent, so file names are never interpreted as HTML.
 * @param {HTMLElement} terminal - Terminal container.
 * @param {string} message - Text of the line.
 * @param {string} [className=""] - Extra class for the line, such as "text-warning" or "text-danger".
 * @return {void}
 */
const writeLine = (terminal, message, className = "") => {
    const line = document.createElement("div");
    if (className) line.className = className;
    line.textContent = message;
    terminal.appendChild(line);
    terminal.scrollTop = terminal.scrollHeight;
};

/**
 * Mounts the offline installer inside the offline modal.
 * @description Creates the terminal once, updates the confirm button according to the installed state, and runs the installation on confirm. The buttons are hidden while the installation runs. On success the modal closes after CLOSE_DELAY; on failure the buttons come back so the user can try again or cancel. Calling it more than once is safe.
 * @param {Object} options
 * @param {Object} options.settings - Parsed config/settings.json.
 * @param {Object} options.database - Connection returned by AWIndexedDB.open().
 * @param {Object} options.preferences - User preferences object shared with setup.mjs. Its offlineStorage key is updated in place.
 * @param {Function} [options.translate] - Translator used for the terminal messages.
 * @return {Promise<{refresh: Function}|null>} Object with a refresh method, or null when the modal does not exist on the page.
 */
export async function mountOfflineInstaller({ settings, database, preferences, translate }) {
    const modal = document.querySelector(MODAL_SELECTOR);
    const body = modal?.querySelector(CONTENT_SELECTOR);
    const button = modal?.querySelector(INSTALL_SELECTOR);
    if (!modal || !body || !button) return null;

    const buttonsRow = body.querySelector(BUTTONS_ROW_SELECTOR);
    const cancelButton = modal.querySelector(CANCEL_SELECTOR);

    let terminal = body.querySelector(".offline-terminal");
    if (!terminal) {
        terminal = createTerminal();
        body.insertBefore(terminal, buttonsRow ?? null);
    }

    /**
     * Shows the buttons row again.
     * @return {void}
     */
    const showButtons = () => buttonsRow?.classList.remove("d-none");

    /**
     * Hides the buttons row.
     * @return {void}
     */
    const hideButtons = () => buttonsRow?.classList.add("d-none");

    /**
     * Closes the modal through its own cancel control, which is hidden but still dispatches the dismiss click.
     * @return {void}
     */
    const closeModal = () => cancelButton?.click();

    /**
     * Updates the confirm button and the terminal according to the installed state.
     * @return {Promise<void>}
     */
    const refresh = async () => {
        await clearIfDisabled(database, settings).catch(noop);
        const installed = await isInstalled(database, settings);
        button.disabled = installed;
        if (installed) {
            terminal.classList.remove("d-none");
            writeLine(terminal, text(translate, "already", "Offline copy already installed."), "text-success");
        }
    };

    button.addEventListener("click", async () => {
        if (button.disabled) return;

        button.disabled = true;
        hideButtons();
        terminal.classList.remove("d-none");
        writeLine(terminal, text(translate, "start", "Starting offline installation..."));

        try {
            await installOffline({
                settings,
                database,
                onStart: ({ total: count }) => {
                    writeLine(terminal, `${text(translate, "total", "Files to store")}: ${count}`);
                },
                onProgress: ({ current, total: count, url }) => {
                    const percent = Math.floor((current / count) * 100);
                    writeLine(terminal, `[${current}/${count}] ${percent}% ok ${url}`);
                },
                onDone: ({ total: count }) => {
                    writeLine(terminal, `${text(translate, "done", "Installation complete")}: ${count}/${count}`, "text-success");
                    preferences[PREFERENCE_KEY] = true;
                    button.disabled = true;
                    document.getElementById("drawer-offline")?.classList.add("d-none");
                    setOfflineInstalled(true);
                    setTimeout(closeModal, CLOSE_DELAY);
                },
                onError: ({ url, message }) => {
                    const where = url ? ` (${url})` : "";
                    writeLine(terminal, `${text(translate, "error", "Installation failed")}${where}: ${message}`, "text-danger");
                    writeLine(terminal, text(translate, "rollback", "Partial copy removed. Try again."), "text-warning");
                }
            });
        } catch {
            // The error is already shown by onError. The buttons come back so the user can try again or cancel.
            button.disabled = false;
            showButtons();
        }
    });

    await refresh();

    return { refresh };
}
