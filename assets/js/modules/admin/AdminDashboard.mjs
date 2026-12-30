/**
 * @file AdminDashboard.mjs
 * @description Orchestrator for the admin dashboard route: loads admin sub-modules, binds navigation, mounts post editor and footoodles.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

import { dc } from "../helpers/Exporter.mjs";
import { AnchorScrool } from "../functions/Functions.mjs";
import { SlideMenus } from "../models/UIHandler.mjs";
import { createAdminSession } from "./AdminSession.mjs";
import { initAdminCredentials } from "./AdminCredentials.mjs";
import { initAdminDevTools } from "./AdminDevTools.mjs";
import { initAdminPushSubscriptions } from "./AdminPushSubscriptions.mjs";
import { initAdminWebPushCompose } from "./AdminWebPushCompose.mjs";

/**
 * Initializes the full admin dashboard page on demand.
 * @param {Object} options
 * @param {Object} options.settings - Application settings JSON.
 * @param {Object|null} options.database - IndexedDB DBMethods instance.
 * @param {Object} options.permissions - BrowserPermissions instance.
 * @param {Object|null} options.analytics - SiteAnalytics instance.
 * @param {Object} options.i18n - Translator instance.
 * @param {Object} options.lazyLoad - LazyLoad observer instance.
 * @param {Function} options.getLanguage - Returns active language tag.
 * @return {Promise<void>}
 */
export const initAdminDashboard = async ({
    settings,
    database,
    permissions,
    analytics,
    i18n,
    lazyLoad,
    getLanguage
}) => {
    const [
        { default: WysiwygEditor },
        { default: GitHubAPI },
        { default: DeveloperTools },
        { default: JWTManager },
        { default: RecordsManager },
        { default: Footoodles }
    ] = await Promise.all([
        import("../models/WysiwygEditor.mjs"),
        import("../lib/GitHubAPI.mjs"),
        import("../lib/DeveloperTools.mjs"),
        import("../lib/JWTManager.mjs"),
        import("../lib/RecordsManager.mjs"),
        import("../models/Footoodles.mjs")
    ]);

    let jwtManager = null;

    try {
        if (!database) {
            throw new Error("IndexedDB connection unavailable.");
        }

        jwtManager = new JWTManager({
            config: settings.jwt,
            database
        });

        await jwtManager.initialize();
    } catch (error) {
        jwtManager = null;

        console.error(
            "[JWT]: Não foi possível inicializar o gerenciamento de credenciais.",
            error
        );
        analytics?.trackError("jwt-manager", error).catch(() => {});
    }

    const devTools = new DeveloperTools({
        database,
        databaseName: settings.database.name,
        databaseVersion: settings.database.version
    });

    const recordsManager = new RecordsManager({
        endpoint: settings.jwt?.records?.endpoint,
        jwtManager,
        root: dc.getElementById("admin-view-records"),
        analytics,
        getLanguage
    });

    recordsManager.initialize();

    const pushSubscriptions = initAdminPushSubscriptions({
        recordsManager,
        root: dc.getElementById("admin-push-subscriptions-list"),
        refreshButton: dc.querySelector("[data-push-subscriptions-refresh]")
    });

    const webPushComposer = initAdminWebPushCompose({
        settings,
        database,
        recordsManager,
        analytics
    });

    const adminSession = await createAdminSession({
        settings,
        database,
        GitHubAPI,
        lazyLoad,
        analytics,
        getLanguage
    });

    const { initAdminWebPushConfig } = await import(
        "./AdminWebPushConfig.mjs"
    );
    initAdminWebPushConfig({
        settings,
        database,
        adminSession
    });

    const sidebar = dc.getElementById("admin-sidebar");
    const sidebarToggle = dc.getElementById("admin-sidebar-toggle");
    const sidebarClose = dc.getElementById("admin-sidebar-close");
    const sidebarBackdrop = dc.getElementById("admin-sidebar-backdrop");

    /**
     * Opens or closes the admin sidebar and its backdrop.
     * @param {boolean} open
     */
    const setSidebarOpen = open => {
        if (!sidebar) return;
        sidebar.classList.toggle("is-open", open);
        if (sidebarBackdrop) sidebarBackdrop.hidden = !open;
        if (sidebarToggle) {
            sidebarToggle.setAttribute("aria-expanded", String(open));
        }
    };

    if (sidebarToggle) {
        sidebarToggle.addEventListener("click", () => {
            setSidebarOpen(!sidebar?.classList.contains("is-open"));
        });
    }
    if (sidebarClose) {
        sidebarClose.addEventListener("click", () => setSidebarOpen(false));
    }
    if (sidebarBackdrop) {
        sidebarBackdrop.addEventListener("click", () => setSidebarOpen(false));
    }

    const views = {
        posts: dc.getElementById("admin-view-posts"),
        editor: dc.getElementById("admin-view-editor"),
        footoodles: dc.getElementById("admin-view-footoodles"),
        session: dc.getElementById("admin-view-session"),
        credentials: dc.getElementById("admin-view-credentials"),
        records: dc.getElementById("admin-view-records"),
        notifications: dc.getElementById("admin-view-notifications"),
        devtools: dc.getElementById("admin-view-devtools")
    };

    initAdminCredentials({ settings, jwtManager, getLanguage, translate: key => i18n.getWord(key) });

    const { loadDevTools } = initAdminDevTools({
        root: views.devtools,
        settings,
        devTools,
        translate: key => i18n.getWord(key)
    });

    /**
     * Shows an admin view by name. Unknown names fall back to "posts".
     * @param {string} viewName
     */
    const showAdminView = viewName => {
        const target = views[viewName] ? viewName : "posts";

        if (target === "devtools") {
            loadDevTools();
        }

        if (target === "records") {
            recordsManager.loadAll();
        }

        if (target === "notifications") {
            pushSubscriptions.load();
        }

        Object.entries(views).forEach(([key, section]) => {
            if (section) section.hidden = key !== target;
        });

        const activeNavKey = target === "editor" ? "posts" : target;
        dc.querySelectorAll("[data-admin-nav]").forEach(btn => {
            const isMatch = btn.dataset.adminNav === activeNavKey;
            btn.classList.toggle("active", isMatch);
            btn.setAttribute("aria-selected", String(isMatch));
        });

        setSidebarOpen(false);

        if (target === "session") {
            database
                ?.read({ tbn: "github", tbk: "user-github" })
                .then(
                    stored =>
                        stored && adminSession.renderSessionDetails(stored)
                )
                .catch(() => {});
            adminSession.loadDiagnostics();
        }
    };

    window.__adminShowView = showAdminView;

    dc.querySelectorAll("[data-admin-nav]").forEach(btn => {
        btn.addEventListener("click", () => {
            showAdminView(btn.dataset.adminNav);
        });
    });

    const notificationTabs = dc.querySelectorAll("[data-notifications-tab]");
    const notificationPanels = dc.querySelectorAll("[data-notifications-panel]");

    notificationTabs.forEach(tab => {
        tab.addEventListener("click", () => {
            const activeTab = tab.dataset.notificationsTab;

            notificationTabs.forEach(item => {
                const isActive = item === tab;
                item.classList.toggle("active", isActive);
                item.setAttribute("aria-selected", String(isActive));
            });

            notificationPanels.forEach(panel => {
                panel.hidden = panel.dataset.notificationsPanel !== activeTab;
            });
        });
    });

    const mobileNewPost = dc.getElementById("admin-mobile-new-post");
    if (mobileNewPost) {
        mobileNewPost.addEventListener("click", () => {
            dc.getElementById("admin-new-post")?.click();
        });
    }

    SlideMenus();
    AnchorScrool();

    const editorRoot = dc.getElementById("admin-post-editor");
    const { owner, name, branch } = adminSession.repository;

    const wysiwygEditor = new WysiwygEditor({
        root: editorRoot,
        db: database,
        permissions,
        analytics,
        getLanguage,
        translate: () => i18n.transcript(),
        getAuthorId: () => {
            const user = adminSession.getUser();
            return user?.id ? String(user.id) : "";
        },

        onCreate: async post => {
            try {
                const sessionOk = await adminSession.ensureValidSession(false);
                const api = adminSession.getApi();
                if (!sessionOk || !api) {
                    throw new Error("GitHub authentication unavailable.");
                }

                if (
                    !post ||
                    !Array.isArray(post.files) ||
                    !post.files.length
                ) {
                    throw new Error(
                        "A postagem não contém arquivos para publicação."
                    );
                }

                for (const file of post.files) {
                    if (
                        !file ||
                        typeof file.path !== "string" ||
                        !file.path.trim() ||
                        !("content" in file)
                    ) {
                        throw new Error(
                            "A lista de arquivos contém um item inválido."
                        );
                    }
                }

                /**
                 * Sets the repository and branch and pushes the pending files as a single commit.
                 * @return {Promise<*>}
                 */
                const executeCommit = async () => {
                    const activeApi = adminSession.getApi();
                    activeApi.setRepo(owner, name);
                    await activeApi.setBranch(branch);
                    return activeApi.pushFiles(
                        `Post: ${post.operation || "create"} "${post.title || post.slug}"`,
                        post.files
                    );
                };

                let response;
                try {
                    response = await executeCommit();
                } catch (commitError) {
                    if (commitError?.response?.status === 401) {
                        const renewed =
                            await adminSession.ensureValidSession(true);
                        if (!renewed) {
                            throw new Error(
                                adminSession.dashMessage("reauth_needed") ||
                                    "Sessão expirada."
                            );
                        }
                        response = await executeCommit();
                    } else {
                        throw commitError;
                    }
                }

                if (post.operation === "create") {
                    try {
                        const notification = {
                            title: post.title || post.slug,
                            body: post.summary || "",
                            url: new URL(post.path, window.location.origin).href
                        };

                        if (typeof post.cover === "string" && post.cover.trim()) {
                            notification.image = new URL(
                                post.cover,
                                window.location.origin
                            ).href;
                        }

                        const delivery = await webPushComposer.send(notification);

                        if (delivery?.failed) {
                            console.warn(
                                "[WEB PUSH]: Some automatic post notifications failed.",
                                delivery
                            );
                        }
                    } catch (pushError) {
                        console.error(
                            "[WEB PUSH]: Automatic post notification failed.",
                            pushError
                        );
                        analytics?.trackError?.(
                            "web-push-auto",
                            pushError
                        )?.catch?.(() => {});
                    }
                }

                return { published: true, post, response };
            } catch (error) {
                console.error("[ADMIN]: Failed to publish post.", error);
                throw error;
            }
        }
    });

    wysiwygEditor.mount();

    const confirmAdminAction = message =>
        wysiwygEditor.adminPosts.confirmAction(message);

    adminSession.setConfirmAction(confirmAdminAction);
    recordsManager.confirmAction = confirmAdminAction;

    const footoodles = new Footoodles({
        getApi: adminSession.getApi,
        ensureSession: adminSession.ensureValidSession,
        repo: { owner, name },
        branch,
        analytics,
        translate: key => i18n.getWord(key),
        confirmAction: confirmAdminAction
    });

    await footoodles.mount({
        listEl: dc.getElementById("admin-footoodles-list"),
        badgeEl: dc.getElementById("admin-footoodles-badge"),
        emptyEl: dc.getElementById("admin-footoodles-empty"),
        editorRoot: dc.getElementById("admin-footoodle-editor")
    });
};
