/**
 * @file DebugConsole.mjs
 * @description On-screen console for debugging window.console on mobile, enabled by the DEBUG meta tag.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
const DebugConsole = (() => {
    'use strict';

    // --------------------------------------------------
    // Activation
    // --------------------------------------------------

    const debugTag = document.head?.querySelector(
        'meta[name="DEBUG"]'
    );

const isLocalhost = [
    'localhost',
    '127.0.0.1'
].includes(window.location.hostname);

const isDebugEnabled =
    debugTag?.content.trim().toLowerCase() === 'true';

const COOKIE_NAME = 'DEBUG_CONSOLE';
const isAdminPage = window.location.pathname.endsWith('/admin.html');

/**
 * Checks whether the activation cookie is set.
 * @return {boolean}
 */
const readCookie = () =>
    document.cookie.split('; ').includes(`${COOKIE_NAME}=1`);

/**
 * Sets or removes the activation cookie for the whole site.
 * @param {boolean} enabled - True to keep the console on all pages.
 * @return {void}
 */
const writeCookie = enabled => {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = enabled
        ? `${COOKIE_NAME}=1; path=/; max-age=31536000; SameSite=Lax${secure}`
        : `${COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax${secure}`;
};

if (!isDebugEnabled && !isLocalhost && !isAdminPage && !readCookie()) {
    return null;
}

/**
 * Pin button, shown only on the administration page.
 * @type {string}
 */
const pinButtonHtml = isAdminPage
    ? '<button id="pin" type="button" aria-label="Keep debug console on all pages" title="Keep debug console on all pages">&#128204;</button>'
    : '';

    // --------------------------------------------------
    // Storage
    // --------------------------------------------------

    const STORAGE_KEY = 'DEBUG_CONSOLE_LOGS';
    const logs = [];

    try {
        const stored = sessionStorage.getItem(STORAGE_KEY);

        if (stored) {
            logs.push(...JSON.parse(stored));
        }
    } catch {
        // Storage unavailable or invalid data.
    }

    // --------------------------------------------------
    // Helpers
    // --------------------------------------------------

    const originalConsole = {};

    /**
     * Converts a value into an object that can be stored and displayed.
     * @private
     * @param {*} value
     * @return {Object}
     */
    const stringify = (value) => {
        // Ancestors of the value being serialized, to detect circular references.
        const ancestors = new Set();

        const withAncestor = (item, serialize) => {
            ancestors.add(item);
            try {
                return serialize();
            } finally {
                ancestors.delete(item);
            }
        };

        const serialize = (item) => {
            if (item === null) return null;

            switch (typeof item) {
                case 'string':
                case 'number':
                case 'boolean':
                    return item;
                case 'bigint':
                    return `${item}n`;
                case 'undefined':
                    return 'undefined';
                case 'symbol':
                    return item.toString();
                case 'function':
                    return `[Function ${item.name || 'anonymous'}]`;
                default:
                    break;
            }

            if (item instanceof Error) {
                return {
                    name: item.name,
                    message: item.message,
                    stack: item.stack || null
                };
            }

            if (item instanceof Node) {
                const id = item.id ? `#${item.id}` : '';
                return `[${item.nodeName.toLowerCase()}${id}]`;
            }

            if (ancestors.has(item)) return '[Circular]';

            if (item instanceof Date) return item.toISOString();

            return withAncestor(item, () => {
                if (item instanceof Map) {
                    return {
                        Map: Array.from(item, ([key, entry]) => [String(key), serialize(entry)])
                    };
                }

                if (item instanceof Set) {
                    return { Set: Array.from(item, serialize) };
                }

                if (typeof Headers !== 'undefined' && item instanceof Headers) {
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

        if (typeof value === 'string') return value;

        try {
            return JSON.stringify(serialize(value), null, 2);
        } catch {
            return `[unserializable ${Object.prototype.toString.call(value)}]`;
        }
    };

    /**
     * Saves the log entries in sessionStorage.
     * @private
     * @return {void}
     * @description Failures are ignored.
     */
    const persist = () => {
        try {
            sessionStorage.setItem(
                STORAGE_KEY,
                JSON.stringify(logs)
            );
        } catch {
            // Do not interrupt console operation if storage is full.
        }
    };

    // --------------------------------------------------
    // Shadow DOM interface
    // --------------------------------------------------

    const host = document.createElement('div');

    host.id = 'debug-console-host';

    const shadow = host.attachShadow({ mode: 'open' });

    shadow.innerHTML = `
        <style>
            :host {
                all: initial;
                position: fixed;
                inset: 0;
                z-index: 2147483647;
                font-family: monospace;
                color: #eee;
                pointer-events: none;
            }

            * {
                box-sizing: border-box;
            }

          #fab {
    position: fixed;
    left: 10px;
    top: 50%;
    transform: translateY(-50%);
    width: 46px;
    height: 46px;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 2px solid #fff;
    border-radius: 50%;
    background: grey;
    color: #fff;
    font-size: 27px;
    line-height: 1;
    cursor: pointer;
    box-shadow: 0 2px 8px #0008;
    pointer-events: auto;
    margin: 0;
    padding: 0;
}

            #panel {
                position: fixed;
                inset: auto 0 0 0;
                height: 42vh;
                display: none;
                flex-direction: column;
                background: #171717;
                border-top: 2px solid #555;
                pointer-events: auto;
            }

            #toolbar {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 8px;
                background: #252525;
            }

            #toolbar strong {
                font-size: 13px;
            }

            button {
                border: 0;
                border-radius: 4px;
                padding: 6px 10px;
                margin-left: 5px;
                background: #444;
                color: white;
                font: inherit;
                font-size: 12px;
                cursor: pointer;
            }

            #output {
                flex: 1;
                overflow: auto;
                padding: 8px;
                font-size: 12px;
                overflow-wrap: anywhere;
            }

            .entry {
                padding: 6px 4px;
                border-bottom: 1px solid #333;
                white-space: pre-wrap;
            }

            .log { color: #ddd; }
            .info { color: #78c8ff; }
            .warn { color: #ffd166; }
            .error { color: #ff7373; }
            .debug { color: #b8a1ff; }

            .stack {
                color: #aaa;
                margin-top: 5px;
                white-space: pre-wrap;
            }
        </style>

        <button id="fab" type="button" aria-label="Open Debug Console">
            &#128030;
        </button>

        <section id="panel">
            <header id="toolbar">
                <strong>DEBUG CONSOLE</strong>

                <div>
                    <button id="clear" type="button">Clear</button>
                    <button id="copy" type="button">Copy</button>
                    ${pinButtonHtml}
                    <button id="close" type="button">Close</button>
                </div>
            </header>

            <div id="output"></div>
        </section>
    `;

    const fab = shadow.querySelector('#fab');
    const panel = shadow.querySelector('#panel');
    const output = shadow.querySelector('#output');

    // --------------------------------------------------
    // Interface state
    // --------------------------------------------------

    /**
     * Opens or closes the console panel.
     * @private
     * @param {boolean} open
     */
    const setOpen = (open) => {
        panel.style.display = open ? 'flex' : 'none';
        fab.style.display = open ? 'none' : 'flex';

        if (open) {
            renderAll();
        }
    };

    // --------------------------------------------------
    // Rendering
    // --------------------------------------------------

    /**
     * Renders one log entry in the output.
     * @private
     * @param {Object} entry
     */
    const renderEntry = (entry) => {
        const element = document.createElement('div');

        element.className = `entry ${entry.level}`;

        const time = new Date(entry.time)
            .toLocaleTimeString();

        const content = entry.args
            .map(stringify)
            .join(' ');

        element.textContent = `[${time}] ${content}`;

        if (entry.stack) {
            const stack = document.createElement('div');

            stack.className = 'stack';
            stack.textContent = entry.stack;

            element.appendChild(stack);
        }

        output.appendChild(element);
    };

    /**
     * Renders all the log entries again.
     * @private
     */
    const renderAll = () => {
        output.replaceChildren();

        logs.forEach(renderEntry);

        output.scrollTop = output.scrollHeight;
    };

    // --------------------------------------------------
    // Recording
    // --------------------------------------------------

    /**
     * Adds a log entry, saves it and renders it.
     * @private
     * @param {string} level - Log level, such as log, warn or error.
     * @param {IArguments|Array} args - Values logged.
     * @param {string|null} [stack=null]
     */
    const add = (level, args, stack = null) => {
        const entry = {
            level,
            args: Array.from(args),
            stack,
            time: Date.now()
        };

        logs.push(entry);

        persist();
        renderEntry(entry);

        output.scrollTop = output.scrollHeight;
    };

    // --------------------------------------------------
    // Console interception
    // --------------------------------------------------

    const methods = [
        'log',
        'info',
        'warn',
        'error',
        'debug',
        'trace',
        'table',
        'dir',
        'dirxml',
        'assert',
        'count',
        'countReset',
        'group',
        'groupCollapsed',
        'groupEnd',
        'time',
        'timeEnd',
        'timeLog',
        'clear'
    ];

    methods.forEach((method) => {
        const original = console[method];

        if (typeof original !== 'function') {
            return;
        }

        originalConsole[method] = original.bind(console);

        console[method] = function (...args) {
            const stack = new Error().stack;

            add(
                method === 'assert' && args[0]
                    ? 'log'
                    : method === 'assert'
                        ? 'error'
                        : method,
                method === 'assert' ? args.slice(1) : args,
                method === 'assert' && args[0]
                    ? null
                    : stack
            );

            return original.apply(console, args);
        };
    });

    // --------------------------------------------------
    // Global errors
    // --------------------------------------------------

    window.addEventListener('error', (event) => {
        if (event.error instanceof Error) {
            add('error', [event.error], event.error.stack);
        } else {
            add('error', [
                event.message,
                event.filename,
                event.lineno,
                event.colno
            ]);
        }
    });

    window.addEventListener('unhandledrejection', (event) => {
        const reason = event.reason;

        add(
            'error',
            [reason],
            reason instanceof Error ? reason.stack : null
        );
    });

    // --------------------------------------------------
    // Interface controls
    // --------------------------------------------------

    // Drag: the button moves with the pointer; a short tap still opens the panel.
    const POSITION_KEY = 'DEBUG_CONSOLE_FAB';
    const DRAG_THRESHOLD = 5;
    let dragging = false;
    let suppressClick = false;
    let startX = 0;
    let startY = 0;
    let originX = 0;
    let originY = 0;

    const savedPosition = (() => {
        try {
            return JSON.parse(localStorage.getItem(POSITION_KEY));
        } catch {
            return null;
        }
    })();

    let hasSavedPosition = false;

    /**
     * Restores or adjusts the FAB position to keep it inside the viewport.
     * @private
     * @param {number} x - Desired horizontal position.
     * @param {number} y - Desired vertical position.
     * @return {void}
     */
    const applyFabPosition = (x, y) => {
        const maxX = Math.max(0, window.innerWidth - fab.offsetWidth);
        const maxY = Math.max(0, window.innerHeight - fab.offsetHeight);
        const left = Math.min(Math.max(x, 0), maxX);
        const top = Math.min(Math.max(y, 0), maxY);

        fab.style.left = `${left}px`;
        fab.style.top = `${top}px`;
        fab.style.transform = 'none';

        try {
            localStorage.setItem(
                POSITION_KEY,
                JSON.stringify({ x: left, y: top })
            );
        } catch {
            // Ignore storage errors.
        }
    };

    const restoreFabPosition = () => {
        if (
            !savedPosition ||
            !Number.isFinite(savedPosition.x) ||
            !Number.isFinite(savedPosition.y)
        ) {
            return;
        }

        hasSavedPosition = true;
        applyFabPosition(savedPosition.x, savedPosition.y);
    };

    fab.style.touchAction = 'none';

    window.addEventListener('resize', () => {
        if (!hasSavedPosition) return;

        const rect = fab.getBoundingClientRect();
        applyFabPosition(rect.left, rect.top);
    });

    fab.addEventListener('pointerdown', (event) => {
        const rect = fab.getBoundingClientRect();
        startX = event.clientX;
        startY = event.clientY;
        originX = rect.left;
        originY = rect.top;
        dragging = false;
        fab.setPointerCapture(event.pointerId);
    });

    fab.addEventListener('pointermove', (event) => {
        if (!fab.hasPointerCapture(event.pointerId)) return;

        const dx = event.clientX - startX;
        const dy = event.clientY - startY;
        if (!dragging && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;

        dragging = true;
        const maxX = window.innerWidth - fab.offsetWidth;
        const maxY = window.innerHeight - fab.offsetHeight;
        const x = Math.min(Math.max(originX + dx, 0), maxX);
        const y = Math.min(Math.max(originY + dy, 0), maxY);

        fab.style.left = `${x}px`;
        fab.style.top = `${y}px`;
        fab.style.transform = 'none';
    });

    const endDrag = (event) => {
        if (fab.hasPointerCapture(event.pointerId)) {
            fab.releasePointerCapture(event.pointerId);
        }

        if (dragging) {
            suppressClick = true;
            const rect = fab.getBoundingClientRect();
            try {
                localStorage.setItem(POSITION_KEY, JSON.stringify({ x: rect.left, y: rect.top }));
            } catch {
                // Ignore storage errors.
            }
        }

        dragging = false;
    };

    fab.addEventListener('pointerup', endDrag);
    fab.addEventListener('pointercancel', endDrag);

    fab.addEventListener('click', () => {
        if (suppressClick) {
            suppressClick = false;
            return;
        }

        setOpen(true);
    });

    // Pin: keeps the console on all pages through the cookie (administration page only).
    const pin = shadow.querySelector('#pin');
    if (pin) {
        const refreshPin = () => {
            pin.style.opacity = readCookie() ? '1' : '0.45';
        };

        refreshPin();
        pin.addEventListener('click', () => {
            writeCookie(!readCookie());
            refreshPin();
        });
    }

    shadow.querySelector('#close').addEventListener('click', () => {
        setOpen(false);
    });

    shadow.querySelector('#clear').addEventListener('click', () => {
        logs.length = 0;
        output.replaceChildren();

        try {
            sessionStorage.removeItem(STORAGE_KEY);
        } catch {
            // Ignore storage errors.
        }
    });

    shadow.querySelector('#copy').addEventListener('click', async () => {
        const content = logs.map((entry) => {
            const time = new Date(entry.time).toLocaleTimeString();

            return [
                `[${time}] [${entry.level}]`,
                ...entry.args.map(stringify),
                entry.stack || ''
            ].join('\n');
        }).join('\n\n');

        try {
            await navigator.clipboard.writeText(content);
        } catch (error) {
            originalConsole.error(
                'Debug Console: unable to copy logs.',
                error
            );
        }
    });

    // --------------------------------------------------
    // Initialization
    // --------------------------------------------------

    /**
     * Creates the console interface and adds it to the page when it is not there yet.
     * @private
     */
    const initialize = () => {
        if (!document.body.contains(host)) {
            document.body.appendChild(host);
        }

        restoreFabPosition();
        setOpen(false);
    };

    if (document.body) {
        initialize();
    } else {
        document.addEventListener(
            'DOMContentLoaded',
            initialize,
            { once: true }
        );
    }

    return {
        logs,
        host,
        shadow
    };

})();

export default DebugConsole;