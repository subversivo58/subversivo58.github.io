/**
 * @file PostRoute.mjs
 * @description Route handler for individual blog post pages: code highlighting, copy buttons, dates, reading time, and author badge.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

import _ from "../helpers/Exporter.mjs";
import { formatDate } from "../helpers/DateFormat.mjs";
import { fetchAuthor, renderAuthorBadge } from "./AuthorCache.mjs";

/**
 * Highlights code blocks and installs copy buttons inside the post container.
 * @param {HTMLElement|null} [box=document.getElementById("index-central-block")]
 * @return {Promise<void>}
 */
export const initPostCodeEnhancements = async (
    box = document.getElementById("index-central-block")
) => {
    if (!box) return;

    try {
        const [{ highlightCodeBlocks }, { default: CodeCopy }] =
            await Promise.all([
                import("../lib/Highlight.mjs"),
                import("../lib/CodeCopy.mjs")
            ]);
        highlightCodeBlocks(box, {
            autoDetect: true,
            normalizeBarePre: true
        });
        const codeCopy = CodeCopy(
            "#index-central-block",
            "#code-copy-wrapper-template"
        );
        codeCopy();
    } catch (error) {
        console.error("[POST]: Failed to highlight code blocks.", error);
    }

    box.addEventListener("click", async event => {
        const button = event.target.closest("[data-code-copy]");
        if (!button || !box.contains(button)) return;

        const wrapper = button.closest(".code-container");
        const code = wrapper?.querySelector("pre code");
        if (!code) return;

        try {
            await navigator.clipboard.writeText(code.textContent);
            const originalContent = button.textContent;
            button.textContent = "✓";
            button.classList.add("is-copied");
            setTimeout(() => {
                button.textContent = originalContent;
                button.classList.remove("is-copied");
            }, 1200);
        } catch (error) {
            console.error("[POST]: Failed to copy code.", error);
        }
    });
};

/**
 * Initializes metadata formatting, author hydration, code blocks, and lazy-loaded images for the post route.
 * @param {Object} options
 * @param {Object} options.i18n - Translator instance.
 * @param {Object} options.lazyLoad - LazyLoad observer instance.
 * @param {string} options.language - Active language tag.
 * @param {Promise<void>} [options.codeEnhancementsPromise] - Pre-started code enhancement promise.
 * @param {Object|null} options.database - Existing shared IndexedDB connection.
 * @param {Object} options.settings - Application settings.
 * @param {Function} options.CommentsManager - Comments manager class.
 * @return {Promise<void>}
 */
export const initPostRoute = async ({
    i18n,
    lazyLoad,
    language,
    codeEnhancementsPromise,
    database,
    settings,
    CommentsManager,
    authChain
}) => {
    const box = document.getElementById("index-central-block");
    if (!box) return;

    box.querySelectorAll("time[datetime]").forEach(el => {
        const formatted = formatDate(el.getAttribute("datetime"), language);
        if (formatted) el.textContent = formatted;
    });

    box.querySelectorAll("[data-post-reading-time]").forEach(el => {
        const mins = Number(el.dataset.postReadingTime);
        if (Number.isFinite(mins) && mins > 0) {
            el.textContent = _.replacePlaceholders(i18n.getWord("blog.read_time"), { minutes: Math.ceil(mins) });
        }
    });

    box.querySelectorAll("[data-post-updated]").forEach(el => {
        const formatted = formatDate(el.dataset.postUpdated, language);
        if (formatted) {
            el.textContent = _.replacePlaceholders(i18n.getWord("blog.updated"), { date: formatted });
        }
    });

    const authorBox = document.getElementById("post-author-container");
    const metaAuthor = document.querySelector('meta[name="post-author"]')?.content;
    const authorId = authorBox?.dataset.authorId || metaAuthor || "";

    if (authorBox && authorId) {
        const author = await fetchAuthor(authorId);
        if (author) {
            authorBox.innerHTML = renderAuthorBadge(author);
            authorBox.classList.remove("d-none");
            lazyLoad.observe(authorBox);
        }
    }

    await (codeEnhancementsPromise || initPostCodeEnhancements(box));

    lazyLoad.observe(box);

    if (typeof CommentsManager === "function") {
        const commentsManager = new CommentsManager({
            database,
            settings,
            i18n,
            authChain
        });

        await commentsManager.init();
    }
};
