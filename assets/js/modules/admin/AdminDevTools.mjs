/**
 * @file AdminDevTools.mjs
 * @description Admin UI controller for inspecting and clearing browser storage, service workers, caches, and cookies.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

import _ from "../helpers/Exporter.mjs";
import { dc, wd } from "../helpers/Exporter.mjs";
import { escHTML } from "../routes/AuthorCache.mjs";
import BootstrapNative from "../vendor/bootstrap-native.mjs";

/**
 * Builds the HTML of a devtools action button.
 * @param {string} action
 * @param {string} label
 * @param {string} [attributes=""]
 * @return {string}
 */
const devToolsButton = (action, label, attributes = "") => `
    <button
        type="button"
        class="btn btn-sm btn-outline-danger rounded-0 mt-2"
        data-devtools-action="${action}"
        ${attributes}>
        ${escHTML(label)}
    </button>
`;

/**
 * Builds the HTML of a devtools error message.
 * @param {Error|string} error
 * @return {string}
 */
const devToolsError = error => `
    <p class="text-danger mb-0">
        ${escHTML(error?.message || String(error))}
    </p>
`;

/**
 * Renders the registered service workers in devtools.
 * @param {Object} result - Result of DevTools.refresh().
 */
const renderServiceWorkers = result => {
    const root = dc.getElementById("admin-devtools-service-workers");
    if (!root) return;

    if (!result.registrations.length) {
        root.textContent = tr("no_sw");
        return;
    }

    root.innerHTML = result.registrations
        .map(
            registration => `
        <article class="border-bottom pb-3 mb-3">
            <p class="font-weight-bold mb-1">
                ${escHTML(registration.scope)}
            </p>

            ${["active", "waiting", "installing"]
                .map(state => {
                    const worker = registration[state];

                    return worker
                        ? `
                    <div class="mb-1">
                        <strong>${state}:</strong>
                        ${escHTML(worker.state)}
                        <div class="text-muted text-break">
                            ${escHTML(worker.scriptURL)}
                        </div>
                    </div>
                `
                        : "";
                })
                .join("")}

            ${devToolsButton(
                "unregister-sw",
                tr("unregister_action"),
                `data-scope="${escHTML(registration.scope)}"`
            )}
        </article>
    `
        )
        .join("");
};

/**
 * Renders the IndexedDB databases and their object stores in devtools.
 * @param {Object} result
 */
const renderIndexedDB = result => {
    const root = dc.getElementById("admin-devtools-indexeddb");
    if (!root) return;

    if (!result.databases.length) {
        root.textContent = tr("no_idb");
        return;
    }

    root.innerHTML = result.databases
        .map(
            database => `
        <article class="border-bottom pb-3 mb-3">
            <p class="font-weight-bold mb-1">
                ${escHTML(database.name)}
            </p>

            <p class="text-muted mb-1">
                Versão: ${escHTML(database.version ?? "—")}
            </p>

            ${
                database.isApplicationDatabase
                    ? `
                <p class="text-success mb-1">
                    Banco da aplicação
                </p>

                <strong>Object Stores:</strong>

                <ul class="mb-2">
                    ${(database.objectStores || [])
                        .map(
                            store => `
                        <li>${escHTML(store)}</li>
                    `
                        )
                        .join("")}
                </ul>

                ${devToolsButton(
                    "delete-db",
                    tr("delete_db"),
                    `data-name="${escHTML(database.name)}" data-app-db="true"`
                )}
            `
                    : `
                ${devToolsButton(
                    "delete-db",
                    tr("delete_db"),
                    `data-name="${escHTML(database.name)}"`
                )}
            `
            }
        </article>
    `
        )
        .join("");
};

/**
 * Renders the Cache Storage entries in devtools.
 * @param {Object} result
 */
const renderCaches = result => {
    const root = dc.getElementById("admin-devtools-cache-storage");
    if (!root) return;

    if (!result.caches.length) {
        root.textContent = tr("no_cache");
        return;
    }

    root.innerHTML = result.caches
        .map(
            cache => `
        <article class="border-bottom pb-3 mb-3">
            <p class="font-weight-bold mb-1">
                ${escHTML(cache.name)}
            </p>

            <p class="text-muted mb-2">
                Entradas: ${cache.count}
            </p>

            <ul class="mb-2 pl-3">
                ${cache.entries
                    .map(
                        url => `
                    <li class="text-break">${escHTML(url)}</li>
                `
                    )
                    .join("")}
            </ul>

            ${devToolsButton(
                "delete-cache",
                tr("delete_cache"),
                `data-name="${escHTML(cache.name)}"`
            )}
        </article>
    `
        )
        .join("");
};

/**
 * Renders the localStorage and sessionStorage areas in devtools.
 * @param {Object} result
 */
const renderWebStorage = result => {
    const root = dc.getElementById("admin-devtools-local-storage");
    if (!root) return;

    const renderArea = (name, storage) => `
        <section class="mb-4">
            <h4 class="h6">${name}</h4>

            <p class="text-muted mb-2">
                Registros: ${storage.count}
            </p>

            ${
                storage.entries.length
                    ? `
                ${storage.entries
                    .map(
                        entry => `
                    <div class="border-bottom py-2">
                        <strong class="text-break">
                            ${escHTML(entry.key)}
                        </strong>

                        <pre class="small bg-light border p-2 mt-1 mb-0 text-break">${escHTML(entry.value)}</pre>
                    </div>
                `
                    )
                    .join("")}
            `
                    : `
                <p class="text-muted">${tr("no_records")}</p>
            `
            }

            ${devToolsButton(
                "clear-storage",
                `Limpar ${name}`,
                `data-type="${name}"`
            )}
        </section>
    `;

    root.innerHTML =
        renderArea("Local Storage", result.localStorage) +
        renderArea("Session Storage", result.sessionStorage);
};

/**
 * Renders the accessible cookies in devtools.
 * @param {Object} result
 */
const renderCookies = result => {
    const root = dc.getElementById("admin-devtools-cookies");
    if (!root) return;

    if (!result.cookies.length) {
        root.textContent = tr("no_cookies");
        return;
    }

    root.innerHTML = result.cookies
        .map(
            cookie => `
        <article class="border-bottom pb-3 mb-3">
            <strong>${escHTML(cookie.name)}</strong>

            <pre class="small bg-light border p-2 mt-1 text-break">${escHTML(cookie.value)}</pre>

            <p class="text-muted mb-1">
                Domínio: ${escHTML(cookie.domain || "—")}
            </p>

            <p class="text-muted mb-1">
                Caminho: ${escHTML(cookie.path || "—")}
            </p>

            <p class="text-muted mb-1">
                SameSite: ${escHTML(cookie.sameSite || "—")}
            </p>

            ${devToolsButton(
                "delete-cookie",
                tr("delete_cookie"),
                `data-name="${escHTML(cookie.name)}"
                 data-domain="${escHTML(cookie.domain || "")}"
                 data-path="${escHTML(cookie.path || "/")}"`
            )}
        </article>
    `
        )
        .join("");
};

/**
 * Initializes the browser developer-tools panel in the admin dashboard.
 * @param {Object} options
 * @param {HTMLElement|null} options.root - DevTools view root element.
 * @param {Object} options.settings - Application settings JSON.
 * @param {Object} options.devTools - DeveloperTools instance.
 * @return {{ loadDevTools: Function }}
 */
/**
 * Translator set by initAdminDevTools. Defaults to returning the key.
 * @type {Function}
 */
let translateKey = key => key;

/**
 * Returns the translated text of a dev tools message.
 * @param {string} key - Key under admin_dashboard.devtools, such as "no_sw".
 * @return {string} The translated text, or the key when it is missing.
 */
const tr = key => translateKey(`admin_dashboard.devtools.${key}`) || key;

/**
 * Formats a value for the console output.
 * @description Headers and Map instances are converted to plain objects so their content is visible.
 * @param {*} value - Any value.
 * @return {string} Readable text.
 */
const formatConsoleValue = value => {
    const ancestors = new Set();

    const withAncestor = (item, serialize) => {
        ancestors.add(item);
        try {
            return serialize();
        } finally {
            ancestors.delete(item);
        }
    };

    const serialize = item => {
        if (item === null) return null;

        switch (typeof item) {
            case "string":
            case "number":
            case "boolean":
                return item;
            case "bigint":
                return `${item}n`;
            case "undefined":
                return "undefined";
            case "symbol":
                return item.toString();
            case "function":
                return `[Function ${item.name || "anonymous"}]`;
            default:
                break;
        }

        if (item instanceof Error) {
            return { name: item.name, message: item.message, stack: item.stack || null };
        }

        if (item instanceof Node) {
            const id = item.id ? `#${item.id}` : "";
            return `[${item.nodeName.toLowerCase()}${id}]`;
        }

        if (ancestors.has(item)) return "[Circular]";

        if (item instanceof Date) return item.toISOString();

        return withAncestor(item, () => {
            if (item instanceof Map) {
                return { Map: Array.from(item, ([key, entry]) => [String(key), serialize(entry)]) };
            }

            if (item instanceof Set) {
                return { Set: Array.from(item, serialize) };
            }

            if (typeof Headers !== "undefined" && item instanceof Headers) {
                return Object.fromEntries(item.entries());
            }

            if (Array.isArray(item)) {
                return item.map(serialize);
            }

            const result = {};
            for (const key of Object.keys(item)) {
                result[key] = serialize(item[key]);
            }
            return result;
        });
    };

    if (typeof value === "string") return value;

    try {
        return JSON.stringify(serialize(value), null, 2);
    } catch {
        return `[unserializable ${Object.prototype.toString.call(value)}]`;
    }
};

/**
 * Runs the code typed in the DevTools console card and returns what it printed.
 * @description Runs as an async function in the page, with the admin session. The code can read and change the page state, so only paste code you trust. While it runs, console.log, console.warn and console.error are captured into the output.
 * @param {string} source - JavaScript code to run.
 * @return {Promise<string>} The captured output, the returned value and any error.
 */
const runDevToolsCode = async source => {
    const lines = [];
    const original = { log: console.log, warn: console.warn, error: console.error };
    const capture = level => (...args) => lines.push(`[${level}] ${args.map(formatConsoleValue).join(" ")}`);

    console.log = capture("log");
    console.warn = capture("warn");
    console.error = capture("error");

    try {
        const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
        const result = await new AsyncFunction(source)();
        if (result !== undefined) lines.push(`=> ${formatConsoleValue(result)}`);
    } catch (error) {
        lines.push(`[error] ${error?.message || String(error)}`);
    } finally {
        console.log = original.log;
        console.warn = original.warn;
        console.error = original.error;
    }

    return lines.join("\n");
};

const PERMISSION_LIST = [
    { name: "geolocation", label: "Geolocalização", supported: () => "geolocation" in navigator },
    { name: "notifications", label: "Notificações", supported: () => "Notification" in window },
    { name: "push", label: "Push", supported: () => "PushManager" in window },
    { name: "camera", label: "Câmera", supported: () => !!navigator.mediaDevices?.getUserMedia },
    { name: "microphone", label: "Microfone", supported: () => !!navigator.mediaDevices?.getUserMedia },
    { name: "persistent-storage", label: "Armazenamento persistente", supported: () => !!navigator.storage?.persist },
    { name: "clipboard-read", label: "Leitura da área de transferência", supported: () => !!navigator.clipboard?.readText },
    { name: "clipboard-write", label: "Escrita na área de transferência", supported: () => !!navigator.clipboard?.writeText },
    { name: "screen-wake-lock", label: "Bloqueio de tela", supported: () => "wakeLock" in navigator }
];

/**
 * Reads the real permission state from the browser. When the query fails, returns the error name and message
 * the browser reports, without any substitute value.
 * @param {string} name - Permission name for navigator.permissions.query.
 * @return {Promise<string>}
 */
const queryPermissionState = async name => {
    try {
        // Chrome requires userVisibleOnly for the push permission query.
        const descriptor = name === "push" ? { name, userVisibleOnly: true } : { name };
        const status = await navigator.permissions.query(descriptor);
        return status.state;
    } catch (error) {
        return `erro: ${error?.name || "desconhecido"}${error?.message ? ` (${error.message})` : ""}`;
    }
};

/**
 * Renders the permissions table: support of each API and the current permission state.
 * Nothing is requested from the user here; the list only reads the state.
 * @return {Promise<void>}
 */
const renderPermissions = async () => {
    const root = dc.getElementById("devtools-permissions");
    if (!root) return;

    const rows = await Promise.all(
        PERMISSION_LIST.map(async item => ({
            label: item.label,
            name: item.name,
            supported: (() => { try { return Boolean(item.supported()); } catch { return false; } })(),
            state: await queryPermissionState(item.name)
        }))
    );

    root.innerHTML = `
        <div class="table-responsive">
            <table class="table table-sm small mb-0">
                <thead>
                    <tr><th>API</th><th>Suporte</th><th>Permissão</th></tr>
                </thead>
                <tbody>
                    ${rows.map(row => `
                        <tr>
                            <td>${escHTML(row.label)} <code>${escHTML(row.name)}</code></td>
                            <td>${row.supported ? "sim" : "não"}</td>
                            <td>${escHTML(row.state)}</td>
                        </tr>
                    `).join("")}
                </tbody>
            </table>
        </div>
    `;
};

export const initAdminDevTools = ({ root: devToolsRoot, settings, devTools, translate }) => {
    if (translate) translateKey = translate;
    if (devToolsRoot) {
        const devToolsServiceWorkers = document.createElement("div");
        devToolsServiceWorkers.className = "col-12 mb-4";
        devToolsServiceWorkers.innerHTML = `
            <div class="card rounded-0 border">
                <div class="card-header bg-white py-2">
                    <h3 class="h6 mb-0">Service Workers</h3>
                </div>
                <div class="card-body">
                    <div id="admin-devtools-service-workers" class="small"></div>
                </div>
            </div>
        `;

        dc.getElementById("devtools-storage-row")?.prepend(devToolsServiceWorkers);

        const consoleCard = document.createElement("div");
        consoleCard.className = "col-12 mb-4";
        consoleCard.innerHTML = `
            <div class="card rounded-0 border">
                <div class="card-header bg-white py-2">
                    <h3 class="h6 mb-0">${tr("console_title")}</h3>
                </div>
                <div class="card-body">
                    <textarea class="form-control rounded-0 mb-2" rows="6" spellcheck="false" data-devtools-console-input></textarea>
                    <button type="button" class="btn btn-sm btn-outline-info rounded-0" data-devtools-console-run>${tr("run")}</button>
                    <button type="button" class="btn btn-sm btn-outline-secondary rounded-0 ml-1" data-devtools-console-copy>⧉</button>
                    <pre class="small bg-dark text-white p-2 mt-2 mb-0 overflow-auto" style="max-height: 240px;" data-devtools-console-output></pre>
                </div>
            </div>
        `;
        dc.getElementById("devtools-console-row")?.appendChild(consoleCard);

        const consoleInput = consoleCard.querySelector("[data-devtools-console-input]");
        const consoleOutput = consoleCard.querySelector("[data-devtools-console-output]");
        consoleCard.querySelector("[data-devtools-console-run]").addEventListener("click", async () => {
            consoleOutput.textContent = await runDevToolsCode(consoleInput.value);
        });
        const copyButton = consoleCard.querySelector("[data-devtools-console-copy]");
        copyButton.title = translateKey("words.copy") || "Copy";
        copyButton.setAttribute("aria-label", copyButton.title);
        consoleCard.querySelector("[data-devtools-console-copy]").addEventListener("click", async () => {
            await navigator.clipboard?.writeText(consoleOutput.textContent).catch(() => {});
        });
    }

    if (devToolsRoot) {
        const tabs = devToolsRoot.querySelectorAll("[data-devtools-tab]");
        tabs.forEach(tab => {
            tab.addEventListener("click", () => {
                const target = tab.dataset.devtoolsTab;
                tabs.forEach(item => {
                    const active = item === tab;
                    item.classList.toggle("active", active);
                    item.setAttribute("aria-selected", String(active));
                });
                devToolsRoot.querySelectorAll("[data-devtools-pane]").forEach(pane => {
                    pane.hidden = pane.dataset.devtoolsPane !== target;
                });
                if (target === "permissions") renderPermissions().catch(() => {});
            });
        });
    }

    let devToolsLoading = false;

    /**
     * Refreshes and renders the devtools data.
     * @return {Promise<void>}
     */
    const loadDevTools = async () => {
        if (devToolsLoading || !devToolsRoot) return;

        devToolsLoading = true;

        try {
            const result = await devTools.refresh();

            const renderers = {
                serviceWorkers: renderServiceWorkers,
                indexedDB: renderIndexedDB,
                caches: renderCaches,
                webStorage: renderWebStorage,
                cookies: renderCookies
            };

            renderPermissions().catch(() => {});

            Object.entries(renderers).forEach(([name, render]) => {
                const error = result.errors[name];

                if (error) {
                    const target = {
                        serviceWorkers: "admin-devtools-service-workers",
                        indexedDB: "admin-devtools-indexeddb",
                        caches: "admin-devtools-cache-storage",
                        webStorage: "admin-devtools-local-storage",
                        cookies: "admin-devtools-cookies"
                    }[name];

                    const element = dc.getElementById(target);

                    if (element) {
                        element.innerHTML = devToolsError(error.message);
                    }
                    return;
                }

                if (result.data[name]) {
                    render(result.data[name]);
                }
            });
        } catch (error) {
            console.error("[DEVTOOLS]:", error);
        } finally {
            devToolsLoading = false;
        }
    };

    const devToolsConfirmModalElement = dc.getElementById(
        "admin-modal-devtools-confirm"
    );
    const devToolsConfirmModal = devToolsConfirmModalElement
        ? new BootstrapNative.Modal(devToolsConfirmModalElement)
        : null;
    const devToolsConfirmTitle = dc.getElementById(
        "admin-modal-devtools-confirm-title"
    );
    const devToolsConfirmMessage = dc.getElementById(
        "admin-modal-devtools-confirm-message"
    );
    const devToolsConfirmTarget = dc.getElementById(
        "admin-modal-devtools-confirm-target"
    );
    const devToolsConfirmWarning = dc.getElementById(
        "admin-modal-devtools-confirm-warning"
    );
    const devToolsConfirmError = dc.getElementById(
        "admin-modal-devtools-confirm-error"
    );
    const devToolsConfirmSubmitButton = dc.getElementById(
        "admin-devtools-confirm-submit"
    );
    const devToolsConfirmCancelButton = dc.getElementById(
        "admin-devtools-confirm-cancel"
    );

    let pendingDevToolsOperation = null;

    /**
     * Opens the Bootstrap confirmation modal for a DevTools destructive operation.
     * @param {Object} operation
     */
    const openDevToolsConfirmModal = operation => {
        if (!devToolsConfirmModal) return;

        pendingDevToolsOperation = operation;

        if (devToolsConfirmTitle) {
            devToolsConfirmTitle.textContent =
                operation.title || tr("confirm_title");
        }

        if (devToolsConfirmMessage) {
            devToolsConfirmMessage.textContent =
                operation.message || tr("confirm_action");
        }

        if (devToolsConfirmTarget) {
            const targetText = operation.target || "";
            devToolsConfirmTarget.textContent = targetText;
            devToolsConfirmTarget.hidden = !targetText;
        }

        if (devToolsConfirmWarning) {
            devToolsConfirmWarning.hidden = !operation.isAppDb;
        }

        if (devToolsConfirmError) {
            devToolsConfirmError.textContent = "";
            devToolsConfirmError.hidden = true;
        }

        if (devToolsConfirmSubmitButton) {
            devToolsConfirmSubmitButton.textContent =
                operation.submitLabel || tr("submit_delete");
            devToolsConfirmSubmitButton.disabled = false;
        }

        if (devToolsConfirmCancelButton) {
            devToolsConfirmCancelButton.disabled = false;
        }

        devToolsConfirmModal.show();
    };

    if (devToolsConfirmModalElement) {
        devToolsConfirmModalElement.addEventListener("hidden.bs.modal", () => {
            if (
                devToolsConfirmSubmitButton &&
                !devToolsConfirmSubmitButton.disabled
            ) {
                pendingDevToolsOperation = null;
            }
        });
    }

    if (devToolsConfirmSubmitButton) {
        devToolsConfirmSubmitButton.addEventListener("click", async () => {
            if (!pendingDevToolsOperation) return;

            const operation = pendingDevToolsOperation;

            devToolsConfirmSubmitButton.disabled = true;
            if (devToolsConfirmCancelButton) {
                devToolsConfirmCancelButton.disabled = true;
            }
            if (devToolsConfirmError) {
                devToolsConfirmError.textContent = "";
                devToolsConfirmError.hidden = true;
            }

            try {
                switch (operation.action) {
                    case "unregister-sw":
                        await devTools.unregisterServiceWorker(operation.scope);
                        break;

                    case "delete-db":
                        await devTools.deleteIndexedDB(operation.name);
                        break;

                    case "delete-cache":
                        await devTools.deleteCache(operation.name);
                        break;

                    case "clear-storage":
                        devTools.clearStorage(operation.type);
                        break;

                    case "delete-cookie":
                        await devTools.deleteCookie({
                            name: operation.name,
                            ...(operation.domain
                                ? { domain: operation.domain }
                                : {}),
                            ...(operation.path ? { path: operation.path } : {})
                        });
                        break;

                    default:
                        return;
                }

                pendingDevToolsOperation = null;
                devToolsConfirmModal?.hide();

                if (operation.action === "delete-db" && operation.isAppDb) {
                    wd.location.reload();
                    return;
                }

                await loadDevTools();
            } catch (error) {
                console.error("[DEVTOOLS]: Operation failed.", error);

                if (devToolsConfirmError) {
                    devToolsConfirmError.textContent =
                        error?.message || String(error);
                    devToolsConfirmError.hidden = false;
                }
            } finally {
                devToolsConfirmSubmitButton.disabled = false;
                if (devToolsConfirmCancelButton) {
                    devToolsConfirmCancelButton.disabled = false;
                }
            }
        });
    }

    if (devToolsRoot) {
        devToolsRoot.addEventListener("click", event => {
            const button = event.target.closest("[data-devtools-action]");
            if (!button) return;

            const action = button.dataset.devtoolsAction;

            switch (action) {
                case "unregister-sw": {
                    const scope = button.dataset.scope;
                    openDevToolsConfirmModal({
                        action,
                        scope,
                        title: tr("unregister_title"),
                        message: tr("unregister_message"),
                        target: scope,
                        submitLabel: tr("unregister_action")
                    });
                    break;
                }

                case "delete-db": {
                    const name = button.dataset.name;
                    const isAppDb =
                        button.dataset.appDb === "true" ||
                        name === settings.database.name;

                    openDevToolsConfirmModal({
                        action,
                        name,
                        isAppDb,
                        title: isAppDb
                            ? tr("main_db_title")
                            : tr("idb_title"),
                        message: isAppDb
                            ? tr("main_db_message")
                            : tr("idb_message"),
                        target: name,
                        submitLabel: tr("delete_db")
                    });
                    break;
                }

                case "delete-cache": {
                    const name = button.dataset.name;
                    openDevToolsConfirmModal({
                        action,
                        name,
                        title: tr("cache_title"),
                        message: tr("cache_message"),
                        target: name,
                        submitLabel: tr("delete_cache")
                    });
                    break;
                }

                case "clear-storage": {
                    const type = button.dataset.type;
                    openDevToolsConfirmModal({
                        action,
                        type,
                        title: tr("clear_title"),
                        message: _.replacePlaceholders(tr("clear_message"), { type }),
                        target: type,
                        submitLabel: "Limpar"
                    });
                    break;
                }

                case "delete-cookie": {
                    const name = button.dataset.name;
                    const domain = button.dataset.domain;
                    const path = button.dataset.path;

                    openDevToolsConfirmModal({
                        action,
                        name,
                        domain,
                        path,
                        title: tr("cookie_title"),
                        message: tr("cookie_message"),
                        target: name,
                        submitLabel: tr("delete_cookie")
                    });
                    break;
                }

                default:
                    return;
            }
        });
    }

    return { loadDevTools };
};
