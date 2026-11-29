/**
 * @file AuthorCache.mjs
 * @description Shared HTML escaping, GitHub author session cache, deduplicated fetch and author badge renderer.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

export const AUTHOR_CACHE_PREFIX = "subversivo58:author:";

const authorRequests = new Map();

/**
 * Escapes &, <, > and " for safe HTML insertion.
 * @param {*} text
 * @return {string}
 */
export const escHTML = text =>
    String(text ?? "").replace(
        /[&<>"]/g,
        char =>
            ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;"
            })[char]
    );

/**
 * Reads a cached author from sessionStorage.
 * @param {string} key - Author identifier.
 * @return {Object|null}
 */
export const readAuthorCache = key => {
    try {
        const raw = sessionStorage.getItem(AUTHOR_CACHE_PREFIX + key);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
};

/**
 * Saves an author in sessionStorage. Failures are ignored and the page works without the cache.
 * @param {string} key - Author identifier.
 * @param {Object} author
 */
export const writeAuthorCache = (key, author) => {
    try {
        sessionStorage.setItem(
            AUTHOR_CACHE_PREFIX + key,
            JSON.stringify(author)
        );
    } catch {
    }
};

/**
 * Returns the data of an author, using the cache and sharing requests already in progress.
 * @param {string|number} id - Author identifier.
 * @return {Promise<Object|null>} Resolves with null when there is no identifier.
 */
export const fetchAuthor = id => {
    if (!id) return Promise.resolve(null);

    const key = String(id);
    const cached = readAuthorCache(key);
    if (cached) return Promise.resolve(cached);

    if (authorRequests.has(key)) {
        return authorRequests.get(key);
    }

    const request = fetch(
        `https://api.github.com/user/${encodeURIComponent(key)}`,
        { headers: { Accept: "application/vnd.github+json" } }
    )
        .then(response => (response.ok ? response.json() : null))
        .then(user => {
            if (!user || !user.login) return null;
            const profile = String(user.html_url || "");
            return {
                login: String(user.login),
                name: String(user.name || user.login),
                avatar: String(user.avatar_url || ""),
                url: /^https:\/\/github\.com\//.test(profile)
                    ? profile
                    : `https://github.com/${encodeURIComponent(user.login)}`
            };
        })
        .catch(error => {
            console.error("[BLOG]: Failed to load author.", error);
            return null;
        })
        .finally(() => {
            authorRequests.delete(key);
        });

    authorRequests.set(key, request);

    request.then(author => {
        if (author) writeAuthorCache(key, author);
    });

    return request;
};

/**
 * Builds the HTML badge for an author, with the avatar loaded lazily.
 * @param {Object} author - Author data with name, login, avatar and url.
 * @return {string} HTML markup.
 */
export const renderAuthorBadge = author => {
    const displayName = author.name || author.login;
    return `
        <span class="blog-author-badge">
            <picture class="blog-author-avatar-wrap flex-shrink-0">
                <img src="/assets/media/image/1x1.gif"
                     data-src="${escHTML(author.avatar)}"
                     data-lazy-target
                     alt="${escHTML(displayName)}"
                     width="22"
                     height="22"
                     class="blog-author-avatar">
            </picture>
            <a href="${escHTML(author.url)}"
               target="_blank"
               rel="noopener noreferrer"
               title="@${escHTML(author.login)}"
               class="ext-link-icon blog-author-link">${escHTML(displayName)}</a>
        </span>`;
};
