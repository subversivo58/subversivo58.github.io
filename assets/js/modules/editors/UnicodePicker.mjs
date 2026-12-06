/**
 * @file UnicodePicker.mjs
 * @description Reusable Unicode emoji picker with an isolated Shadow DOM interface.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

const RECENT_EMOJIS_KEY = "subversivo58_unicode_picker_recent_v1";
const SKIN_TONES_KEY = "subversivo58_unicode_picker_skin_tones_v1";
const SKIN_TONE_MODS = [
    "\u{1F3FB}", "\u{1F3FC}", "\u{1F3FD}", "\u{1F3FE}", "\u{1F3FF}"
];

const EMOJI_CATEGORIES = [
    { id: "recent", icon: "🕒", label: "Recentes", items: [] },
    { id: "smileys", icon: "😀", label: "Rostos e gestos", items: [] },
    { id: "nature", icon: "🐻", label: "Animais e natureza", items: [] },
    { id: "food", icon: "🍔", label: "Comidas e bebidas", items: [] },
    { id: "activities", icon: "⚽", label: "Atividades e festa", items: [] },
    { id: "travel", icon: "🚗", label: "Viagens e lugares", items: [] },
    { id: "objects", icon: "💡", label: "Objetos e trabalho", items: [] },
    { id: "symbols", icon: "❤️", label: "Símbolos", items: [] },
    { id: "flags", icon: "🇧🇷", label: "Bandeiras", items: [] }
];

const PAIR_PEOPLE = {
    "👬": ["👨", "👨", "\u200D🤝\u200D"],
    "👭": ["👩", "👩", "\u200D🤝\u200D"],
    "👫": ["👩", "👨", "\u200D🤝\u200D"],
    "💑": ["🧑", "🧑", "\u200D❤\u200D"],
    "💏": ["🧑", "🧑", "\u200D❤\u200D💋\u200D"]
};

const SKIN_VARIANT_OF = new Map();
const SKIN_VARIANTS_BY_BASE = new Map();
let emojiDataPromise = null;
let supportedEmoji = new Set();

const stripVariationSelectors = value => value.replace(/\uFE0F/g, "");

const getStorage = () => {
    try {
        return window.localStorage;
    } catch {
        return null;
    }
};

const readStoredArray = key => {
    try {
        const storage = getStorage();
        const value = storage ? JSON.parse(storage.getItem(key) || "[]") : [];
        return Array.isArray(value) ? value : [];
    } catch {
        return [];
    }
};

const writeStoredArray = (key, value) => {
    try {
        getStorage()?.setItem(key, JSON.stringify(value));
    } catch {
    }
};

const loadEmojiData = async () => {
    if (!emojiDataPromise) {
        emojiDataPromise = import("./emojis-data.js")
            .then(module => {
                for (const category of EMOJI_CATEGORIES) {
                    if (category.id !== "recent") {
                        category.items = module.EMOJI_ITEMS[category.id] || [];
                    }
                }

                supportedEmoji = new Set();

                for (const category of EMOJI_CATEGORIES) {
                    for (const [character] of category.items) {
                        supportedEmoji.add(character);
                    }
                }

                buildSkinToneIndex();
            })
            .catch(error => {
                emojiDataPromise = null;
                throw error;
            });
    }

    return emojiDataPromise;
};

/**
 * Builds the base-emoji and skin-tone variant indexes.
 */
function buildSkinToneIndex() {
    SKIN_VARIANT_OF.clear();
    SKIN_VARIANTS_BY_BASE.clear();

    for (const category of EMOJI_CATEGORIES) {
        if (category.id === "recent") continue;

        for (const [character] of category.items) {
            const characters = [...character];
            const modifiers = characters.filter(item =>
                SKIN_TONE_MODS.includes(item)
            );

            if (!modifiers.length) continue;

            const key = stripVariationSelectors(
                characters
                    .filter(item => !SKIN_TONE_MODS.includes(item))
                    .join("")
            );

            if (!key) continue;

            let slot = 0;
            const template = characters
                .map(item => {
                    if (!SKIN_TONE_MODS.includes(item)) return item;
                    return "{" + slot++ + "}";
                })
                .join("");

            SKIN_VARIANT_OF.set(character, key);

            if (!SKIN_VARIANTS_BY_BASE.has(key)) {
                SKIN_VARIANTS_BY_BASE.set(key, {
                    template,
                    slots: modifiers.length
                });
            }
        }
    }
}

const pairInfo = key => {
    const people = PAIR_PEOPLE[key];
    if (!people) return null;

    return {
        template: people[0] + "{0}" + people[2] + people[1] + "{1}",
        slots: 2,
        sameTemplate: key + "{0}"
    };
};

const toneCharacter = tone =>
    Number.isInteger(tone) && tone >= 0 && tone <= 4
        ? SKIN_TONE_MODS[tone]
        : "";

const fillTemplate = (template, tones) =>
    template.replace(/\{(\d)\}/g, (_, index) =>
        toneCharacter(tones[Number(index)] ?? -1)
    );

const valueFor = (info, tones) => {
    if (
        info.sameTemplate &&
        tones.length === 2 &&
        tones[0] !== -1 &&
        tones[0] === tones[1]
    ) {
        return fillTemplate(info.sameTemplate, [tones[0]]);
    }

    return fillTemplate(info.template, tones);
};

const slotBase = (template, index) => {
    const marker = "{" + index + "}";
    const position = template.indexOf(marker);
    const before = template.slice(0, position).replace(/\{\d\}/g, "");
    return before.split("\u200D").pop();
};

const getSkinToneInfo = character => {
    const key = stripVariationSelectors(character);
    if (!SKIN_VARIANTS_BY_BASE.has(key)) return null;
    return pairInfo(key) || SKIN_VARIANTS_BY_BASE.get(key);
};

const getDisplayEmoji = character => {
    const info = getSkinToneInfo(character);
    if (!info) return character;

    const savedTones = readStoredArray(SKIN_TONES_KEY);
    const tones = Array.from(
        { length: info.slots },
        (_, index) =>
            Number.isInteger(savedTones[index]) ? savedTones[index] : -1
    );

    if (tones.some(tone => tone === -1)) return character;

    const value = valueFor(info, tones);
    return supportedEmoji.has(value) ? value : character;
};

const loadRecentEmojis = () => {
    const stored = readStoredArray(RECENT_EMOJIS_KEY);
    if (stored.length) return stored.slice(0, 24);

    return [
        "😀", "😂", "❤️", "👍", "🙏", "🔥",
        "😍", "🎉", "😊", "😎", "✅", "🚀"
    ];
};

const recordRecentEmoji = character => {
    const recent = loadRecentEmojis().filter(item => item !== character);
    recent.unshift(character);
    writeStoredArray(RECENT_EMOJIS_KEY, recent.slice(0, 24));
};

const STYLES = `
    :host {
        all: initial;
        color-scheme: light;
        font-family: Arial, Helvetica, sans-serif;
        pointer-events: none;
    }

    *, *::before, *::after {
        box-sizing: border-box;
    }

    button, input {
        font: inherit;
    }

    .wa-emoji-popup {
        position: fixed;
        width: min(360px, calc(100vw - 24px));
        height: 330px;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        border: 1px solid #d1d7db;
        border-radius: 16px;
        background: #ffffff;
        box-shadow: 0 12px 32px rgba(15, 23, 42, 0.18);
        color: #111b21;
        pointer-events: auto;
        z-index: 1;
    }

    .hidden { display: none !important; }

    .wa-emoji-tabs {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-shrink: 0;
        overflow-x: auto;
        padding: 4px 6px 0;
        border-bottom: 1px solid #e2e8f0;
        background: #f0f2f5;
    }

    .wa-emoji-tab {
        display: inline-flex;
        flex: 1;
        align-items: center;
        justify-content: center;
        min-width: 34px;
        height: 38px;
        padding: 0 2px;
        border: 0;
        border-bottom: 3px solid transparent;
        background: transparent;
        color: inherit;
        font-size: 17px;
        cursor: pointer;
        opacity: 0.7;
    }

    .wa-emoji-tab:hover {
        background: rgba(15, 23, 42, 0.04);
        opacity: 1;
    }

    .wa-emoji-tab.active {
        border-bottom-color: #00a884;
        opacity: 1;
    }

    .wa-emoji-search-wrap {
        flex-shrink: 0;
        padding: 8px 10px;
        border-bottom: 1px solid #f0f2f5;
        background: #ffffff;
    }

    .wa-emoji-search {
        width: 100%;
        height: 34px;
        padding: 0 12px;
        border: 1px solid #d1d7db;
        border-radius: 18px;
        outline: none;
        background: #f0f2f5;
        color: #111b21;
        font-size: 13px;
    }

    .wa-emoji-search:focus {
        border-color: #00a884;
        background: #ffffff;
    }

    .wa-emoji-body {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        padding: 8px 10px 12px;
    }

    .wa-emoji-cat-title {
        margin: 4px 2px 6px;
        color: #667781;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.03em;
        text-transform: uppercase;
    }

    .wa-emoji-grid {
        display: grid;
        grid-template-columns: repeat(8, 1fr);
        gap: 2px;
    }

    .wa-emoji-cell {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        height: 36px;
        padding: 0;
        border: 0;
        border-radius: 8px;
        background: transparent;
        color: inherit;
        font-size: 22px;
        line-height: 1;
        cursor: pointer;
    }

    .wa-emoji-cell:hover { background: #f0f2f5; }

    .wa-emoji-empty {
        padding: 24px 8px;
        color: #667781;
        font-size: 13px;
        text-align: center;
    }

    .wa-skin-overlay {
        position: fixed;
        inset: 0;
        z-index: 2;
        background: transparent;
        pointer-events: auto;
    }

    .wa-skin-bar {
        position: fixed;
        z-index: 3;
        display: flex;
        flex-direction: column;
        padding: 8px 10px;
        border-radius: 16px;
        background: #ffffff;
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.25);
        pointer-events: auto;
    }

    .wa-skin-row { display: flex; gap: 2px; }

    .wa-skin-tone {
        width: 42px;
        height: 42px;
        padding: 0;
        border: 0;
        border-radius: 8px;
        background: transparent;
        font-size: 26px;
        line-height: 42px;
        cursor: pointer;
    }

    .wa-skin-tone.selected { background: #d9fdd3; }

    .wa-skin-sep {
        margin: 8px 0;
        border-top: 0.5px solid #d1d7db;
    }

    .wa-skin-bottom {
        display: flex;
        align-items: center;
        justify-content: space-around;
    }

    .wa-skin-main {
        display: flex;
        align-items: center;
        gap: 2px;
        padding: 4px 10px;
        border: 0;
        background: transparent;
        font-size: 34px;
        line-height: 1.2;
        cursor: pointer;
    }

    .wa-skin-main:disabled { cursor: default; }

    .wa-skin-ghost { filter: grayscale(1) opacity(0.45); }

    @media (max-width: 420px) {
        .wa-emoji-popup { height: min(330px, 55vh); }
        .wa-skin-tone { width: 38px; }
    }
`;

const createElement = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
};

/**
 * Creates a reusable emoji picker attached to a trigger and an editable target.
 *
 * @example
 * const picker = new UnicodePicker({
 *     trigger: document.getElementById("comment-emoji-button"),
 *     target: document.getElementById("comment-editor")
 * });
 *
 * @param {Object} options
 * @param {HTMLElement} options.trigger - Button that opens the picker.
 * @param {HTMLElement} options.target - Input, textarea, or contenteditable element.
 */
export default class UnicodePicker {
    constructor({ trigger, target } = {}) {
        if (!(trigger instanceof HTMLElement)) {
            throw new TypeError("UnicodePicker requires a valid trigger element.");
        }

        if (!(target instanceof HTMLElement)) {
            throw new TypeError("UnicodePicker requires a valid editable target.");
        }

        this.trigger = trigger;
        this.target = target;
        this.activeCategory = "smileys";
        this.savedRange = null;
        this.savedSelection = null;
        this.pressTimer = null;
        this.longPressed = false;
        this.isOpen = false;

        this.host = document.createElement("div");
        this.host.setAttribute("data-unicode-picker", "");
        this.host.style.position = "fixed";
        this.host.style.inset = "0";
        this.host.style.zIndex = "1200";
        this.host.style.pointerEvents = "none";

        this.shadow = this.host.attachShadow({ mode: "open" });
        this.buildInterface();
        document.body.appendChild(this.host);

        this.handleTriggerPointerDown = () => this.saveTargetSelection();
        this.handleTriggerClick = event => {
            event.preventDefault();
            this.toggle();
        };
        this.handleDocumentPointerDown = event => {
            const path = event.composedPath();
            if (path.includes(this.host) || path.includes(this.trigger)) return;
            this.close();
        };
        this.handleDocumentKeyDown = event => {
            if (event.key === "Escape") this.close();
        };

        this.trigger.addEventListener("pointerdown", this.handleTriggerPointerDown);
        this.trigger.addEventListener("click", this.handleTriggerClick);
        document.addEventListener("pointerdown", this.handleDocumentPointerDown);
        document.addEventListener("keydown", this.handleDocumentKeyDown);
    }

    /**
     * Builds the picker interface inside its Shadow DOM.
     */
    buildInterface() {
        const style = createElement("style");
        style.textContent = STYLES;

        this.popup = createElement("section", "wa-emoji-popup hidden");
        this.popup.setAttribute("role", "dialog");
        this.popup.setAttribute("aria-label", "Seletor de emojis");

        this.tabs = createElement("div", "wa-emoji-tabs");
        this.tabs.setAttribute("role", "tablist");

        const searchWrap = createElement("div", "wa-emoji-search-wrap");
        this.search = createElement("input", "wa-emoji-search");
        this.search.type = "search";
        this.search.placeholder = "Pesquisar emoji...";
        this.search.setAttribute("aria-label", "Pesquisar emoji");
        searchWrap.appendChild(this.search);

        this.body = createElement("div", "wa-emoji-body");
        this.popup.append(this.tabs, searchWrap, this.body);
        this.shadow.append(style, this.popup);

        this.search.addEventListener("input", () => this.render());
        this.popup.addEventListener("click", event => event.stopPropagation());
    }

    /**
     * Saves the current selection in the editable target before focus moves.
     */
    saveTargetSelection() {
        if (
            this.target.isContentEditable ||
            this.target.getAttribute("contenteditable") === "true"
        ) {
            const selection = window.getSelection();

            if (
                selection &&
                selection.rangeCount &&
                this.target.contains(
                    selection.getRangeAt(0).commonAncestorContainer
                )
            ) {
                this.savedRange = selection.getRangeAt(0).cloneRange();
            }

            return;
        }

        if (
            typeof this.target.selectionStart === "number" &&
            typeof this.target.selectionEnd === "number"
        ) {
            this.savedSelection = {
                start: this.target.selectionStart,
                end: this.target.selectionEnd
            };
        }
    }

    /**
     * Opens or closes the picker.
     */
    toggle() {
        if (this.isOpen) this.close();
        else this.open();
    }

    /**
     * Opens the picker and loads the emoji catalog on demand.
     * @return {Promise<void>}
     */
    async open() {
        this.isOpen = true;
        this.popup.classList.remove("hidden");
        this.trigger.setAttribute("aria-expanded", "true");
        this.trigger.classList.add("active");
        this.positionPopup();

        this.body.textContent = "";
        this.body.appendChild(
            createElement("div", "wa-emoji-empty", "Carregando emojis...")
        );

        try {
            await loadEmojiData();
            if (this.isOpen) this.render();
        } catch (error) {
            this.body.textContent = "";
            this.body.appendChild(
                createElement(
                    "div",
                    "wa-emoji-empty",
                    "Não foi possível carregar os emojis."
                )
            );
            console.error("[UNICODE PICKER]: Failed to load emoji data.", error);
        }
    }

    /**
     * Closes the picker and any open skin-tone selector.
     */
    close() {
        this.isOpen = false;
        this.popup.classList.add("hidden");
        this.trigger.setAttribute("aria-expanded", "false");
        this.trigger.classList.remove("active");
        this.closeSkinTonePopup();
    }

    /**
     * Positions the picker relative to its trigger.
     */
    positionPopup() {
        const rect = this.trigger.getBoundingClientRect();
        const width = Math.min(360, window.innerWidth - 24);
        const height = Math.min(330, Math.max(220, window.innerHeight * 0.55));
        const left = Math.max(
            12,
            Math.min(
                window.innerWidth - width - 12,
                rect.left + rect.width / 2 - width / 2
            )
        );

        let top = rect.top - height - 8;
        if (top < 8) {
            top = Math.min(window.innerHeight - height - 8, rect.bottom + 8);
        }

        this.popup.style.left = left + "px";
        this.popup.style.top = Math.max(8, top) + "px";
        this.popup.style.height = height + "px";
    }

    /**
     * Renders category tabs and the current emoji results.
     */
    render() {
        if (!this.isOpen) return;

        const query = this.search.value.trim().toLowerCase();
        this.tabs.textContent = "";

        for (const category of EMOJI_CATEGORIES) {
            const button = createElement("button", "wa-emoji-tab", category.icon);
            button.type = "button";
            button.title = category.label;
            button.setAttribute("aria-label", category.label);
            button.setAttribute(
                "aria-selected",
                String(this.activeCategory === category.id && !query)
            );

            if (this.activeCategory === category.id && !query) {
                button.classList.add("active");
            }

            button.addEventListener("click", () => {
                this.search.value = "";
                this.activeCategory = category.id;
                this.render();
            });

            this.tabs.appendChild(button);
        }

        this.body.textContent = "";

        const appendSection = (titleText, characters) => {
            if (!characters.length) return;

            this.body.appendChild(
                createElement("div", "wa-emoji-cat-title", titleText)
            );

            const grid = createElement("div", "wa-emoji-grid");

            for (const character of characters) {
                const shown = getDisplayEmoji(character);
                const cell = createElement("button", "wa-emoji-cell", shown);
                cell.type = "button";
                cell.setAttribute("aria-label", shown);

                if (getSkinToneInfo(character)) {
                    cell.addEventListener("pointerdown", () => {
                        this.longPressed = false;
                        clearTimeout(this.pressTimer);

                        this.pressTimer = setTimeout(() => {
                            this.pressTimer = null;
                            this.longPressed = true;
                            this.openSkinTonePopup(character, cell);
                        }, 500);
                    });

                    ["pointerup", "pointerleave", "pointercancel"].forEach(type => {
                        cell.addEventListener(type, () => {
                            clearTimeout(this.pressTimer);
                            this.pressTimer = null;
                        });
                    });
                }

                cell.addEventListener("click", event => {
                    if (this.longPressed) {
                        this.longPressed = false;
                        event.preventDefault();
                        return;
                    }

                    this.insertEmoji(shown);
                });

                grid.appendChild(cell);
            }

            this.body.appendChild(grid);
        };

        if (query) {
            const matches = [];

            for (const category of EMOJI_CATEGORIES) {
                if (category.id === "recent") continue;

                for (const [character, keywords] of category.items) {
                    if (
                        (keywords.includes(query) || character === query) &&
                        !SKIN_VARIANT_OF.has(character)
                    ) {
                        matches.push(character);
                    }
                }
            }

            if (matches.length) {
                appendSection("Resultados da busca", matches);
            } else {
                this.body.appendChild(
                    createElement("div", "wa-emoji-empty", "Nenhum emoji encontrado.")
                );
            }

            return;
        }

        if (this.activeCategory === "recent") {
            appendSection("Recentemente usados", loadRecentEmojis());
            return;
        }

        const selected = EMOJI_CATEGORIES.find(
            category => category.id === this.activeCategory
        ) || EMOJI_CATEGORIES[1];

        appendSection(
            selected.label,
            selected.items
                .map(item => item[0])
                .filter(character => !SKIN_VARIANT_OF.has(character))
        );
    }

    /**
     * Opens the skin-tone selector for an emoji with tone variants.
     * @param {string} baseCharacter
     * @param {HTMLElement} anchor
     */
    openSkinTonePopup(baseCharacter, anchor) {
        const info = getSkinToneInfo(baseCharacter);
        if (!info) return;

        this.closeSkinTonePopup();

        const tones = Array.from({ length: info.slots }, () => -1);
        const overlay = createElement("div", "wa-skin-overlay");
        const bar = createElement("div", "wa-skin-bar");

        overlay.addEventListener("click", () => this.closeSkinTonePopup());
        bar.addEventListener("click", event => event.stopPropagation());

        const rows = [];

        for (let index = 0; index < info.slots; index++) {
            const row = createElement("div", "wa-skin-row");
            rows.push(row);
            bar.appendChild(row);
        }

        bar.appendChild(createElement("div", "wa-skin-sep"));

        const bottom = createElement("div", "wa-skin-bottom");
        const defaultButton = createElement("button", "wa-skin-main");
        const selectedButton = createElement("button", "wa-skin-main");

        defaultButton.type = "button";
        selectedButton.type = "button";
        bottom.append(defaultButton, selectedButton);
        bar.appendChild(bottom);

        const commit = value => {
            writeStoredArray(SKIN_TONES_KEY, tones.slice());
            this.closeSkinTonePopup();
            this.insertEmoji(value);
            this.render();
        };

        defaultButton.addEventListener("click", event => {
            event.stopPropagation();
            const defaultValue = info.sameTemplate
                ? baseCharacter
                : fillTemplate(info.template, tones.map(() => -1));
            commit(defaultValue);
        });

        selectedButton.addEventListener("click", event => {
            event.stopPropagation();
            if (!selectedButton.disabled) {
                commit(valueFor(info, tones));
            }
        });

        const renderTones = () => {
            rows.forEach((row, index) => {
                row.textContent = "";
                const base = slotBase(info.template, index);

                for (let tone = 0; tone < 5; tone++) {
                    const button = createElement(
                        "button",
                        "wa-skin-tone" + (tones[index] === tone ? " selected" : ""),
                        base + SKIN_TONE_MODS[tone]
                    );
                    button.type = "button";
                    button.setAttribute("aria-label", "Tom " + (tone + 1));

                    button.addEventListener("click", event => {
                        event.stopPropagation();
                        tones[index] = tone;
                        renderTones();
                    });

                    row.appendChild(button);
                }
            });

            const complete =
                tones.every(tone => tone !== -1) &&
                supportedEmoji.has(valueFor(info, tones));

            const defaultValue = info.sameTemplate
                ? baseCharacter
                : fillTemplate(info.template, tones.map(() => -1));

            defaultButton.textContent = defaultValue;
            selectedButton.textContent = "";

            if (complete) {
                selectedButton.textContent = valueFor(info, tones);
            } else {
                for (let index = 0; index < info.slots; index++) {
                    selectedButton.appendChild(
                        createElement(
                            "span",
                            tones[index] === -1 ? "wa-skin-ghost" : "",
                            slotBase(info.template, index) + toneCharacter(tones[index])
                        )
                    );
                }
            }

            selectedButton.disabled = !complete;
        };

        this.shadow.append(overlay, bar);
        this.skinOverlay = overlay;
        this.skinBar = bar;
        renderTones();

        const rect = anchor.getBoundingClientRect();
        const width = bar.offsetWidth;
        const height = bar.offsetHeight;
        const left = Math.max(
            8,
            Math.min(
                window.innerWidth - width - 8,
                rect.left + rect.width / 2 - width / 2
            )
        );

        let top = rect.top - height - 8;
        if (top < 8) top = rect.bottom + 8;

        bar.style.left = left + "px";
        bar.style.top = top + "px";
    }

    /**
     * Removes the skin-tone selector from the Shadow DOM.
     */
    closeSkinTonePopup() {
        this.skinOverlay?.remove();
        this.skinBar?.remove();
        this.skinOverlay = null;
        this.skinBar = null;
    }

    /**
     * Inserts an emoji at the saved cursor or selection in the target element.
     * @param {string} emoji
     */
    insertEmoji(emoji) {
        const isContentEditable =
            this.target.isContentEditable ||
            this.target.getAttribute("contenteditable") === "true";

        if (isContentEditable) {
            this.insertIntoContentEditable(emoji);
        } else {
            this.insertIntoTextControl(emoji);
        }

        recordRecentEmoji(emoji);

        let inputEvent;
        try {
            inputEvent = new InputEvent("input", {
                bubbles: true,
                inputType: "insertText",
                data: emoji
            });
        } catch {
            inputEvent = new Event("input", { bubbles: true });
        }

        this.target.dispatchEvent(inputEvent);
        this.close();
    }

    /**
     * Inserts text into an input or textarea at its saved selection.
     * @param {string} value
     */
    insertIntoTextControl(value) {
        const length = this.target.value.length;
        const start = this.savedSelection?.start ?? length;
        const end = this.savedSelection?.end ?? length;

        this.target.focus();
        this.target.setRangeText(
            value,
            Math.min(start, length),
            Math.min(end, length),
            "end"
        );

        const caret = Math.min(start, length) + value.length;
        this.target.setSelectionRange(caret, caret);
        this.savedSelection = { start: caret, end: caret };
    }

    /**
     * Inserts text into a contenteditable element using a restored DOM range.
     * @param {string} value
     */
    insertIntoContentEditable(value) {
        this.target.focus();

        const selection = window.getSelection();
        let range = this.savedRange?.cloneRange() || null;

        if (
            !range ||
            !this.target.contains(range.commonAncestorContainer)
        ) {
            range = document.createRange();
            range.selectNodeContents(this.target);
            range.collapse(false);
        }

        range.deleteContents();

        const textNode = document.createTextNode(value);
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.collapse(true);

        if (selection) {
            selection.removeAllRanges();
            selection.addRange(range);
        }

        this.savedRange = range.cloneRange();
    }

    /**
     * Removes event listeners and the Shadow DOM host.
     */
    destroy() {
        this.close();
        clearTimeout(this.pressTimer);

        this.trigger.removeEventListener(
            "pointerdown",
            this.handleTriggerPointerDown
        );
        this.trigger.removeEventListener("click", this.handleTriggerClick);
        document.removeEventListener(
            "pointerdown",
            this.handleDocumentPointerDown
        );
        document.removeEventListener("keydown", this.handleDocumentKeyDown);

        this.host.remove();
    }
}

export { EMOJI_CATEGORIES };
