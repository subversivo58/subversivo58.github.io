/**
 * @file ThemeManager.mjs
 * @description Manages document color theme state, persistence and drawer theme toggles.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

import { dc } from "../helpers/Exporter.mjs";
import { AWStorage } from "../lib/Exporter.mjs";

const LocalStorage = AWStorage();
const THEME_STORAGE_KEY = "theme";

/**
 * Normalizes a theme name to "light" or "dark". Any other value becomes "light".
 * @param {*} value
 * @return {"light"|"dark"}
 */
export const normalizeTheme = value => (value === "dark" ? "dark" : "light");

/**
 * Reads the theme saved in local storage.
 * @return {"light"|"dark"} "light" when nothing is saved or storage is unavailable.
 */
export const getSavedTheme = () => {
    try {
        return normalizeTheme(LocalStorage.get(THEME_STORAGE_KEY));
    } catch {
        return "light";
    }
};

/**
 * Updates the theme buttons of the drawer (pressed state and visibility).
 * @param {string} theme
 */
export const syncDrawerThemeButtons = theme => {
    const normalized = normalizeTheme(theme);
    const darkBtn = dc.getElementById("drawer-theme-dark");
    const lightBtn = dc.getElementById("drawer-theme-light");

    if (darkBtn) {
        darkBtn.classList.toggle("d-none", normalized === "dark");
        darkBtn.setAttribute("aria-pressed", String(normalized === "dark"));
    }

    if (lightBtn) {
        lightBtn.classList.toggle("d-none", normalized === "light");
        lightBtn.setAttribute("aria-pressed", String(normalized === "light"));
    }
};

/**
 * Applies a theme to the document: data-theme attribute, theme-dark class, color-scheme and theme-color meta tag.
 * @param {string} theme
 * @param {Object} [options={}]
 * @param {boolean} [options.persist=false] - Saves the choice in local storage.
 * @return {"light"|"dark"}
 */
export const applyTheme = (theme, { persist = false } = {}) => {
    const normalized = normalizeTheme(theme);

    dc.documentElement.dataset.theme = normalized;
    dc.documentElement.classList.toggle("theme-dark", normalized === "dark");
    dc.documentElement.style.colorScheme = normalized;

    const themeColorMeta = dc.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
        if (!themeColorMeta.dataset.lightColor) {
            themeColorMeta.dataset.lightColor =
                themeColorMeta.getAttribute("content") || "#1ebfff";
        }
        themeColorMeta.setAttribute(
            "content",
            normalized === "dark"
                ? "#1a2027"
                : themeColorMeta.dataset.lightColor
        );
    }

    syncDrawerThemeButtons(normalized);

    if (persist) {
        try {
            LocalStorage.set(THEME_STORAGE_KEY, normalized);
        } catch (error) {
            console.error("[THEME]: could not save theme preference", error);
        }
    }

    return normalized;
};

/**
 * Binds drawer theme controls and keeps button state synchronized once rendered.
 * @param {Object} DOM - DOM helper providing waitEl().
 */
export const bindThemeControls = DOM => {
    dc.addEventListener("click", evt => {
        const trigger = evt.target.closest(
            "#drawer-theme-dark, #drawer-theme-light"
        );
        if (!trigger) return;

        const nextTheme = trigger.id === "drawer-theme-dark" ? "dark" : "light";
        applyTheme(nextTheme, { persist: true });
    });

    DOM.waitEl(dc, "#drawer-theme", () => {
        syncDrawerThemeButtons(dc.documentElement.dataset.theme);
    });
};
