/**
 * @file AdminSession.mjs
 * @description GitHub OAuth session management, token refresh, diagnostics, and credentials reset for the admin panel.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

import { dc, wd } from "../helpers/Exporter.mjs";
import { formatDateTime } from "../helpers/DateFormat.mjs";
import BootstrapNative from "../vendor/bootstrap-native.mjs";

const TOKEN_REFRESH_MARGIN_MS = 5 * 60 * 1000;

/**
 * Returns a translated message from the GitHub authentication panel.
 * @param {string} id - Message identifier.
 * @param {string} [value=""] - Text interpolated into {0}.
 * @return {string}
 */
const authMessage = (id, value = "") => {
    const item = dc.querySelector(`#github-auth-messages [data-msg="${id}"]`);

    return item
        ? item.textContent.trim().split("{0}").join(String(value))
        : "";
};

/**
 * Returns a message from the admin dashboard strings block.
 * @param {string} id - Message identifier.
 * @return {string}
 */
export const dashMessage = id => {
    const item = dc.querySelector(
        `#admin-dashboard-messages [data-msg="${id}"]`
    );
    return item ? item.textContent.trim() : "";
};

/**
 * Creates and initializes the admin GitHub session controller.
 * @param {Object} options
 * @param {Object} options.settings - Application settings JSON.
 * @param {Object|null} options.database - IndexedDB DBMethods instance.
 * @param {Function} options.GitHubAPI - GitHubAPI constructor.
 * @param {Object} options.lazyLoad - LazyLoad instance.
 * @param {Object|null} options.analytics - SiteAnalytics instance.
 * @param {Function} options.getLanguage - Returns active language tag.
 * @return {Promise<Object>} Session controller API.
 */
export const createAdminSession = async ({
    settings,
    database,
    GitHubAPI,
    lazyLoad,
    analytics,
    getLanguage
}) => {
    const repository = {
        owner: settings.github_auth.repository_owner,
        name: settings.github_auth.repository_name,
        branch: "main"
    };

    const modal = dc.getElementById("modal-github-auth");
    const statusElement = dc.getElementById("github-auth-status");
    const introElement = dc.getElementById("github-auth-intro");
    const identityElement = dc.getElementById("github-auth-identity");
    const errorElement = dc.getElementById("github-auth-error");
    const diagnosticsElement = dc.getElementById("github-auth-diagnostics");
    const copyDiagnosticsButton = dc.getElementById(
        "github-auth-copy-diagnostics"
    );

    if (
        !modal ||
        !statusElement ||
        !introElement ||
        !identityElement ||
        !errorElement ||
        !diagnosticsElement ||
        !copyDiagnosticsButton
    ) {
        throw new Error(
            "[ADMIN]: GitHub authentication modal elements not found."
        );
    }

    const githubAuthModal = new BootstrapNative.Modal(modal);
    let gitHubAPIInstance = null;
    let currentGitHubUser = null;
    let refreshInFlight = null;
    let confirmAction = async () => false;

    /**
     * Shows an authentication error in the GitHub modal and logs it.
     * @param {Error|string} error
     */
    const showAuthError = error => {
        const message =
            error instanceof Error ? error.message : String(error);
        const codeKey = error?.code ? `error_${error.code}` : "";
        statusElement.textContent =
            (codeKey && authMessage(codeKey)) || authMessage("github_auth_failed");
        diagnosticsElement.textContent = message;
        errorElement.hidden = false;
        console.error("[ADMIN AUTH]:", error);
    };

    copyDiagnosticsButton.addEventListener("click", async () => {
        const diagnostics = diagnosticsElement.textContent || "";
        if (!diagnostics) return;
        try {
            await navigator.clipboard.writeText(diagnostics);
        } catch (error) {
            console.error(
                "[ADMIN AUTH]: Could not copy the diagnostics.",
                error
            );
        }
    });

    /**
     * Shows the GitHub identity of the authenticated user in the admin interface.
     * @param {Object} user - GitHub user data.
     */
    const renderAdminGitHubIdentity = user => {
        if (!user || typeof user !== "object") return;
        currentGitHubUser = user;

        const profileURL =
            user.profile_url || user.html_url || user.url || "";

        const sideAvatar = dc.getElementById("admin-github-avatar");
        const sideName = dc.getElementById("admin-github-name");
        const sideLogin = dc.getElementById("admin-github-login");

        if (sideAvatar) {
            sideAvatar.dataset.src = user.avatar_url || "";
            sideAvatar.alt = user.name || user.login || "GitHub";
            if (user.avatar_url) lazyLoad.observe([sideAvatar]);
        }
        if (sideName) sideName.textContent = user.name || user.login || "";
        if (sideLogin) {
            sideLogin.textContent = user.login ? `@${user.login}` : "";
        }

        const sessAvatar = dc.getElementById("admin-session-avatar");
        const sessName = dc.getElementById("admin-session-name");
        const sessLogin = dc.getElementById("admin-session-login");
        const sessId = dc.getElementById("admin-session-id");
        const sessProfile = dc.getElementById("admin-session-profile");
        const sessEmail = dc.getElementById("admin-session-email");

        if (sessAvatar) {
            sessAvatar.dataset.src = user.avatar_url || "";
            sessAvatar.alt = user.name || user.login || "GitHub";
            if (user.avatar_url) lazyLoad.observe([sessAvatar]);
        }
        if (sessName) sessName.textContent = user.name || user.login || "";
        if (sessLogin) {
            sessLogin.textContent = user.login ? `@${user.login}` : "";
        }
        if (sessId) sessId.textContent = String(user.id ?? "");
        if (sessProfile) {
            sessProfile.textContent = profileURL;
            sessProfile.href = profileURL || "#";
        }
        if (sessEmail) sessEmail.textContent = user.email || "—";
    };

    /**
     * Shows the scope, the date obtained and the expiry date of the stored session.
     * @param {Object} storedAuth - Stored session data.
     */
    const renderSessionDetails = storedAuth => {
        const tokens = storedAuth?.tokens || {};
        const scopeEl = dc.getElementById("admin-session-scope");
        const obtainedEl = dc.getElementById("admin-session-obtained");
        const expiresEl = dc.getElementById("admin-session-expires");
        const statusBadge = dc.getElementById("admin-session-status-badge");
        const navDot = dc.getElementById("admin-session-nav-dot");
        const language = getLanguage();

        if (scopeEl) scopeEl.textContent = tokens.scope || "default";

        const obtainedAt = Number(tokens.obtained_at);
        const expiresIn = Number(tokens.expires_in);

        if (obtainedEl) {
            obtainedEl.textContent =
                Number.isFinite(obtainedAt) && obtainedAt > 0
                    ? formatDateTime(obtainedAt, language, {
                          emptyFallback: "—"
                      })
                    : "—";
        }

        let dotClass = "is-ok";
        let badgeClass = "badge-success";
        let statusKey = "status_active";

        if (
            Number.isFinite(expiresIn) &&
            expiresIn > 0 &&
            Number.isFinite(obtainedAt) &&
            obtainedAt > 0
        ) {
            const expiresAt = obtainedAt + expiresIn * 1000;
            if (expiresEl) {
                expiresEl.textContent = formatDateTime(expiresAt, language, {
                    emptyFallback: "—"
                });
            }
            const remaining = expiresAt - Date.now();
            if (remaining <= 0) {
                dotClass = "is-err";
                badgeClass = "badge-danger";
                statusKey = "status_expired";
            } else if (remaining <= TOKEN_REFRESH_MARGIN_MS) {
                dotClass = "is-warn";
                badgeClass = "badge-warning";
                statusKey = "status_expiring";
            }
        } else if (expiresEl) {
            expiresEl.textContent = dashMessage("status_no_expiry") || "—";
        }

        if (statusBadge) {
            statusBadge.className = `badge ${badgeClass}`;
            statusBadge.textContent = dashMessage(statusKey);
        }
        if (navDot) {
            navDot.className = `admin-status-dot ml-auto ${dotClass}`;
        }
    };

    /**
     * Fetches the authentication diagnostics and shows them in the panel.
     * @return {Promise<void>}
     */
    const loadSessionDiagnostics = async () => {
        const diagPre = dc.getElementById("admin-session-diagnostics");
        if (!diagPre) return;

        try {
            const response = await fetch("/admin-auth/diagnostics", {
                cache: "no-store",
                credentials: "same-origin"
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const payload = await response.json();
            const entries = Array.isArray(payload?.entries)
                ? payload.entries
                : [];

            if (!entries.length) {
                diagPre.textContent = dashMessage("diagnostics_empty");
                return;
            }

            diagPre.textContent = entries
                .slice(-40)
                .map(
                    entry =>
                        `[${entry.time}] ${entry.stage} (${entry.status}): ${entry.details}`
                )
                .join("\n");
        } catch {
            diagPre.textContent = dashMessage("diagnostics_error");
        }
    };

    /**
     * Resets and shows the GitHub authentication modal.
     * @param {string} [messageText] - Message to show.
     */
    const openReauthModal = messageText => {
        gitHubAPIInstance = null;
        introElement.hidden = false;
        identityElement.hidden = true;
        if (messageText) {
            statusElement.textContent = messageText;
        }
        githubAuthModal.show();
    };

    /**
     * Requests the renewal of the session (POST /admin-auth/refresh).
     * @return {Promise<boolean>}
     * @throws {Error} When the renewal fails.
     */
    const performTokenRefresh = async () => {
        const response = await fetch("/admin-auth/refresh", {
            method: "POST",
            credentials: "same-origin",
            cache: "no-store"
        });

        let payload = null;
        try {
            payload = await response.json();
        } catch {
            payload = null;
        }

        if (!response.ok || !payload?.ok) {
            const err = new Error(
                payload?.message || `HTTP ${response.status}`
            );
            err.code = payload?.code || payload?.error || null;
            err.reauthRequired = Boolean(
                payload?.reauth_required || response.status === 401
            );
            throw err;
        }

        const updatedAuth = await database.read({
            tbn: "github",
            tbk: "user-github"
        });

        if (!updatedAuth?.user || !updatedAuth?.tokens?.access_token) {
            const err = new Error(
                "Renewed credentials not found in IndexedDB."
            );
            err.reauthRequired = true;
            throw err;
        }

        gitHubAPIInstance = new GitHubAPI(
            { token: updatedAuth.tokens.access_token },
            analytics
        );
        renderAdminGitHubIdentity(updatedAuth.user);
        renderSessionDetails(updatedAuth);
        return true;
    };

    /**
     * Validates or refreshes the GitHub session and initializes the API client.
     * @param {boolean} [forceRefresh=false]
     * @return {Promise<boolean>}
     */
    const ensureValidSession = async (forceRefresh = false) => {
        if (!database) return false;

        const run = async () => {
            const storedAuth = await database.read({
                tbn: "github",
                tbk: "user-github"
            });

            const user = storedAuth?.user;
            const tokens = storedAuth?.tokens;
            const token = tokens?.access_token;

            if (!user || !token) {
                openReauthModal(authMessage("github_auth_failed"));
                return false;
            }

            const obtainedAt = Number(tokens.obtained_at);
            const expiresIn = Number(tokens.expires_in);
            const isExpiring =
                Number.isFinite(expiresIn) &&
                expiresIn > 0 &&
                Number.isFinite(obtainedAt) &&
                obtainedAt > 0 &&
                Date.now() >=
                    obtainedAt + expiresIn * 1000 - TOKEN_REFRESH_MARGIN_MS;

            if (forceRefresh || isExpiring) {
                if (!tokens.refresh_token) {
                    if (forceRefresh) {
                        openReauthModal(dashMessage("reauth_needed"));
                        return false;
                    }
                } else {
                    try {
                        return await performTokenRefresh();
                    } catch (error) {
                        console.error("[ADMIN AUTH REFRESH]:", error);
                        if (error.reauthRequired) {
                            openReauthModal(dashMessage("reauth_needed"));
                        }
                        return false;
                    }
                }
            }

            if (!gitHubAPIInstance) {
                const api = new GitHubAPI({ token }, analytics);
                try {
                    await api.GHInstance.getUser().getProfile();
                    gitHubAPIInstance = api;
                    renderAdminGitHubIdentity(user);
                    renderSessionDetails(storedAuth);
                } catch (error) {
                    if (
                        error?.response?.status === 401 &&
                        tokens.refresh_token
                    ) {
                        try {
                            return await performTokenRefresh();
                        } catch {
                            openReauthModal(dashMessage("reauth_needed"));
                            return false;
                        }
                    }
                    if (error?.response?.status === 401) {
                        openReauthModal(dashMessage("reauth_needed"));
                        return false;
                    }
                    throw error;
                }
            }

            return Boolean(gitHubAPIInstance);
        };

        if (refreshInFlight) return refreshInFlight;

        refreshInFlight = run().finally(() => {
            refreshInFlight = null;
        });
        return refreshInFlight;
    };

    /**
     * Reads the GitHub session from IndexedDB and verifies it.
     * @return {Promise<void>}
     */
    const loadAdminGitHubAuth = async () => {
        if (!database) {
            throw new Error(
                "IndexedDB unavailable. Could not restore authentication."
            );
        }

        const storedAuth = await database.read({
            tbn: "github",
            tbk: "user-github"
        });

        const user = storedAuth?.user;
        const token = storedAuth?.tokens?.access_token;

        if (!user || !token) {
            gitHubAPIInstance = null;
            introElement.hidden = false;
            identityElement.hidden = true;
            githubAuthModal.show();
            return;
        }

        const ok = await ensureValidSession(false);
        if (ok && currentGitHubUser) {
            statusElement.textContent = authMessage(
                "github_auth_authenticated",
                currentGitHubUser.login || ""
            );
        }
    };

    /**
     * Clears the GitHub credentials after confirmation, ending the session and reloading the panel.
     * @param {Event} event - Click event on a clear-credentials button.
     * @return {Promise<void>}
     */
    const handleGitHubCredentialsClear = async event => {
        const button = event.target.closest(
            "#admin-github-credentials-clear, #admin-session-credentials-clear"
        );

        if (!button) return;

        const confirmText =
            dashMessage("clear_confirm") || "Clear GitHub credentials?";

        if (!await confirmAction(confirmText)) return;

        if (!database) {
            console.error(
                "[ADMIN]: IndexedDB unavailable; could not clear the credentials."
            );
            return;
        }

        button.disabled = true;

        try {
            await fetch("/admin-auth/logout", {
                method: "POST",
                credentials: "same-origin"
            }).catch(() => null);

            await database.delete({
                tbn: "github",
                tbk: "user-github"
            });

            wd.location.reload();
        } catch (error) {
            button.disabled = false;
            console.error(
                "[ADMIN]: Could not clear the GitHub credentials.",
                error
            );
        }
    };

    const sessionRefreshBtn = dc.getElementById("admin-session-refresh");
    const sessionRefreshStatus = dc.getElementById(
        "admin-session-refresh-status"
    );
    if (sessionRefreshBtn) {
        sessionRefreshBtn.addEventListener("click", async () => {
            sessionRefreshBtn.disabled = true;
            if (sessionRefreshStatus) {
                sessionRefreshStatus.hidden = false;
                sessionRefreshStatus.className = "small mt-2 mb-0 text-muted";
                sessionRefreshStatus.textContent = dashMessage("refreshing");
            }

            const ok = await ensureValidSession(true);
            sessionRefreshBtn.disabled = false;

            if (sessionRefreshStatus) {
                sessionRefreshStatus.hidden = false;
                sessionRefreshStatus.className = `small mt-2 mb-0 ${ok ? "text-success" : "text-danger"}`;
                sessionRefreshStatus.textContent = ok
                    ? dashMessage("refreshed")
                    : dashMessage("refresh_failed");
            }
            loadSessionDiagnostics();
        });
    }

    const diagRefreshBtn = dc.getElementById(
        "admin-session-diagnostics-refresh"
    );
    if (diagRefreshBtn) {
        diagRefreshBtn.addEventListener("click", loadSessionDiagnostics);
    }

    dc.addEventListener("click", handleGitHubCredentialsClear);

    statusElement.textContent = authMessage("github_auth_verifying");

    try {
        await loadAdminGitHubAuth();
    } catch (error) {
        gitHubAPIInstance = null;
        githubAuthModal.show();
        showAuthError(error);
    }

    return {
        repository,
        dashMessage,
        getApi: () => gitHubAPIInstance,
        getUser: () => currentGitHubUser,
        ensureValidSession,
        renderSessionDetails,
        loadDiagnostics: loadSessionDiagnostics,
        setConfirmAction: handler => {
            confirmAction = handler;
        }
    };
};
