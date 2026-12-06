/**
 * @file CommentsManager.mjs
 * @description Builds the post comment composer and submits signed comments to Blog Records.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

import UnicodePicker from "../editors/UnicodePicker.mjs";
import { formatRelativeTime } from "../helpers/DateFormat.mjs";

const MAX_COMMENT_LENGTH = 2000;
const COMMENTS_ENDPOINT = "/v1/comments";
const COMMENTS_PAGE_LIMIT = 20;

/**
 * Creates a DOM element with optional classes and text.
 * @param {string} tag
 * @param {string} className
 * @param {string} [text]
 * @return {HTMLElement}
 */
const createElement = (tag, className = "", text = "") => {
    const element = document.createElement(tag);

    if (className) {
        element.className = className;
    }

    if (text) {
        element.textContent = text;
    }

    return element;
};

/**
 * Counts Unicode code points, including the individual code points that compose emoji sequences.
 * @param {string} value
 * @return {number}
 */
const countCharacters = value => Array.from(value).length;

/**
 * Returns the normalized plain text currently displayed by the editor.
 * @param {HTMLElement} editor
 * @return {string}
 */
const readEditorText = editor =>
    String(editor.innerText || "")
        .replace(/\r\n?/g, "\n")
        .replace(/\n+$/, "");

/**
 * Inserts plain text at the current selection inside a contenteditable element.
 * @param {HTMLElement} editor
 * @param {string} value
 */
const insertPlainText = (editor, value) => {
    const selection = window.getSelection();
    let range = null;

    if (
        selection &&
        selection.rangeCount &&
        editor.contains(selection.getRangeAt(0).commonAncestorContainer)
    ) {
        range = selection.getRangeAt(0);
    } else {
        range = document.createRange();
        range.selectNodeContents(editor);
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
};

/**
 * Manages the comment composer of an individual post.
 *
 * The database connection, settings and translator are injected by setup.mjs
 * through PostRoute.mjs. This class does not open another IndexedDB connection.
 *
 * @example
 * const comments = new CommentsManager({
 *     database: DBMethods,
 *     settings,
 *     i18n
 * });
 * await comments.init();
 *
 * @param {Object} options
 * @param {Object} options.database - Existing shared IndexedDB connection.
 * @param {Object} options.settings - Application settings loaded by setup.mjs.
 * @param {Object} options.i18n - Application translation instance.
 * @param {HTMLElement} [options.root] - Post comments section.
 * @param {Object} [options.authChain] - AuthChainJS public SDK.
 */
export default class CommentsManager {
    constructor({
        database = null,
        settings = {},
        i18n = null,
        root = document.getElementById("post-comments"),
        authChain = globalThis.AuthChain
    } = {}) {
        this.database = database;
        this.settings = settings;
        this.i18n = i18n;
        this.root = root;
        this.authChain = authChain;

        this.postId =
            document.querySelector('meta[name="post-slug"]')?.content || "";

        this.session = null;
        this.liked = false;
        this.isSubmitting = false;
        this.unsubscribeAuth = null;

        this.form = null;
        this.editor = null;
        this.counter = null;
        this.sendButton = null;
        this.emojiButton = null;
        this.status = null;
        this.likeButton = null;
        this.likeCount = null;
        this.avatarPreview = null;
        this.publicProfileSwitch = null;
        this.publicProfileEnabled = false;
        this.identityProfile = null;
        this.picker = null;

        this.commentsList = this.root?.querySelector("[data-comments-list]") || null;
        this.commentsCount = this.root?.querySelector("[data-comments-count]") || null;
        this.commentsPage = 0;
        this.commentsLimit = COMMENTS_PAGE_LIMIT;
        this.commentsTotal = 0;
        this.commentsLoading = false;
        this.commentsHasMore = true;
        this.commentsObserver = null;
        this.commentsEndMessage = null;
    }

    /**
     * Initializes the composer and subscribes to AuthChain session changes.
     * @return {Promise<CommentsManager>}
     */
    async init() {
        if (!this.root || !this.postId) {
            return this;
        }

        this.mountComposer();
        await this.loadComments();

        await this.handleAuthChange(
            this.authChain?.getSession?.() || null
        );

        if (
            this.authChain &&
            typeof this.authChain.onAuthChange === "function"
        ) {
            this.unsubscribeAuth = this.authChain.onAuthChange(session => {
                this.handleAuthChange(session).catch(error => {
                    console.error(
                        "[COMMENTS]: Could not update the active identity.",
                        error
                    );
                });
            });
        }

        return this;
    }

    /**
     * Returns a translated message, using the supplied fallback when the key is unavailable.
     * @param {string} key
     * @param {string} fallback
     * @return {string}
     */
    translate(key, fallback) {
        const value = this.i18n?.getWord?.(key);
        return typeof value === "string" && value ? value : fallback;
    }

    /**
     * Adds the composer controls below the comments list.
     */
    mountComposer() {
        if (this.root.querySelector("[data-comments-composer]")) {
            return;
        }

        const style = createElement("style");
        style.textContent = [
            ".post-comments-composer-main {",
            "    display: flex;",
            "    align-items: flex-start;",
            "    gap: 12px;",
            "}",
            ".post-comments-avatar {",
            "    width: 48px;",
            "    height: 48px;",
            "    flex: 0 0 48px;",
            "    object-fit: cover;",
            "    border-radius: 50%;",
            "}",
            ".post-comments-editor-group {",
            "    flex: 1 1 auto;",
            "    min-width: 0;",
            "    margin-bottom: 0 !important;",
            "}",
            ".post-comments-editor-wrap {",
            "    position: relative;",
            "    width: 100%;",
            "}",
            ".post-comments-editor {",
            "    box-sizing: border-box;",
            "    width: 100%;",
            "    height: auto;",
            "    min-height: 112px;",
            "    padding-bottom: 32px;",
            "    overflow-y: hidden;",
            "    white-space: pre-wrap;",
            "    overflow-wrap: anywhere;",
            "    word-break: break-word;",
            "    cursor: text;",
            "}",
            ".post-comments-toolbar {",
            "    column-gap: 20px;",
            "    row-gap: 8px;",
            "}",
            ".post-comments-counter {",
            "    position: absolute;",
            "    right: 12px;",
            "    bottom: 8px;",
            "    pointer-events: none;",
            "}",
            ".post-comments-editor:empty::before {",
            "    content: attr(data-placeholder);",
            "    color: #6c757d;",
            "    white-space: pre-line;",
            "    pointer-events: none;",
            "}",
            ".post-comments-status:empty { display: none; }",
            ".post-comments-composer[hidden] { display: none !important; }",
            ".post-comment-item { display: flex; align-items: flex-start; gap: 12px; padding: 22px 0; border-bottom: 1px solid rgba(108, 117, 125, .2); }",
            ".post-comment-avatar { width: 40px; height: 40px; flex: 0 0 40px; border-radius: 50%; object-fit: cover; }",
            ".post-comment-avatar-fallback { display: flex; align-items: center; justify-content: center; background: #e9ecef; color: #6c757d; font-size: 20px; }",
            ".post-comment-main { flex: 1 1 auto; min-width: 0; }",
            ".post-comment-meta { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; margin-bottom: 5px; }",
            ".post-comment-content { white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; }",
            ".post-comments-end { padding: 16px 0; text-align: center; color: #6c757d; }"
        ].join("\n");

        this.root.appendChild(style);

        const wrapper = createElement("div", "post-comments-composer mt-4");
        wrapper.dataset.commentsComposer = "";

        this.status = createElement(
            "div",
            "post-comments-status alert small d-none mb-3"
        );
        this.status.setAttribute("role", "status");
        this.status.setAttribute("aria-live", "polite");

        const editorGroup = createElement(
            "div",
            "form-group post-comments-editor-group"
        );
        const editorWrap = createElement(
            "div",
            "post-comments-editor-wrap"
        );
        this.editor = createElement(
            "div",
            "form-control rounded-0 post-comments-editor"
        );
        this.editor.contentEditable = "true";
        this.editor.setAttribute("role", "textbox");
        this.editor.setAttribute("aria-multiline", "true");
        this.editor.setAttribute("data-placeholder", this.translate(
            "comments.placeholder",
            "• Escreva em texto simples.\n• Você pode usar emojis.\n• Formatações serão removidas."
        ));
        this.editor.setAttribute("aria-label", this.translate(
            "comments.placeholder",
            "Escreva em texto simples. Você pode usar emojis. Formatações serão removidas."
        ));

        this.counter = createElement(
            "small",
            "text-muted post-comments-counter",
            "0/" + MAX_COMMENT_LENGTH
        );
        this.counter.setAttribute("data-comments-character-count", "");

        editorWrap.append(this.editor, this.counter);
        editorGroup.appendChild(editorWrap);

        this.avatarPreview = createElement(
            "img",
            "post-comments-avatar"
        );
        this.avatarPreview.alt = "";
        this.avatarPreview.width = 48;
        this.avatarPreview.height = 48;
        this.avatarPreview.decoding = "async";
        this.avatarPreview.hidden = true;

        const composerMain = createElement(
            "div",
            "post-comments-composer-main"
        );
        composerMain.append(this.avatarPreview, editorGroup);

        const publicProfileControl = createElement(
            "div",
            "custom-control custom-checkbox mt-3"
        );
        this.publicProfileSwitch = createElement(
            "input",
            "custom-control-input"
        );
        this.publicProfileSwitch.type = "checkbox";
        this.publicProfileSwitch.id = "comments-public-profile";
        this.publicProfileSwitch.checked = false;

        const publicProfileLabel = createElement(
            "label",
            "custom-control-label",
            this.translate(
                "comments.public_profile",
                "Exibir meu perfil nos comentários"
            )
        );
        publicProfileLabel.htmlFor = this.publicProfileSwitch.id;

        const publicProfileDescription = createElement(
            "small",
            "form-text text-muted",
            this.translate(
                "comments.public_profile_description",
                "Quando ativado, seu alias e seu avatar personalizado serão exibidos, se disponíveis."
            )
        );

        publicProfileControl.append(
            this.publicProfileSwitch,
            publicProfileLabel,
            publicProfileDescription
        );

        const toolbar = createElement(
            "div",
            "d-flex flex-wrap justify-content-end align-items-center post-comments-toolbar mt-2"
        );

        this.emojiButton = createElement(
            "button",
            "btn btn-outline-secondary btn-sm rounded-0",
            "☺"
        );
        this.emojiButton.type = "button";
        this.emojiButton.setAttribute(
            "aria-label",
            this.translate("comments.insert_emoji", "Inserir emoji")
        );
        this.emojiButton.title = this.translate(
            "comments.insert_emoji",
            "Inserir emoji"
        );

        this.sendButton = createElement(
            "button",
            "btn btn-primary btn-sm rounded-0",
            this.translate("comments.send", "Enviar comentário")
        );
        this.sendButton.type = "button";

        toolbar.append(this.emojiButton, this.sendButton);
        wrapper.append(
            this.status,
            composerMain,
            publicProfileControl,
            toolbar
        );

        const list = this.root.querySelector("[data-comments-list]");
        if (list) {
            list.insertAdjacentElement("afterend", wrapper);
        } else {
            this.root.appendChild(wrapper);
        }

        this.form = wrapper;

        this.likeButton = this.root.querySelector("[data-post-like]");
        this.likeCount = this.root.querySelector("[data-post-likes-count]");
        this.likeButton?.setAttribute("aria-pressed", "false");

        this.editor.addEventListener("input", () => {
            this.updateCharacterCount();
        });

        this.editor.addEventListener("paste", event => {
            event.preventDefault();

            const pastedText =
                event.clipboardData?.getData("text/plain") || "";

            insertPlainText(this.editor, pastedText);
            this.updateCharacterCount();
        });

        this.emojiButton.addEventListener("click", () => {
            this.editor.focus();
        });

        this.sendButton.addEventListener("click", () => {
            this.submitComment();
        });

        this.publicProfileSwitch.addEventListener("change", () => {
            this.publicProfileEnabled = this.publicProfileSwitch.checked;
            this.savePublicProfilePreference().catch(error => {
                console.error(
                    "[COMMENTS]: Could not save the public profile preference.",
                    error
                );
            });
        });

        this.likeButton?.addEventListener("click", event => {
            event.preventDefault();

            if (!this.isAuthenticated()) {
                return;
            }

            this.liked = true;
            this.likeButton.setAttribute("aria-pressed", "true");
            this.likeButton.classList.add("active");
        });

        this.picker = new UnicodePicker({
            trigger: this.emojiButton,
            target: this.editor
        });

        this.updateCharacterCount();
    }


    /**
     * Loads one page of publicly visible, approved comments.
     * @return {Promise<void>}
     */
    async loadComments() {
        if (
            this.commentsLoading ||
            !this.commentsHasMore ||
            !this.commentsList
        ) {
            return;
        }

        const endpoint = this.settings?.jwt?.records?.endpoint;

        if (typeof endpoint !== "string" || !endpoint) {
            this.showCommentsEnd("Não foi possível carregar os comentários.");
            return;
        }

        this.commentsLoading = true;

        const nextPage = this.commentsPage + 1;
        const url = new URL(
            endpoint.replace(/\/+$/, "") + COMMENTS_ENDPOINT,
            globalThis.location?.origin || "https://localhost"
        );

        url.searchParams.set("post_id", this.postId);
        url.searchParams.set("page", String(nextPage));
        url.searchParams.set("limit", String(this.commentsLimit));

        try {
            const response = await fetch(url.toString(), {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                }
            });

            if (!response.ok) {
                throw new Error("Comments request failed with status " + response.status);
            }

            const result = await response.json();
            this.updatePostLikes(result?.likes);
            const comments = Array.isArray(result?.comments)
                ? result.comments
                : [];

            if (comments.length === 0) {
                this.commentsHasMore = false;
                this.commentsPage = nextPage;
                this.updateCommentsCount(result?.total);
                this.showCommentsEnd();
                return;
            }

            comments.forEach(comment => {
                const element = this.renderComment(comment);
                if (element) {
                    this.commentsList.appendChild(element);
                }
            });

            this.commentsPage = Number(result.page) || nextPage;
            this.updateCommentsCount(result.total);

            this.commentsHasMore = result.has_more === true;

            if (this.commentsHasMore) {
                this.observeLastComment();
            } else {
                this.showCommentsEnd();
            }
        } catch (error) {
            console.error("[COMMENTS]: Could not load public comments.", error);
            this.commentsHasMore = false;
            this.showCommentsEnd(
                this.translate(
                    "comments.load_error",
                    "Não foi possível carregar os comentários."
                )
            );
        } finally {
            this.commentsLoading = false;
        }
    }

    /**
     * Updates the visible post-like total using the value stored by the server.
     * @param {number|string|undefined} total
     */
    updatePostLikes(total) {
        const parsed = Number(total);

        if (
            this.likeCount &&
            Number.isSafeInteger(parsed) &&
            parsed >= 0
        ) {
            this.likeCount.textContent = String(parsed);
        }
    }

    /**
     * Creates the public presentation for one approved comment.
     * Only text nodes are used for user-provided content.
     * @param {Object} comment
     * @return {HTMLElement|null}
     */
    renderComment(comment) {
        if (!comment || typeof comment !== "object") {
            return null;
        }

        const item = createElement("article", "post-comment-item");
        if (comment.id !== undefined && comment.id !== null) {
            item.dataset.commentId = String(comment.id);
        }

        let avatarElement = createElement(
            "div",
            "post-comment-avatar post-comment-avatar-fallback",
            "👤"
        );
        avatarElement.setAttribute("aria-hidden", "true");

        if (
            typeof comment.avatar === "string" &&
            /^data:image\/[a-z0-9.+-]+;base64,/i.test(comment.avatar)
        ) {
            avatarElement = createElement("img", "post-comment-avatar");
            avatarElement.src = comment.avatar;
            avatarElement.alt = "";
            avatarElement.width = 40;
            avatarElement.height = 40;
            avatarElement.decoding = "async";
        }

        const main = createElement("div", "post-comment-main");
        const meta = createElement("div", "post-comment-meta");
        const name = createElement(
            "strong",
            "post-comment-author",
            typeof comment.alias === "string" && comment.alias.trim()
                ? comment.alias.trim()
                : "Anonymous"
        );

        meta.appendChild(name);

        const relativeTime = formatRelativeTime(
            comment.created_at,
            document.documentElement.lang,
            { invalidFallback: "" }
        );

        if (relativeTime) {
            const time = createElement("time", "small text-muted", relativeTime);
            const timestamp = new Date(
                typeof comment.created_at === "number" &&
                comment.created_at <= 1e12
                    ? comment.created_at * 1000
                    : comment.created_at
            );

            if (!Number.isNaN(timestamp.getTime())) {
                time.dateTime = timestamp.toISOString();
                time.title = timestamp.toLocaleString(document.documentElement.lang);
            }

            meta.appendChild(time);
        }

        const content = createElement(
            "div",
            "post-comment-content",
            typeof comment.content === "string" ? comment.content : ""
        );

        main.append(meta, content);
        item.append(avatarElement, main);

        return item;
    }

    /**
     * Updates the visible approved-comment count.
     * @param {number|string|undefined} total
     */
    updateCommentsCount(total) {
        const parsed = Number(total);

        if (Number.isFinite(parsed) && parsed >= 0) {
            this.commentsTotal = parsed;
        } else {
            this.commentsTotal = this.commentsList?.querySelectorAll(
                "[data-comment-id]"
            ).length || 0;
        }

        if (this.commentsCount) {
            this.commentsCount.textContent = String(this.commentsTotal);
        }
    }

    /**
     * Observes the last rendered comment to request the next page automatically.
     */
    observeLastComment() {
        if (
            !this.commentsList ||
            typeof IntersectionObserver !== "function"
        ) {
            return;
        }

        const lastComment = this.commentsList.lastElementChild;
        if (!lastComment || lastComment === this.commentsEndMessage) {
            return;
        }

        if (!this.commentsObserver) {
            this.commentsObserver = new IntersectionObserver(entries => {
                const visible = entries.some(entry => entry.isIntersecting);
                if (!visible || this.commentsLoading || !this.commentsHasMore) {
                    return;
                }

                this.commentsObserver.disconnect();
                this.loadComments();
            }, {
                root: null,
                rootMargin: "160px 0px",
                threshold: 0
            });
        }

        this.commentsObserver.disconnect();
        this.commentsObserver.observe(lastComment);
    }

    /**
     * Displays the end-of-list message and stops pagination.
     * @param {string} [message]
     */
    showCommentsEnd(message = "Sem mais comentários.") {
        if (!this.commentsList) {
            return;
        }

        this.commentsObserver?.disconnect();

        if (!this.commentsEndMessage) {
            this.commentsEndMessage = createElement(
                "div",
                "post-comments-end small",
                message
            );
            this.commentsEndMessage.setAttribute("role", "status");
            this.commentsList.appendChild(this.commentsEndMessage);
            return;
        }

        this.commentsEndMessage.textContent = message;
    }

    /**
     * Updates the visible character count and enforces the 2,000-code-point limit.
     */
    updateCharacterCount() {
        this.enforceCharacterLimit();

        this.editor.style.height = "auto";
        this.editor.style.height =
            Math.max(this.editor.scrollHeight, 112) + "px";

        const length = countCharacters(readEditorText(this.editor));
        this.counter.textContent = length + "/" + MAX_COMMENT_LENGTH;
    }

    /**
     * Truncates editor content when it exceeds the character limit.
     */
    enforceCharacterLimit() {
        const text = readEditorText(this.editor);
        const characters = Array.from(text);

        if (characters.length <= MAX_COMMENT_LENGTH) {
            return;
        }

        this.editor.textContent = characters
            .slice(0, MAX_COMMENT_LENGTH)
            .join("");

        const range = document.createRange();
        range.selectNodeContents(this.editor);
        range.collapse(false);

        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
    }

    /**
     * Returns whether the current AuthChain session has the required identity and node URL.
     * @return {boolean}
     */
    isAuthenticated() {
        return Boolean(
            this.session &&
            typeof this.session.id === "string" &&
            this.session.id &&
            typeof this.session.serverUrl === "string" &&
            this.session.serverUrl
        );
    }

    /**
     * Updates the composer visibility when the AuthChain session changes.
     * @param {Object|null} session
     */
    async handleAuthChange(session) {
        this.session = session || null;

        const authenticated = this.isAuthenticated();

        if (this.form) {
            this.form.hidden = !authenticated;
        }

        if (this.likeButton) {
            this.likeButton.disabled = !authenticated;
            this.likeButton.setAttribute(
                "aria-disabled",
                String(!authenticated)
            );
        }

        if (!authenticated) {
            this.publicProfileEnabled = false;
            this.identityProfile = null;

            if (this.publicProfileSwitch) {
                this.publicProfileSwitch.checked = false;
            }

            this.liked = false;
            this.likeButton?.setAttribute("aria-pressed", "false");
            this.likeButton?.classList.remove("active");
            this.avatarPreview?.removeAttribute("src");

            if (this.avatarPreview) {
                this.avatarPreview.hidden = true;
            }

            return;
        }

        const identityId = this.session.id;
        let profile = null;

        try {
            profile = await this.readIdentityProfile(identityId);
        } catch (error) {
            console.error(
                "[COMMENTS]: Could not read the active identity profile.",
                error
            );
        }

        if (
            !this.isAuthenticated() ||
            this.session.id !== identityId ||
            !this.avatarPreview
        ) {
            return;
        }

        this.identityProfile = profile || {};
        this.publicProfileEnabled =
            profile?.commentsPublicProfile === true;

        if (this.publicProfileSwitch) {
            this.publicProfileSwitch.checked = this.publicProfileEnabled;
        }

        const avatar = this.getCustomAvatar(profile);

        if (avatar) {
            this.avatarPreview.src = avatar;
            this.avatarPreview.hidden = false;
        } else {
            this.avatarPreview.removeAttribute("src");
            this.avatarPreview.hidden = true;
        }
    }

    /**
     * Enables or disables the composer controls during the signing and submission flow.
     * @param {boolean} value
     */
    setSubmitting(value) {
        this.isSubmitting = value;
        this.sendButton.disabled = value;
        this.editor.contentEditable = value ? "false" : "true";
        this.emojiButton.disabled = value;

        if (this.likeButton) {
            this.likeButton.disabled = value || !this.isAuthenticated();
        }

        if (this.publicProfileSwitch) {
            this.publicProfileSwitch.disabled = value || !this.isAuthenticated();
        }
    }

    /**
     * Shows a status message above the composer.
     * @param {string} message
     * @param {"success"|"error"} type
     */
    showStatus(message, type = "error") {
        this.status.textContent = message;
        this.status.classList.remove(
            "d-none",
            "alert-success",
            "alert-danger"
        );
        this.status.classList.add(
            type === "success" ? "alert-success" : "alert-danger"
        );
    }

    /**
     * Clears the status message.
     */
    clearStatus() {
        this.status.textContent = "";
        this.status.classList.add("d-none");
        this.status.classList.remove("alert-success", "alert-danger");
    }

    /**
     * Resets the editor and the post-like selection.
     */
    resetComposer() {
        this.editor.textContent = "";
        this.liked = false;

        this.likeButton?.setAttribute("aria-pressed", "false");
        this.likeButton?.classList.remove("active");

        this.updateCharacterCount();
    }

    /**
     * Determines whether an AuthChain signing rejection represents an explicit cancellation.
     * @param {Error} error
     * @return {boolean}
     */
    isSignatureCancellation(error) {
        const message = String(error?.message || "").toLowerCase();

        return (
            message.includes("authentication cancelled") ||
            message.includes("operation cancelled") ||
            message.includes("operation canceled") ||
            message.includes("signature cancelled") ||
            message.includes("signature canceled") ||
            message.includes("signing cancelled") ||
            message.includes("signing canceled") ||
            message.includes("user rejected") ||
            message.includes("user declined")
        );
    }

    /**
     * Reads the stored preferences and custom avatar for an AuthChain identity.
     * @param {string} identityId
     * @return {Promise<Object|null>}
     */
    async readIdentityProfile(identityId) {
        if (!this.database || typeof this.database.read !== "function") {
            return null;
        }

        const profile = await this.database.read({
            tbn: "config",
            tbk: "preferences:authchain:" + identityId
        });

        return profile && typeof profile === "object" ? profile : null;
    }

    /**
     * Returns the custom WebP avatar from a stored identity profile.
     * @param {Object|null} profile
     * @return {string|null}
     */
    getCustomAvatar(profile) {
        const avatar = profile?.avatar;

        return (
            typeof avatar === "string" &&
            avatar.startsWith("data:image/webp;base64,")
        )
            ? avatar
            : null;
    }

    /**
     * Persists the public-profile choice in the existing identity preference record.
     * @return {Promise<void>}
     */
    async savePublicProfilePreference() {
        if (
            !this.isAuthenticated() ||
            !this.database ||
            typeof this.database.modify !== "function"
        ) {
            return;
        }

        const identityId = this.session.id;
        const key = "preferences:authchain:" + identityId;

        if (typeof this.database.modify !== "function") {
            return;
        }

        const updatedProfile = await this.database.modify(
            {
                tbn: "config",
                tbk: key
            },
            stored => ({
                ...(stored && typeof stored === "object" && !Array.isArray(stored)
                    ? stored
                    : {}),
                commentsPublicProfile: this.publicProfileEnabled
            })
        );

        if (
            !this.isAuthenticated() ||
            this.session.id !== identityId
        ) {
            return;
        }

        this.identityProfile = updatedProfile;
    }

    /**
     * Submits a signed comment and its optional post like in one request.
     * The signing call is made before the first await so the wallet popup is
     * opened directly from the user's click action.
     * @return {Promise<void>}
     */
    async submitComment() {
        if (this.isSubmitting || !this.isAuthenticated()) {
            return;
        }

        const content = readEditorText(this.editor);
        if (!content.trim()) {
            return;
        }

        const session = this.authChain.getSession();
        if (
            !session ||
            session.id !== this.session.id ||
            !session.serverUrl
        ) {
            this.handleAuthChange(session);
            return;
        }

        const alias =
            this.publicProfileEnabled &&
            typeof session.profile?.nickname === "string"
                ? session.profile.nickname.trim()
                : "";

        const payload = {
            post_id: this.postId,
            identity_id: session.id,
            content,
            liked: this.liked
        };

        if (alias) {
            payload.alias = alias;
        }

        this.setSubmitting(true);
        this.clearStatus();

        let signingPromise;

        try {
            signingPromise = this.authChain.signAction(payload, {
                reason: this.translate(
                    "comments.signature_reason",
                    "Assinar comentário"
                )
            });
        } catch (error) {
            this.setSubmitting(false);
            this.showStatus(this.translate(
                "comments.signing_error",
                "Não foi possível assinar o comentário. Tente novamente."
            ));
            console.error("[COMMENTS]: Could not open the signing flow.", error);
            return;
        }

        try {
            const signed = await signingPromise;

            if (
                !signed ||
                typeof signed.signature !== "string" ||
                typeof signed.payloadText !== "string"
            ) {
                throw new Error("The wallet did not return a signed payload.");
            }

            let avatar = null;

            if (this.publicProfileEnabled) {
                try {
                    avatar = this.getCustomAvatar(
                        await this.readIdentityProfile(session.id)
                    );
                } catch (error) {
                    console.error("[COMMENTS]: Could not read the stored identity avatar.", error);
                }
            }

            const endpoint = this.settings?.jwt?.records?.endpoint;

            if (typeof endpoint !== "string" || !endpoint) {
                this.showStatus(this.translate(
                    "comments.endpoint_missing",
                    "O servidor de comentários não está configurado."
                ));
                return;
            }

            const requestBody = {
                post_id: this.postId,
                identity_id: session.id,
                content,
                liked: payload.liked,
                node_url: session.serverUrl,
                signature: signed.signature,
                signed_payload: signed.payloadText
            };

            if (payload.alias) {
                requestBody.alias = payload.alias;
            }

            if (avatar) {
                requestBody.avatar = avatar;
            }

            let response;

            try {
                response = await fetch(
                    endpoint.replace(/\/+$/, "") + COMMENTS_ENDPOINT,
                    {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify(requestBody)
                    }
                );
            } catch (error) {
                this.showStatus(this.translate(
                    "comments.connection_error",
                    "Erro de comunicação com o servidor."
                ));
                console.error("[COMMENTS]: Request failed.", error);
                return;
            }

            if (response.status === 201) {
                if (payload.liked && this.likeCount) {
                    const currentCount = Number(this.likeCount.textContent) || 0;
                    this.likeCount.textContent = String(currentCount + 1);
                }

                this.resetComposer();
                this.showStatus(this.translate(
                    "comments.success",
                    "Comentário enviado com sucesso! Aguardando moderação."
                ), "success");
                return;
            }

            const messages = {
                400: ["comments.invalid_data", "Os dados enviados são inválidos."],
                401: ["comments.authentication_failed", "Falha na autenticação ou verificação da assinatura."],
                403: ["comments.unauthorized", "Operação não autorizada."],
                500: ["comments.server_error", "Erro interno do servidor."]
            };

            const message = messages[response.status] || [
                "comments.request_failed",
                "Não foi possível enviar o comentário. Tente novamente."
            ];

            this.showStatus(this.translate(message[0], message[1]));
        } catch (error) {
            if (this.isSignatureCancellation(error)) {
                this.resetComposer();
                this.showStatus(this.translate(
                    "comments.signature_declined",
                    "Você recusou assinar o comentário."
                ));
            } else {
                this.showStatus(this.translate(
                    "comments.signing_error",
                    "Não foi possível assinar o comentário. Tente novamente."
                ));
                console.error("[COMMENTS]: Could not sign or prepare the comment.", error);
            }
        } finally {
            this.setSubmitting(false);
        }
    }

    /**
     * Removes the AuthChain subscription, emoji picker and composer elements.
     */
    destroy() {
        if (typeof this.unsubscribeAuth === "function") {
            this.unsubscribeAuth();
            this.unsubscribeAuth = null;
        }

        this.commentsObserver?.disconnect();
        this.commentsObserver = null;

        this.picker?.destroy();
        this.picker = null;

        this.form?.remove();
        this.form = null;
    }
}

export { CommentsManager };
