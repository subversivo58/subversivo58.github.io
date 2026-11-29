/**
 * @file GitHubOAuth.mjs
 * @description GitHub OAuth PKCE flow, token refresh, logout and diagnostics for the Service Worker.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
import { bytesToBase64Url } from "../helpers/Base64.mjs";
import {
    jsonResponse,
    isSameOrigin,
    getDatabase
} from "./SwCore.mjs";

const GITHUB_CLIENT_ID = "Ov23limwScBObcEQ2q8m";
const GITHUB_REDIRECT_URI = "https://subversivo58.github.io/admin.html";
const GITHUB_AUTHORIZE_URL = "https://github.com/login/oauth/authorize";
const GITHUB_TOKEN_URL =
    "https://webpush-proxy.dib.workers.dev/https://github.com/login/oauth/access_token";
const GITHUB_API_USER = "https://api.github.com/user";

const OAUTH_STORE_NAME = "github";
const OAUTH_PENDING_TTL = 10 * 60 * 1000;

/**
 * Runs a get, set or delete operation on the OAuth object store in the main database.
 * @param {"get"|"set"|"delete"} action - Operation to run.
 * @param {string} key - Record key.
 * @param {*} [value] - Value for the set operation.
 * @return {Promise<*>} The stored value for get, otherwise the operation result.
 */
async function authStorage(action, key, value) {
    const db = await getDatabase();

    if (action === "get") {
        return db.read({
            tbn: OAUTH_STORE_NAME,
            tbk: key
        });
    }

    if (action === "set") {
        return db.create([
            {
                tbn: OAUTH_STORE_NAME,
                tbk: key,
                tbv: Array.isArray(value) ? [value] : value
            }
        ]);
    }

    if (action === "delete") {
        return db.delete({
            tbn: OAUTH_STORE_NAME,
            tbk: key
        });
    }

    throw new Error("Operação de armazenamento inválida.");
}

let oauthDiagnostics = [];

function logOAuth(stage, status, details = "") {
    oauthDiagnostics.push({
        time: new Date().toISOString(),
        stage,
        status,
        details: String(details || "")
    });

    if (oauthDiagnostics.length > 100) {
        oauthDiagnostics.shift();
    }
}

/**
 * Saves the OAuth diagnostics log.
 * @return {Promise<void>}
 */
async function saveDiagnostics() {
    await authStorage("set", "oauth_diagnostics", oauthDiagnostics);
}

/**
 * Reads the OAuth diagnostics log.
 * @return {Promise<Array>} Saved entries, or the in-memory log if nothing was saved.
 */
async function readDiagnostics() {
    const saved = await authStorage("get", "oauth_diagnostics");
    return Array.isArray(saved) ? saved : oauthDiagnostics;
}

function safeFailure(code, message) {
    logOAuth("Falha", code, message);
    return { code, message };
}

function randomOAuthValue(size = 32) {
    return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(size)));
}

/**
 * Computes the PKCE code challenge (S256) for an OAuth code verifier.
 * @param {string} verifier - Code verifier.
 * @return {Promise<string>} Base64URL-encoded SHA-256 digest.
 */
async function createCodeChallenge(verifier) {
    const digest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(verifier)
    );

    return bytesToBase64Url(new Uint8Array(digest));
}

function publicUser(user) {
    return {
        id: user.id,
        login: user.login,
        name: user.name || user.login,
        avatar_url: user.avatar_url || null,
        html_url: user.html_url || null,
        profile_url: user.html_url || null,
        email: user.email || null
    };
}

function isValidGitHubUser(user) {
    return Boolean(
        user &&
        Number.isInteger(user.id) &&
        user.id > 0 &&
        typeof user.login === "string" &&
        user.login.trim()
    );
}

function storedGitHubAuth(user, token) {
    if (!isValidGitHubUser(user)) {
        throw new Error("GITHUB_IDENTITY_INVALID");
    }

    if (
        !token ||
        typeof token.access_token !== "string" ||
        !token.access_token
    ) {
        throw new Error("TOKEN_RESPONSE_INVALID");
    }

    return {
        user: publicUser(user),
        tokens: {
            access_token: token.access_token,
            refresh_token: token.refresh_token,
            expires_in: token.expires_in,
            refresh_token_expires_in: token.refresh_token_expires_in,
            obtained_at: token.obtained_at || Date.now(),
            token_type: token.token_type,
            scope: token.scope
        }
    };
}

/**
 * Saves the authenticated GitHub user and token in the main database.
 * @param {Object} user - GitHub user data.
 * @param {Object} token - OAuth tokens.
 * @return {Promise<boolean>} Resolves with true.
 */
async function saveStoredGitHubAuth(user, token) {
    const auth = storedGitHubAuth(user, token);
    const db = await getDatabase();

    await db.create([
        {
            tbn: OAUTH_STORE_NAME,
            tbk: "user-github",
            tbv: auth
        }
    ]);

    return true;
}

/**
 * Starts the GitHub OAuth flow (POST /admin-auth/start).
 * @description Generates a state and a PKCE verifier, stores them temporarily and returns the GitHub authorization URL. Only same-origin POST requests are accepted.
 * @param {Request} request - Incoming request.
 * @return {Promise<Response>} JSON response with the URL or an error.
 */
async function startGitHubOAuth(request) {
    if (request.method !== "POST" || !isSameOrigin(request)) {
        return jsonResponse(
            {
                ok: false,
                error: "invalid_request"
            },
            405
        );
    }

    try {
        oauthDiagnostics = [];

        logOAuth("Início", "OK", "Solicitação de autenticação recebida.");

        const state = randomOAuthValue(32);
        const verifier = randomOAuthValue(64);
        const challenge = await createCodeChallenge(verifier);

        await authStorage("set", "oauth_pending", {
            state,
            verifier,
            createdAt: Date.now()
        });

        logOAuth(
            "PKCE",
            "OK",
            "Parâmetros PKCE gerados e armazenados temporariamente."
        );

        await saveDiagnostics();

        const authorizationURL = new URL(GITHUB_AUTHORIZE_URL);

        authorizationURL.searchParams.set("client_id", GITHUB_CLIENT_ID);
        authorizationURL.searchParams.set("redirect_uri", GITHUB_REDIRECT_URI);
        authorizationURL.searchParams.set("scope", "public_repo");
        authorizationURL.searchParams.set("state", state);
        authorizationURL.searchParams.set("code_challenge", challenge);
        authorizationURL.searchParams.set("code_challenge_method", "S256");

        logOAuth(
            "Redirecionamento",
            "302",
            "Redirecionando para autorização GitHub."
        );

        await saveDiagnostics();

        return Response.redirect(authorizationURL.toString(), 303);
    } catch (error) {
        console.error("[SW] Falha ao iniciar OAuth:", error);

        safeFailure(
            "OAUTH_START_FAILED",
            "Não foi possível iniciar a autenticação."
        );

        await saveDiagnostics().catch(() => {});

        return jsonResponse(
            {
                ok: false,
                error: "OAUTH_START_FAILED",
                message:
                    "Não foi possível iniciar a autenticação. Consulte o diagnóstico."
            },
            500
        );
    }
}

/**
 * Exchanges the authorization code for an access token through the OAuth proxy.
 * @param {string} code - Code returned by GitHub.
 * @param {string} verifier - PKCE code verifier.
 * @return {Promise<Object>} Token data returned by the proxy.
 * @throws {Error} If the exchange fails.
 */
async function exchangeGitHubCode(code, verifier) {
    logOAuth("Proxy", "ENVIANDO", "Solicitando troca do código OAuth.");

    const body = new URLSearchParams({
        client_id: GITHUB_CLIENT_ID,
        code,
        redirect_uri: GITHUB_REDIRECT_URI,
        code_verifier: verifier
    });

    const response = await fetch(GITHUB_TOKEN_URL, {
        method: "POST",
        headers: {
            Accept: "application/json",
            "Content-Type": "application/x-www-form-urlencoded"
        },
        body,
        cache: "no-store"
    });

    let result;

    try {
        result = await response.json();
    } catch {
        throw new Error("TOKEN_RESPONSE_INVALID");
    }

    if (!response.ok || result.error || !result.access_token) {
        throw new Error("TOKEN_EXCHANGE_FAILED");
    }

    logOAuth(
        "Proxy",
        `HTTP ${response.status}`,
        "Resposta válida; token omitido."
    );

    return result;
}

/**
 * Retrieves the identity of the authenticated GitHub account.
 * @param {string} accessToken - GitHub access token.
 * @return {Promise<Object>} Validated user data.
 * @throws {Error} With code GITHUB_IDENTITY_FAILED or GITHUB_IDENTITY_INVALID.
 */
async function getGitHubUser(accessToken) {
    logOAuth("GitHub /user", "ENVIANDO", "Consultando identidade da conta.");

    const response = await fetch(GITHUB_API_USER, {
        method: "GET",
        headers: {
            Accept: "application/vnd.github+json",
            Authorization: `Bearer ${accessToken}`,
            "X-GitHub-Api-Version": "2022-11-28"
        },
        cache: "no-store"
    });

    if (!response.ok) {
        throw new Error("GITHUB_IDENTITY_FAILED");
    }

    const user = await response.json();

    if (!isValidGitHubUser(user)) {
        throw new Error("GITHUB_IDENTITY_INVALID");
    }

    logOAuth("GitHub /user", "OK", "Identidade da conta recebida.");

    return user;
}

/**
 * Handles the GitHub redirect back to the admin page.
 * @description Checks the state and removes the temporary OAuth data. If the flow succeeds, it exchanges the code, reads the user, saves the session and returns the admin page.
 * @param {URL} url - Callback URL with the code, state or error parameters.
 * @return {Promise<Response>}
 */
async function handleGitHubCallback(url) {
    logOAuth("Callback", "INÍCIO", "Retorno do GitHub recebido.");
    try {
        const oauthError = url.searchParams.get("error");

        if (oauthError) {
            await authStorage("delete", "oauth_pending");

            throw new Error("GITHUB_AUTHORIZATION_DENIED");
        }

        const code = url.searchParams.get("code");
        const returnedState = url.searchParams.get("state");

        if (!code || !returnedState) {
            throw new Error("OAUTH_CALLBACK_INCOMPLETE");
        }

        const pending = await authStorage("get", "oauth_pending");

        if (!pending || !pending.state || !pending.verifier) {
            throw new Error("OAUTH_REQUEST_NOT_FOUND");
        }

        if (Date.now() - pending.createdAt > OAUTH_PENDING_TTL) {
            await authStorage("delete", "oauth_pending");
            throw new Error("OAUTH_REQUEST_EXPIRED");
        }

        if (returnedState !== pending.state) {
            await authStorage("delete", "oauth_pending");
            throw new Error("OAUTH_STATE_MISMATCH");
        }

        logOAuth("Validação state", "OK", "Correspondência confirmada.");

        await authStorage("delete", "oauth_pending");

        const tokens = await exchangeGitHubCode(code, pending.verifier);

        const user = await getGitHubUser(tokens.access_token);

        await saveStoredGitHubAuth(user, tokens);

        logOAuth(
            "Autenticação",
            "OK",
            "Identidade e credenciais OAuth gravadas no banco principal."
        );

        await saveDiagnostics();
    } catch (error) {
        const code =
            error instanceof Error ? error.message : "OAUTH_CALLBACK_FAILED";

        const knownMessages = {
            GITHUB_AUTHORIZATION_DENIED:
                "A autorização no GitHub foi cancelada ou negada.",

            OAUTH_CALLBACK_INCOMPLETE:
                "O retorno do GitHub não contém os parâmetros necessários.",

            OAUTH_REQUEST_NOT_FOUND:
                "A solicitação OAuth não foi encontrada. Inicie novamente.",

            OAUTH_REQUEST_EXPIRED:
                "A solicitação OAuth expirou. Inicie novamente.",

            OAUTH_STATE_MISMATCH: "A validação de segurança do retorno falhou.",

            TOKEN_RESPONSE_INVALID: "O proxy retornou uma resposta inválida.",

            TOKEN_EXCHANGE_FAILED:
                "Não foi possível trocar o código por um token.",

            GITHUB_IDENTITY_FAILED:
                "O GitHub não confirmou a identidade da conta.",

            GITHUB_IDENTITY_INVALID:
                "O GitHub retornou dados de identidade incompletos."
        };

        safeFailure(
            code,
            knownMessages[code] || "Falha inesperada no callback OAuth."
        );

        console.error("[SW] Falha no callback OAuth:", code);

        await authStorage("delete", "oauth_pending").catch(() => {});

        await saveDiagnostics().catch(() => {});
    }

    return Response.redirect(
        new URL("/admin.html", url.origin).toString(),
        303
    );
}

/**
 * Ends the GitHub session (POST /admin-auth/logout).
 * @description Removes the temporary OAuth data and the stored identity. Only same-origin POST requests are accepted.
 * @param {Request} request
 * @return {Promise<Response>} JSON response with ok: true or an error.
 */
async function logoutGitHub(request) {
    if (request.method !== "POST" || !isSameOrigin(request)) {
        return jsonResponse(
            {
                ok: false,
                error: "invalid_request"
            },
            405
        );
    }

    try {
        await authStorage("delete", "oauth_pending");

        const db = await getDatabase();

        await db.delete({
            tbn: OAUTH_STORE_NAME,
            tbk: "user-github"
        });

        logOAuth("Autenticação", "ENCERRADA", "Identidade local removida.");

        await saveDiagnostics();

        return jsonResponse({
            ok: true,
            status: "unauthenticated"
        });
    } catch (error) {
        console.error("[SW] Falha ao encerrar autenticação:", error);

        return jsonResponse(
            {
                ok: false,
                error: "AUTH_LOGOUT_FAILED",
                message: "Não foi possível encerrar a autenticação local."
            },
            500
        );
    }
}

/**
 * Renews the GitHub session (POST /admin-auth/refresh).
 * @description Reads the stored session and checks the token again. Only same-origin POST requests are accepted.
 * @param {Request} request
 * @return {Promise<Response>} JSON response with the result or an error.
 */
async function refreshGitHubToken(request) {
    if (request.method !== "POST" || !isSameOrigin(request)) {
        return jsonResponse(
            {
                ok: false,
                error: "invalid_request"
            },
            405
        );
    }

    try {
        const db = await getDatabase();
        const stored = await db.read({
            tbn: OAUTH_STORE_NAME,
            tbk: "user-github"
        });

        const refreshToken = stored?.tokens?.refresh_token;

        if (!refreshToken) {
            safeFailure(
                "REFRESH_TOKEN_MISSING",
                "Não há refresh_token disponível para renovar a sessão."
            );
            await saveDiagnostics().catch(() => {});

            return jsonResponse(
                {
                    ok: false,
                    reauth_required: true,
                    code: "REFRESH_TOKEN_MISSING",
                    message: "É necessário autenticar novamente no GitHub."
                },
                401
            );
        }

        logOAuth(
            "Refresh",
            "ENVIANDO",
            "Solicitando renovação do token OAuth."
        );

        const body = new URLSearchParams({
            client_id: GITHUB_CLIENT_ID,
            grant_type: "refresh_token",
            refresh_token: refreshToken
        });

        const response = await fetch(GITHUB_TOKEN_URL, {
            method: "POST",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/x-www-form-urlencoded"
            },
            body,
            cache: "no-store"
        });

        let result;
        try {
            result = await response.json();
        } catch {
            return jsonResponse(
                {
                    ok: false,
                    reauth_required: false,
                    code: "TOKEN_REFRESH_INVALID",
                    message: "Resposta inválida do proxy durante a renovação."
                },
                502
            );
        }

        if (!response.ok || result.error || !result.access_token) {
            const code = result?.error || "TOKEN_REFRESH_FAILED";
            const permanent =
                [
                    "bad_refresh_token",
                    "incorrect_client_credentials",
                    "unsupported_grant_type",
                    "invalid_grant"
                ].includes(code) || response.status === 401;

            safeFailure(
                code,
                result?.error_description || "Falha ao renovar o token OAuth."
            );
            await saveDiagnostics().catch(() => {});

            return jsonResponse(
                {
                    ok: false,
                    reauth_required: permanent,
                    code,
                    message:
                        result?.error_description ||
                        "Não foi possível renovar a sessão do GitHub."
                },
                permanent ? 401 : 502
            );
        }

        const obtainedAt = Date.now();
        const mergedTokens = {
            access_token: result.access_token,
            refresh_token: result.refresh_token || refreshToken,
            expires_in: result.expires_in ?? stored?.tokens?.expires_in,
            refresh_token_expires_in:
                result.refresh_token_expires_in ??
                stored?.tokens?.refresh_token_expires_in,
            obtained_at: obtainedAt,
            token_type:
                result.token_type || stored?.tokens?.token_type || "bearer",
            scope: result.scope ?? stored?.tokens?.scope ?? ""
        };

        let user = stored?.user;
        try {
            user = await getGitHubUser(mergedTokens.access_token);
        } catch (userError) {
            if (!isValidGitHubUser(user)) {
                return jsonResponse(
                    {
                        ok: false,
                        reauth_required: true,
                        code: "GITHUB_IDENTITY_FAILED",
                        message: "Não foi possível confirmar a conta no GitHub."
                    },
                    401
                );
            }
        }

        await saveStoredGitHubAuth(user, mergedTokens);

        logOAuth(
            "Refresh",
            "OK",
            "Token OAuth renovado com sucesso; valor omitido."
        );
        await saveDiagnostics();

        return jsonResponse({
            ok: true,
            user: publicUser(user),
            tokens: {
                expires_in: mergedTokens.expires_in,
                refresh_token_expires_in: mergedTokens.refresh_token_expires_in,
                obtained_at: mergedTokens.obtained_at,
                scope: mergedTokens.scope,
                token_type: mergedTokens.token_type
            }
        });
    } catch (error) {
        console.error("[SW] Falha ao renovar token:", error);
        safeFailure(
            "TOKEN_REFRESH_EXCEPTION",
            "Erro inesperado ao renovar sessão."
        );
        await saveDiagnostics().catch(() => {});

        return jsonResponse(
            {
                ok: false,
                reauth_required: false,
                code: "TOKEN_REFRESH_EXCEPTION",
                message: "Falha inesperada ao renovar a sessão."
            },
            500
        );
    }
}

/**
 * Returns the OAuth diagnostics log (GET).
 * @description Only same-origin GET requests are accepted.
 * @param {Request} request
 * @return {Promise<Response>} JSON response with the entries.
 */
async function getAuthDiagnostics(request) {
    if (request.method !== "GET" || !isSameOrigin(request)) {
        return jsonResponse(
            {
                ok: false,
                error: "invalid_request"
            },
            405
        );
    }

    try {
        return jsonResponse({
            ok: true,
            entries: await readDiagnostics()
        });
    } catch (error) {
        console.error("[SW] Falha ao consultar diagnósticos:", error);

        return jsonResponse(
            {
                ok: false,
                error: "DIAGNOSTICS_UNAVAILABLE",
                entries: []
            },
            500
        );
    }
}

export {
    startGitHubOAuth,
    handleGitHubCallback,
    logoutGitHub,
    refreshGitHubToken,
    getAuthDiagnostics
};
