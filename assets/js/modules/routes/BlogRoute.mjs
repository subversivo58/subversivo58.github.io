/**
 * @file BlogRoute.mjs
 * @description Route handler for the blog catalog page: sorting, tag filtering, search, pagination and author badges.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

import {
    normalizeTimestampMs,
    getPostTimestamp,
    formatDate,
    formatISODate
} from "../helpers/DateFormat.mjs";
import { escHTML, fetchAuthor, renderAuthorBadge } from "./AuthorCache.mjs";

/**
 * Renders and wires interactive filtering/pagination for the blog catalog view.
 * @param {Object} options
 * @param {Object} options.settings - Application settings JSON.
 * @param {Object} options.i18n - Translator instance.
 * @param {Object} options.lazyLoad - LazyLoad observer instance.
 * @param {string} options.language - Active language tag.
 */
export const initBlogRoute = ({ settings, i18n, lazyLoad, language }) => {
    const box = document.getElementById("index-central-block");
    if (!box) return;

    const posts = [...settings.articles.storage].sort(
        (a, b) => getPostTimestamp(b) - getPostTimestamp(a)
    );
    const maxList = Number(settings.articles["blog-max-list"]) || 10;

    const allTags = [
        ...new Set(
            posts
                .flatMap(p => (Array.isArray(p.tags) ? p.tags : []))
                .map(t => String(t).trim().toLowerCase())
                .filter(Boolean)
        )
    ].sort();

    let activeTag = "";
    let searchQuery = "";
    let visible = maxList;

    if (posts.length === 0) {
        box.innerHTML = `
            <div class="container d-flex align-items-center justify-content-center text-center py-5">
                <div>
                    <div class="display-3 mb-3" aria-hidden="true">📰</div>
                    <p class="i18n lead text-muted mb-0" data-i18n-html="blog.empty">${escHTML(i18n.getWord("blog.empty"))}</p>
                </div>
            </div>`;
        return;
    }

    /**
     * Filters the posts by the active tag and the search text.
     * @return {Object[]}
     */
    const getFiltered = () =>
        posts.filter(post => {
            const tags = Array.isArray(post.tags)
                ? post.tags.map(t => String(t).toLowerCase())
                : [];
            if (activeTag && !tags.includes(activeTag)) return false;
            if (!searchQuery) return true;
            const haystack = [post.title, post.summary, post.slug, ...tags]
                .join(" ")
                .toLowerCase();
            return haystack.includes(searchQuery);
        });

    /**
     * Builds the HTML card of a blog post.
     * @param {Object} post - Post data.
     * @return {string} HTML markup.
     */
    const cardHTML = post => {
        const postPath = `/${String(post.path || `posts/${post.slug}.html`).replace(/^\/+/, "")}`;
        const rawCover =
            post.cover || (Array.isArray(post.images) ? post.images[0] : "");
        const coverUrl = rawCover
            ? `/${String(rawCover).replace(/^\/+/, "")}`
            : "/assets/media/image/graph.webp";
        const publishedMs = getPostTimestamp(post);
        const modifiedMs = normalizeTimestampMs(post.lastModified);
        const publishedIso = formatISODate(publishedMs);
        const modifiedIso = formatISODate(modifiedMs);
        const dateText = formatDate(publishedMs, language);
        const updatedFormatted =
            modifiedMs && publishedMs && modifiedMs !== publishedMs
                ? formatDate(modifiedMs, language)
                : "";
        const updatedText = updatedFormatted
            ? i18n.getWord("blog.updated").replace("{date}", updatedFormatted)
            : "";
        const mins =
            Number(post.readingTime) > 0
                ? Math.ceil(Number(post.readingTime))
                : 1;
        const readText = i18n
            .getWord("blog.read_time")
            .replace("{minutes}", mins);
        const tags = Array.isArray(post.tags) ? post.tags : [];
        const authorId = post.author ? String(post.author) : "";

        return `
            <div class="col-12 col-md-6 mb-4">
                <article class="card rounded-0 h-100 border blog-post-card">
                    <a href="${escHTML(postPath)}" class="d-block blog-post-media">
                        <picture class="d-block w-100 h-100">
                            <img src="/assets/media/image/1x1.gif"
                                 data-src="${escHTML(coverUrl)}"
                                 data-lazy-target
                                 alt="${escHTML(post.title)}"
                                 class="w-100 h-100">
                        </picture>
                    </a>
                    <div class="card-body d-flex flex-column">
                        ${authorId ? `<div class="mb-2 d-none" data-blog-author="${escHTML(authorId)}"></div>` : ""}
                        <div class="small text-muted mb-2 blog-post-meta">
                            <div>
                                ${dateText ? `<time datetime="${escHTML(publishedIso)}">${escHTML(dateText)}</time>` : ""}
                                ${dateText ? `<span class="mx-1" aria-hidden="true">&middot;</span>` : ""}
                                <span>${escHTML(readText)}</span>
                            </div>
                            ${updatedText ? `<div class="blog-post-updated" data-post-updated="${escHTML(modifiedIso)}">${escHTML(updatedText)}</div>` : ""}
                        </div>
                        <h2 class="h5 font-weight-bold mb-2">
                            <a href="${escHTML(postPath)}" class="text-dark">${escHTML(post.title)}</a>
                        </h2>
                        <p class="small text-muted mb-3 flex-grow-1">${escHTML(post.summary || "")}</p>
                        ${
                            tags.length
                                ? `
                            <div class="d-flex flex-wrap mb-3">
                                ${tags.map(tag => `<span class="badge badge-light border mr-1 mb-1 font-weight-normal">${escHTML(tag)}</span>`).join("")}
                            </div>`
                                : ""
                        }
                        <div class="mt-auto pt-2 border-top">
                            <a href="${escHTML(postPath)}" class="i18n btn btn-sm btn-outline-info rounded-0 cp" data-i18n-html="blog.read_article">${escHTML(i18n.getWord("blog.read_article"))}</a>
                        </div>
                    </div>
                </article>
            </div>`;
    };

    box.innerHTML = `
        <div class="container py-3">
            <header class="d-flex flex-column flex-md-row align-items-md-center justify-content-between mb-4 pb-3 border-bottom">
                <div class="mb-2 mb-md-0">
                    <h1 class="i18n h3 mb-0 tc" data-i18n-html="navbar.blog">${escHTML(i18n.getWord("navbar.blog"))}</h1>
                </div>
                <div class="w-100" style="max-width: 340px;">
                    <input type="search"
                           id="blog-search-input"
                           class="i18n form-control form-control-sm rounded-0"
                           data-i18n-place="blog.search_placeholder"
                           placeholder="${escHTML(i18n.getWord("blog.search_placeholder"))}"
                           autocomplete="off">
                </div>
            </header>

            ${
                allTags.length
                    ? `
                <div id="blog-tag-filters" class="d-flex flex-wrap align-items-center mb-4">
                    <button type="button"
                            data-blog-tag=""
                            class="i18n btn btn-sm btn-outline-secondary rounded-0 mr-2 mb-2 blog-tag-filter active cp"
                            data-i18n-html="blog.all_tags">${escHTML(i18n.getWord("blog.all_tags"))}</button>
                    ${allTags
                        .map(
                            tag => `
                        <button type="button"
                                data-blog-tag="${escHTML(tag)}"
                                class="btn btn-sm btn-outline-secondary rounded-0 mr-2 mb-2 blog-tag-filter cp">${escHTML(tag)}</button>
                    `
                        )
                        .join("")}
                </div>`
                    : ""
            }

            <div id="blog-empty-filter" class="p-4 text-center border bg-light text-muted mb-4" hidden>
                <span class="i18n" data-i18n-html="blog.no_results">${escHTML(i18n.getWord("blog.no_results"))}</span>
            </div>

            <div id="blog-list" class="row"></div>

            <p id="blog-count" class="small text-muted ct mt-2 mb-0" hidden></p>
            <button type="button"
                    id="blog-more"
                    class="i18n btn btn-outline-secondary btn-block rounded-0 cp mt-3"
                    data-i18n-html="blog.load_more"
                    hidden>${escHTML(i18n.getWord("blog.load_more"))}</button>
        </div>`;

    const listEl = document.getElementById("blog-list");
    const emptyEl = document.getElementById("blog-empty-filter");
    const countEl = document.getElementById("blog-count");
    const moreEl = document.getElementById("blog-more");
    const searchInput = document.getElementById("blog-search-input");
    const tagsWrap = document.getElementById("blog-tag-filters");

    /**
     * Loads the data of the authors shown in the visible cards and updates their badges.
     * @return {void}
     */
    const hydrateCardAuthors = () => {
        const slots = [...listEl.querySelectorAll("[data-blog-author]")];
        const uniqueIds = [
            ...new Set(slots.map(el => el.dataset.blogAuthor).filter(Boolean))
        ];

        uniqueIds.forEach(async id => {
            const author = await fetchAuthor(id);
            if (!author) return;

            const badgeHTML = renderAuthorBadge(author);

            listEl.querySelectorAll("[data-blog-author]").forEach(slot => {
                if (slot.dataset.blogAuthor !== id) return;
                slot.innerHTML = badgeHTML;
                slot.classList.remove("d-none");
            });

            lazyLoad.observe(listEl);
        });
    };

    /**
     * Renders the posts that match the filters, up to the visible limit.
     * @return {void}
     * @description Shows the empty-state message when no post matches.
     */
    const renderCatalog = () => {
        const filtered = getFiltered();
        const shown = Math.min(visible, filtered.length);

        if (emptyEl) emptyEl.hidden = filtered.length > 0;
        listEl.innerHTML = filtered.slice(0, shown).map(cardHTML).join("");

        if (countEl) {
            countEl.textContent = i18n
                .getWord("blog.showing")
                .replace("{shown}", shown)
                .replace("{total}", filtered.length);
            countEl.hidden = filtered.length <= maxList;
        }

        if (moreEl) {
            moreEl.hidden = shown >= filtered.length;
        }

        hydrateCardAuthors();
        lazyLoad.observe(listEl);
    };

    if (searchInput) {
        searchInput.addEventListener("input", () => {
            searchQuery = searchInput.value.trim().toLowerCase();
            visible = maxList;
            renderCatalog();
        });
    }

    if (tagsWrap) {
        tagsWrap.addEventListener("click", evt => {
            const btn = evt.target.closest("[data-blog-tag]");
            if (!btn) return;
            activeTag = btn.dataset.blogTag || "";
            tagsWrap.querySelectorAll("[data-blog-tag]").forEach(el => {
                el.classList.toggle("active", el === btn);
            });
            visible = maxList;
            renderCatalog();
        });
    }

    if (moreEl) {
        moreEl.addEventListener("click", () => {
            visible += maxList;
            renderCatalog();
        });
    }

    renderCatalog();
};
