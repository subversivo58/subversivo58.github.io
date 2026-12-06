/**
 * @file DateFormat.mjs
 * @description Timestamp normalization and locale-aware date formatting helpers.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */

/**
 * Resolves the target BCP 47 locale tag from an explicit value or function,
 * falling back to the document language or navigator language.
 * @param {string|Function|null} [locale]
 * @return {string|undefined}
 */
export function resolveLocale(locale) {
    const candidate = typeof locale === "function" ? locale() : locale;

    if (typeof candidate === "string" && candidate.trim()) {
        return candidate.trim();
    }

    if (typeof document !== "undefined" && document.documentElement?.lang) {
        return document.documentElement.lang;
    }

    if (typeof navigator !== "undefined" && navigator.language) {
        return navigator.language;
    }

    return undefined;
}

/**
 * Normalizes a numeric timestamp (in seconds or milliseconds) to milliseconds.
 * @param {number|string} value
 * @return {number} Timestamp in milliseconds, or 0 when the value is invalid.
 */
export function normalizeTimestampMs(value) {
    const num = Number(value);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return num > 1e12 ? num : num * 1000;
}

/**
 * Returns the publication timestamp of a post in milliseconds.
 * @param {Object} post
 * @return {number} Timestamp in milliseconds, or 0 when no valid timestamp exists.
 * @description Values at or below 1e12 are treated as seconds.
 */
export function getPostTimestamp(post) {
    if (!post || typeof post !== "object") return 0;

    const timestamp = normalizeTimestampMs(post.timestamp);
    if (timestamp > 0) {
        return timestamp;
    }

    return normalizeTimestampMs(post.date);
}

/**
 * Converts a timestamp, ISO string or Date instance into a valid Date object.
 * @private
 * @param {number|string|Date|null|undefined} value
 * @return {Date|null}
 */
function toValidDate(value) {
    if (value === null || value === undefined || value === "" || value === false) {
        return null;
    }

    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : value;
    }

    if (typeof value === "number") {
        const ms = normalizeTimestampMs(value);
        return ms > 0 ? new Date(ms) : null;
    }

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Formats a date using Intl/toLocaleDateString for the resolved locale.
 * @param {number|string|Date} value
 * @param {string|Function|null} [locale]
 * @param {Object} [options={}]
 * @param {string} [options.emptyFallback=""]
 * @param {string} [options.invalidFallback=""]
 * @return {string}
 */
export function formatDate(value, locale, options = {}) {
    const {
        emptyFallback = "",
        invalidFallback = "",
        ...intlOptions
    } = options;

    if (value === null || value === undefined || value === "" || value === 0) {
        return emptyFallback;
    }

    const date = toValidDate(value);
    if (!date) {
        return invalidFallback;
    }

    const hasPartOptions = ["year", "month", "day", "weekday", "era"].some(
        key => key in intlOptions
    );

    const formatOptions = hasPartOptions
        ? intlOptions
        : { dateStyle: "medium", ...intlOptions };

    return date.toLocaleDateString(resolveLocale(locale), formatOptions);
}

/**
 * Formats a date and time using toLocaleString for the resolved locale.
 * @param {number|string|Date} value
 * @param {string|Function|null} [locale]
 * @param {Object} [options={}]
 * @param {string} [options.emptyFallback=""]
 * @param {string} [options.invalidFallback=""]
 * @return {string}
 */
export function formatDateTime(value, locale, options = {}) {
    const {
        emptyFallback = "",
        invalidFallback = "",
        ...intlOptions
    } = options;

    if (value === null || value === undefined || value === "" || value === 0) {
        return emptyFallback;
    }

    const date = toValidDate(value);
    if (!date) {
        return invalidFallback;
    }

    const resolvedLocale = resolveLocale(locale);
    return Object.keys(intlOptions).length > 0
        ? date.toLocaleString(resolvedLocale, intlOptions)
        : date.toLocaleString(resolvedLocale);
}

/**
 * Formats the elapsed time from a date to now using the active locale.
 * Uses Intl.RelativeTimeFormat, so relative-time wording is localized by the
 * browser without requiring translation-dictionary entries.
 * @param {number|string|Date} value
 * @param {string|Function|null} [locale]
 * @param {Object} [options={}]
 * @param {string} [options.emptyFallback=""]
 * @param {string} [options.invalidFallback=""]
 * @param {number|Date} [options.now=Date.now()] - Reference time, useful for deterministic output.
 * @param {"long"|"short"|"narrow"} [options.style="long"]
 * @return {string}
 */
export function formatRelativeTime(value, locale, options = {}) {
    const {
        emptyFallback = "",
        invalidFallback = "",
        now = Date.now(),
        style = "long"
    } = options;

    if (value === null || value === undefined || value === "" || value === 0) {
        return emptyFallback;
    }

    const date = toValidDate(value);
    if (!date) {
        return invalidFallback;
    }

    const referenceTime = now instanceof Date ? now.getTime() : Number(now);
    if (!Number.isFinite(referenceTime)) {
        return invalidFallback;
    }

    const elapsedSeconds = (date.getTime() - referenceTime) / 1000;
    const elapsedMinutes = elapsedSeconds / 60;
    const elapsedHours = elapsedMinutes / 60;
    const elapsedDays = elapsedHours / 24;
    const elapsedWeeks = elapsedDays / 7;
    const elapsedMonths = elapsedDays / 30;
    const elapsedYears = elapsedDays / 365;

    let valueToFormat;
    let unit;

    if (Math.abs(elapsedSeconds) < 60) {
        valueToFormat = Math.round(elapsedSeconds);
        unit = "second";
    } else if (Math.abs(elapsedMinutes) < 60) {
        valueToFormat = Math.round(elapsedMinutes);
        unit = "minute";
    } else if (Math.abs(elapsedHours) < 24) {
        valueToFormat = Math.round(elapsedHours);
        unit = "hour";
    } else if (Math.abs(elapsedDays) < 7) {
        valueToFormat = Math.round(elapsedDays);
        unit = "day";
    } else if (Math.abs(elapsedWeeks) < 4) {
        valueToFormat = Math.round(elapsedWeeks);
        unit = "week";
    } else if (Math.abs(elapsedMonths) < 12) {
        valueToFormat = Math.round(elapsedMonths);
        unit = "month";
    } else {
        valueToFormat = Math.round(elapsedYears);
        unit = "year";
    }

    const formatter = new Intl.RelativeTimeFormat(resolveLocale(locale), {
        numeric: "auto",
        style
    });

    return formatter.format(valueToFormat, unit);
}

/**
 * Formats a date as an ISO 8601 string (full timestamp or YYYY-MM-DD).
 * @param {number|string|Date} value
 * @param {Object} [options={}]
 * @param {boolean} [options.dateOnly=false]
 * @return {string} Empty string when the value is invalid.
 */
export function formatISODate(value, { dateOnly = false } = {}) {
    const date = toValidDate(value);
    if (!date) return "";
    const iso = date.toISOString();
    return dateOnly ? iso.slice(0, 10) : iso;
}
