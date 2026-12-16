/**
 * @file setup.mjs
 * @description Application entry point: loads settings, opens the database, loads modules and initializes the page.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

import "./modules/lib/DebugConsole.mjs";

const settingsResponse = await fetch(
    new URL("../../config/settings.json", import.meta.url),
    {
        cache: "no-store"
    }
);

if (!settingsResponse.ok) {
    throw new Error(
        `[SETUP]: Failed to load settings.json (${settingsResponse.status})`
    );
}

const settings = await settingsResponse.json();

// helpers
import _, { noop, dc, wd } from "./modules/helpers/Exporter.mjs";

// functions
import {
    PathName,
    Redirect,
    ColorPallet,
    AnchorScrool,
    SoundPlay,
    BrightnessDetector,
    PressHoldCollorCharger
} from "./modules/functions/Functions.mjs";

// vendors
import BootstrapNative from "./modules/vendor/bootstrap-native.mjs";

// LazyLoadImage
import LazyLoad from "./modules/lib/LazyLoad.mjs";

// libs
import {
    AWCookies,
    AWIndexedDB,
    IlibJS
} from "./modules/lib/Exporter.mjs";

if (!navigator.cookieEnabled && PathName(true) !== "nocookie") {
    location.replace("/nocookie.html");
}

import {
    getSavedTheme,
    applyTheme,
    bindThemeControls
} from "./modules/models/ThemeManager.mjs";

applyTheme(getSavedTheme());

import PolicyHandler from "./modules/models/PolicyHandler.mjs";
import Templates from "./modules/models/Templates.mjs";
import {
    renderFooterNews,
    renderIndexCarousel
} from "./modules/models/RecentPosts.mjs";
import indexedDBLogs from "./modules/lib/IndexedLogs.mjs";
import Analytics from "./modules/lib/Analytics.mjs";
import { DrawerEvents, SlideMenus, syncDrawerPermissions } from "./modules/models/UIHandler.mjs";
import { initFeedbackForms } from "./modules/models/FeedbackForms.mjs";
import { initFastNotes } from "./modules/models/FastNotes.mjs";
import LifeCycle from "./modules/core/LifeCycle.mjs";
import NotifyJS from "./modules/lib/Notifications.mjs";
import Permissions from "./modules/lib/Permissions.mjs";
import { bindInstallButton, setOfflineInstalled } from "./modules/lib/InstallPrompt.mjs";

// logging
const SetupLog = new indexedDBLogs("[SETUP]: ");

// IndexedDB manager
const ConnectionDB = new AWIndexedDB(
    settings.database.name,
    settings.database.version,
    noop
);

// Shared database connection
let DBMethods = null;

try {
    DBMethods = await ConnectionDB.open(settings.database.indexed);

    // Inject the shared connection into the logger.
    SetupLog.setConnection(DBMethods);

    SetupLog.success("IndexedDB connection established", {
        database: settings.database.name,
        version: settings.database.version,
        stores: settings.database.indexed.map(item => item.tbn)
    });
} catch (error) {
    console.error("[SETUP]: IndexedDB initialization failed", error);
}

const Activity = new LifeCycle();

PolicyHandler.supported = settings.source.language;

const Policy = Activity.create(
    new PolicyHandler("Subversivo58_Policy", SetupLog)
);

Policy.resume();

let SiteAnalytics = null;

if (DBMethods) {
    try {
        const analyticsEnabled = await Policy.loadAnalyticsConsent(DBMethods);

        SiteAnalytics = new Analytics({
            database: DBMethods,
            enable: analyticsEnabled,
            getLanguage: () => PolicyHandler.language
        });

        await SiteAnalytics.initialize();
        Policy.setAnalytics(SiteAnalytics);
    } catch (error) {
        console.error("[ANALYTICS]: Initialization failed", error);
    }

    wd.addEventListener("error", event => {
        const err = event?.error || event?.message || "Uncaught script error";
        SiteAnalytics?.trackError("runtime", err).catch(() => {});
    });

    wd.addEventListener("unhandledrejection", event => {
        const reason = event?.reason || "Unhandled promise rejection";
        SiteAnalytics?.trackError("promise", reason).catch(() => {});
    });
}

// Instance and "mode" (i18n|l10n|Intl)
const i18n = new IlibJS("i18n");

initFeedbackForms({ i18n });

const BrowserPermissions = new Permissions();

const Notify = new NotifyJS({
    permissions: BrowserPermissions,
    watchPermissions: true,
    player: SoundPlay,
    translate: key => i18n.getWord(key),
    // only for "bootstraped" template
    gui: {
        axis: "rb",
        order: "fl",
        choices: {
            mute: true,
            axis: true,
            order: true,
            dir: true,
            collapse: {
                text: true,
                image: true
            }
        }
    }
});

/**
 * Change border-bottom of fixed navbar on scroll.
 */
_.DOM.waitEl(dc, "#navbar-fixed", list => {
    if (list[0] && _.DOM.isVisible(list[0])) {
        _.DOM.event(
            wd,
            "scroll",
            function (ev) {
                ev.stopPropagation();
                const observ = dc.documentElement.scrollTop || dc.body.scrollTop;
                if (observ > 10) {
                    _.$("#navbar-fixed").addClass("navbar-box-shadow");
                }
                if (observ < 10) {
                    _.$("#navbar-fixed").removeClass("navbar-box-shadow");
                }
            },
            _.EventOptions(false, true, false)
        );
    }
});

if ("serviceWorker" in navigator) {
    navigator.serviceWorker
        .register("/ServiceWorker.mjs", {
            type: "module"
        })
        .catch(error => {
            console.error("[SW]: Registration failed", error);
            SiteAnalytics?.trackError("service-worker", error).catch(() => {});
        });
}

/**
 * Runs the setup once the DOM is parsed.
 * @description Handles the one-time site data cleanup, triggered by the "?clear-site-data=1" query parameter, and then initializes the page.
 * @param {Event} evt - DOMContentLoaded event.
 */
/**
 * Shows the administration shortcut in the drawer when the user has a stored GitHub session.
 * @param {Object|null} DBMethods - Database connection used to read the stored authentication.
 * @return {Promise<void>}
 */
const showAdminShortcut = async DBMethods => {
    const adminShortcut = dc.getElementById("drawer-admin");
    let adminAuth = false;

    if (DBMethods) {
        try {
            const storedAuth = await DBMethods.read({
                tbn: "github",
                tbk: "user-github"
            });

            adminAuth = Boolean(
                storedAuth?.user && storedAuth?.tokens?.access_token
            );
        } catch (error) {
            console.error(
                "[ADMIN]: Não foi possível consultar a autenticação.",
                error
            );
        }
    }

    if (adminShortcut && adminAuth) {
        adminShortcut.classList.remove("d-none");
    }
};

const SetupDOMReady = async evt => {
    // One-time browser storage cleanup
    if (location.search === "?clear-site-data=1") {
        wd.history.replaceState(
            null,
            "",
            wd.location.pathname + wd.location.hash
        );

        try {
            await Policy.refuseStoragement(true);
            console.log("[SETUP]: Browser storagement cleared");
        } catch (error) {
            console.error("[SETUP]: Browser storagement cleanup failed", error);
        }

        wd.location.reload();
        return;
    }

    const router = PathName(true);

    const postRoutePromise =
        router === "post"
            ? Promise.all([
                  import("./modules/routes/PostRoute.mjs"),
                  import("./modules/models/CommentsManager.mjs")
              ]).then(([mod, commentsModule]) => ({
                  mod,
                  CommentsManager: commentsModule.default,
                  codeEnhancementsPromise: mod.initPostCodeEnhancements()
              }))
            : null;

    PolicyHandler.supported = settings.source.language;
    dc.documentElement.lang = PolicyHandler.language;
    await i18n
        .get(`/assets/lang/${PolicyHandler.language}.json`, {
            credentials: "include",
            cache: "reload"
        })
        .catch(error => {
            SiteAnalytics?.trackError("i18n", error).catch(() => {});
            throw error;
        });

    const TemplatesReady = new Templates(
        settings.templates,
        {
            rule: [
                "full_year",
                "source_version_canonical",
                "disable_on_policy"
            ],
            replacement: [
                new Date().getFullYear(),
                settings.source.version.canonical,
                function () {
                    return router === "policy" ? 'disabled="disabled"' : "";
                }
            ]
        },
        i18n,
        SiteAnalytics
    );

    const templatesReadyPromise = TemplatesReady.import;

    templatesReadyPromise.catch(error => {
        SiteAnalytics?.trackError("templates", error).catch(() => {});
    });

    const lazyLoad = new LazyLoad("undefined");

    /**
     * Checks the data storage policy cookie and shows the notification when it is missing.
     * @description The notification is shown only when the __DSPolicy__ cookie is not set.
     */
    const DataStoragePolicy = () => {
        AWCookies.get("__DSPolicy__").catch(() => {
            const DSNotify = new NotifyJS({
                permissions: BrowserPermissions,
                watchPermissions: false
            });

            DSNotify.on("click", data => {
                if ("action" in data) {
                    switch (data.action) {
                        case "cookie-agree":
                            Redirect("/policy.html#cookie-agree");
                            break;
                        case "cookie-policy":
                            Redirect("/policy.html#policy-general");
                            break;
                        case "terms-policy":
                            Redirect("/policy.html#policy-terms");
                            break;
                    }
                }
            });

            const NotifyI18nStorage = i18n.getWord("notify.storage") || {};
            const DSNoticeTag = "ds-policy-notice";

            DSNotify.create({
                title: NotifyI18nStorage.title,
                body: NotifyI18nStorage.body,
                badage: "/assets/media/image/icons/badage-monochrome.webp",
                actions: NotifyI18nStorage.actions,
                tag: DSNoticeTag,
                bootstrap: {
                    pinned: false
                }
            }).show();

            setTimeout(() => {
                const closeButton = dc.querySelector(
                    `small[data-target="${DSNoticeTag}"]`
                );
                if (closeButton) closeButton.click();
            }, 15000);
        });
    };

    [...dc.querySelectorAll(".parallax")].forEach(obj => {
        const speed = obj.dataset.parallaxSpeed || 3;
        wd.addEventListener(
            "scroll",
            () => {
                const yPos =
                    2 *
                    ((wd.pageYOffset || dc.body.scrollTop) / speed).toFixed(2);
                obj.style.backgroundPosition = "0 -" + yPos + "px";
            },
            _.EventOptions(false, true, false)
        );
    });

    let activeIdentityId = null;
    let activePreferenceKey = "preferences";
    let activeProfile = {
        language: PolicyHandler.language,
        theme: getSavedTheme(),
        preferences: {},
        avatar: null,
        avatarHash: null,
        commentsPublicProfile: false
    };
    let profileReady = false;
    let activeProfileCleared = false;
    const clearedProfileStorageKey = "subversivo58:cleared-preference-profile";
    let clearedProfileMarker = null;
    try {
        clearedProfileMarker = wd.sessionStorage.getItem(
            clearedProfileStorageKey
        );
    } catch {
    }
    let persistActiveProfile = async () => Promise.resolve();

    dc.addEventListener("click", async evt => {
        if (evt.target.closest("#drawer-language-selector")) {
            const current = PolicyHandler.language;
            dc.querySelectorAll(".change-language").forEach(item => {
                item.classList.toggle("border", item.id === current);
                item.classList.toggle("border-info", item.id === current);
            });
            return;
        }

        const option = evt.target.closest(".change-language");

        if (!option || !settings.source.language.includes(option.id)) {
            return;
        }

        try {
            await persistActiveProfile({ language: option.id });
            await AWCookies.set("i18n", option.id, {
                expire: 365,
                secure: wd.location.protocol === "https:"
            });
            wd.location.reload();
        } catch (error) {
            console.error("[SETUP]: could not save the language cookie", error);
            SiteAnalytics?.trackError("i18n-cookie", error).catch(() => {});
        }
    });

    bindThemeControls(_.DOM);

    // router
    let postRouteContext = null;

    switch (router) {
        case "index":
        case "dpo":
        case "about":
        case "admin":
        case "blog":
        case "post":
        case "404":        case "nocookie": {
            await templatesReadyPromise;

    // AuthChain: signaling node and headless plugin presentation.
    const authChainNode = "https://signaling-um.onrender.com";
    const authChain = globalThis.AuthChain;

    /**
     * Render the authorized AuthChain plugins inside the site drawer.
     * The Wallet SDK remains responsible for opening and managing each plugin.
     * @param {Object|null} session - Current AuthChain session.
     */
    const renderAuthChainPlugins = async session => {
        const drawer = dc.getElementById("drawer-icons");
        const pluginSection = dc.getElementById("drawer-plugin-section");
        const pluginContainer = dc.getElementById("drawer-plugin-icons");
        const addPluginsSection = dc.getElementById("drawer-more-itens");

        if (!drawer || !pluginSection || !pluginContainer) return;

        if (addPluginsSection) {
            addPluginsSection.classList.toggle("d-none", !session);
        }

        pluginContainer.replaceChildren();
        pluginSection.classList.add("d-none");

        const plugins = Array.isArray(session?.plugins)
            ? session.plugins.filter(plugin =>
                  plugin &&
                  typeof plugin.key === "string" &&
                  plugin.key &&
                  plugin.manifest &&
                  typeof plugin.manifest === "object"
              )
            : [];

        const pluginManifests = await Promise.all(
            plugins.map(async plugin => {
                const source = plugin.manifest.source || {};

                try {
                    if (
                        source.protocol !== "https" ||
                        typeof source.host !== "string" ||
                        typeof source.path !== "string"
                    ) {
                        throw new Error("Invalid plugin manifest source");
                    }

                    const sourcePath = source.path.endsWith("/")
                        ? source.path
                        : source.path + "/";
                    const manifestUrl = new URL(
                        "manifest.json",
                        `https://${source.host}${sourcePath}`
                    );

                    const response = await fetch(manifestUrl.href, {
                        cache: "no-cache"
                    });

                    if (!response.ok) {
                        throw new Error(
                            `Manifest request failed (${response.status})`
                        );
                    }

                    const manifest = await response.json();

                    return {
                        plugin,
                        shortName:
                            typeof manifest.short_name === "string"
                                ? manifest.short_name
                                : ""
                    };
                } catch (error) {
                    console.error(
                        "[AUTHCHAIN]: Could not fetch plugin short_name",
                        plugin.key,
                        error
                    );

                    return {
                        plugin,
                        shortName: ""
                    };
                }
            })
        );

        if (plugins.length) {
            const heading = pluginSection.querySelector(
                ".authchain-plugin-heading"
            );

            heading.textContent =
                i18n.getWord("drawer.words.plugins_external") ||
                "External plugins";

            pluginSection.classList.remove("d-none");
        }

        pluginManifests.forEach(({ plugin, shortName }) => {
            const manifest = plugin.manifest;
            const source = manifest.source || {};
            let iconUrl = "";

            if (
                typeof source.protocol === "string" &&
                typeof source.host === "string" &&
                typeof source.path === "string" &&
                typeof manifest.icon === "string"
            ) {
                try {
                    const parsedIcon = new URL(
                        `${source.protocol}://${source.host}${source.path}${manifest.icon}`
                    );

                    if (parsedIcon.protocol === "https:") {
                        iconUrl = parsedIcon.href;
                    }
                } catch (error) {
                    console.warn(
                        "[AUTHCHAIN]: Invalid plugin icon URL",
                        plugin.key,
                        error
                    );
                }
            }

            const name =
                typeof manifest.name === "string" && manifest.name.trim()
                    ? manifest.name.trim()
                    : plugin.key;

            const button = dc.createElement("button");
            button.type = "button";
            button.className =
                "p-2 col-4 w-100 ct cp border-0 bg-transparent text-reset authchain-plugin-launch";
            button.dataset.pluginId = plugin.key;
            button.setAttribute("aria-label", name);
            button.title = name;

            const icon = dc.createElement("span");
            icon.className = "d-block p-1";

            if (iconUrl) {
                const image = dc.createElement("img");
                image.src = iconUrl;
                image.alt = "";
                image.loading = "lazy";
                image.width = 32;
                image.height = 32;
                image.style.objectFit = "contain";
                icon.appendChild(image);
            } else {
                icon.textContent = "🧩";
            }

            const label = dc.createElement("span");
            label.className = "d-block";
            label.textContent = shortName;

            button.append(icon, label);
            pluginContainer.appendChild(button);
        });
    };

    if (authChain) {
        try {
            // One delegated handler serves every plugin button, including those
            // rendered again after an authentication/session change.
            dc.addEventListener("click", event => {
                const addButton = event.target.closest?.(
                    "#drawer-add-plugins"
                );

                if (addButton) {
                    event.preventDefault();

                    if (typeof authChain.managePlugins !== "function") {
                        console.error(
                            "[AUTHCHAIN]: The Wallet SDK does not expose managePlugins()."
                        );
                        return;
                    }

                    addButton.disabled = true;

                    authChain
                        .managePlugins()
                        .then(session => {
                            renderAuthChainPlugins(
                                session || authChain.getSession()
                            );
                        })
                        .catch(error => {
                            console.error(
                                "[AUTHCHAIN]: Could not add plugins",
                                error
                            );
                        })
                        .finally(() => {
                            addButton.disabled = false;
                        });

                    return;
                }

                const button = event.target.closest?.(
                    ".authchain-plugin-launch"
                );

                if (!button) return;

                event.preventDefault();

                const pluginId = button.dataset.pluginId;
                if (
                    !pluginId ||
                    typeof authChain.openPlugin !== "function"
                ) {
                    console.error(
                        "[AUTHCHAIN]: The Wallet SDK does not expose openPlugin()."
                    );
                    return;
                }

                button.disabled = true;

                authChain
                    .openPlugin(pluginId)
                    .catch(error => {
                        console.error(
                            "[AUTHCHAIN]: Could not open plugin",
                            pluginId,
                            error
                        );
                    })
                    .finally(() => {
                        button.disabled = false;
                    });
            });

            authChain.init({
                nodes: [authChainNode],
                target: "#authchain-login",
                pluginMode: "headless",
                onAuthChange: renderAuthChainPlugins
            });

            // Read the current authorized plugin list from the Wallet session.
            renderAuthChainPlugins(authChain.getSession());
        } catch (error) {
            console.error(
                "[AUTHCHAIN]: Initialization failed",
                error
            );
        }
    } else {
        console.error(
            "[AUTHCHAIN]: SDK not found. Check the script loading in index.html."
        );
    }



          
            await showAdminShortcut(DBMethods);

            if (router === "index") {
                renderIndexCarousel(
                    settings,
                    document.getElementById("index-central-block"),
                    {
                        locale: PolicyHandler.language,
                        translate: key => i18n.getWord(key),
                        analytics: SiteAnalytics
                    }
                );
            } else if (router === "post" && postRoutePromise) {
                postRouteContext = await postRoutePromise;
            } else if (router === "blog") {
                const { initBlogRoute } = await import(
                    "./modules/routes/BlogRoute.mjs"
                );
                initBlogRoute({
                    settings,
                    i18n,
                    lazyLoad,
                    language: PolicyHandler.language
                });
            } else if (router === "admin") {
                const { initAdminDashboard } = await import(
                    "./modules/admin/AdminDashboard.mjs"
                );
                await initAdminDashboard({
                    settings,
                    database: DBMethods,
                    permissions: BrowserPermissions,
                    analytics: SiteAnalytics,
                    i18n,
                    lazyLoad,
                    getLanguage: () => PolicyHandler.language
                });
            }
            break;
        }

        case "control":
            break;

        case "donations":
            await templatesReadyPromise;
            setTimeout(AnchorScrool, 500);
            i18n.transcript();
            break;

        case "copyright":
            await templatesReadyPromise;
            setTimeout(AnchorScrool, 500);
            i18n.transcript();
            break;

        case "you-in-control-of-your-data": {
            await templatesReadyPromise;
            const targetHash = location.hash.slice(1);
            if (targetHash === "self-security-hosted") {
                const target = _.DOM.getById("self-security-hosted");
                if (target) {
                    const vertical = target.getBoundingClientRect().y - 120;
                    wd.scrollTo({
                        top: vertical,
                        left: 0,
                        behavior: "smooth"
                    });
                }
            }
            AnchorScrool();
            break;
        }

        case "policy": {
            await templatesReadyPromise;
            await showAdminShortcut(DBMethods);
            const { initPolicyRoute } = await import(
                "./modules/routes/PolicyRoute.mjs"
            );
            initPolicyRoute({ Policy, i18n });
            break;
        }

        default:
            break;
    }

    renderFooterNews(
        settings,
        document.getElementById("dinamic-footer-news"),
        PolicyHandler.language,
        { analytics: SiteAnalytics }
    );

    lazyLoad.observe([...dc.querySelectorAll("[data-lazy-target]")]);

    if (router !== "policy" && router !== "nocookie") {
        DataStoragePolicy();
    }

    const bgColor = `rgb(${[1, 2, 3].map(() => (Math.random() * 256) | 0)})`;
    try {
        dc.documentElement.style.setProperty("--random-color", bgColor);

        const element = document.getElementById("foothead");

        if (!BrightnessDetector(bgColor)) {
            element.classList.add("light-text");
        } else {
            element.classList.add("dark-text");
        }
    } catch {
    }

    /**
     * Prevents the default action of elements marked with data-fix-modal inside the given root.
     * @param {Document|HTMLElement} [root=dc]
     */
    const processFixModals = (root = dc) => {
        root.querySelectorAll("[data-fix-modal]").forEach(element => {
            if (element.tagName === "A") {
                _.DOM.event(
                    element,
                    "click",
                    evt => {
                        evt.preventDefault();
                    },
                    _.EventOptions(false, false, false)
                );
            }
            const attribute = element.dataset.fixModal;
            element.removeAttribute("data-fix-modal");
            element.setAttribute("data-toggle", "modal");
            element.setAttribute("data-target", attribute);
            _.DOM.waitEl(dc, attribute, list => {
                if (list[0]) {
                    BootstrapNative.initCallback(element.parentElement);
                }
            });
        });
    };

    processFixModals();

    _.DOM.event(dc, "click", evt => {
        const link =
            evt.target && evt.target.closest
                ? evt.target.closest('a[href="::"], [data-fix-modal]')
                : null;
        if (link) {
            evt.preventDefault();
            if (link.dataset.fixModal) {
                processFixModals(dc);
            }
        }
    });

    AnchorScrool();

    i18n.transcript();
    i18n.observe(document);

    dc.documentElement.classList.remove("i18n-loading");

    const preferenceSwitches = {
        "sets-media-audio": "mediaAudio",
        "sets-media-video": "mediaVideo",
        "sets-geo-stats": "geoStats",
        "sets-effect-audio": "effectAudio",
        "sets-effect-notific": "effectNotific",
        "sets-conn-notific": "connNotific"
    };

    const userPreferences = {
        mediaAudio: false,
        mediaVideo: false,
        offlineStorage: false,
        geoStats: false,
        effectAudio: false,
        effectNotific: false,
        connNotific: false,
        connNotific2: Boolean(Policy.analyticsEnabled)
    };

    const profilePreferenceKeys = Object.values(preferenceSwitches);
    let preferenceSaveQueue = Promise.resolve();
    let profileSwitchQueue = Promise.resolve();

    /**
     * Identifies the generic SVG avatar supplied when an identity has no custom image.
     * @param {*} avatar
     * @return {boolean}
     */
    const isGenericIdentityAvatar = avatar => {
        if (typeof avatar !== "string" || !avatar.trim()) return true;

        const value = avatar.trim().toLowerCase();

        return (
            value.startsWith("data:image/svg+xml") ||
            value.startsWith("<svg") ||
            /(?:^|\/)[^/?#]+\.svg(?:[?#]|$)/.test(value.replace(/\s+/g, ""))
        );
    };

    /**
     * Loads an avatar source into an HTMLImageElement.
     * @param {string} source
     * @return {Promise<HTMLImageElement>}
     */
    const loadIdentityAvatarImage = source =>
        new Promise((resolve, reject) => {
            const image = new Image();

            if (/^https?:\/\//i.test(source)) {
                image.crossOrigin = "anonymous";
            }

            image.onload = () => resolve(image);
            image.onerror = () =>
                reject(new Error("Could not load the AuthChainJS avatar."));

            image.src = source;
        });

    /**
     * Calculates a 64-bit difference hash for visual image comparison.
     * @param {CanvasImageSource} image
     * @return {string}
     */
    const calculateAvatarHash = image => {
        const canvas = dc.createElement("canvas");
        canvas.width = 9;
        canvas.height = 8;

        const context = canvas.getContext("2d", {
            willReadFrequently: true
        });
        if (!context) {
            throw new Error("Canvas 2D context is unavailable.");
        }

        context.fillStyle = "#fff";
        context.fillRect(0, 0, 9, 8);
        context.drawImage(image, 0, 0, 9, 8);

        const pixels = context.getImageData(0, 0, 9, 8).data;
        const bits = [];

        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const left = (y * 9 + x) * 4;
                const right = left + 4;

                const leftGray =
                    pixels[left] * 0.299 +
                    pixels[left + 1] * 0.587 +
                    pixels[left + 2] * 0.114;

                const rightGray =
                    pixels[right] * 0.299 +
                    pixels[right + 1] * 0.587 +
                    pixels[right + 2] * 0.114;

                bits.push(leftGray > rightGray ? 1 : 0);
            }
        }

        let hash = "";

        for (let index = 0; index < bits.length; index += 4) {
            hash += parseInt(bits.slice(index, index + 4).join(""), 2)
                .toString(16);
        }

        return hash;
    };

    /**
     * Counts the differing bits between two perceptual hashes.
     * @param {string} first
     * @param {string} second
     * @return {number}
     */
    const getAvatarHashDistance = (first, second) => {
        if (
            typeof first !== "string" ||
            typeof second !== "string" ||
            first.length !== second.length
        ) {
            return Infinity;
        }

        let distance = 0;

        for (let index = 0; index < first.length; index++) {
            let value = parseInt(first[index], 16) ^
                parseInt(second[index], 16);

            while (value) {
                distance++;
                value &= value - 1;
            }
        }

        return distance;
    };

    /**
     * Produces the local 96x96 WebP avatar and its perceptual hash.
     * @param {string} source
     * @return {Promise<{avatar: string, avatarHash: string}>}
     */
    const prepareIdentityAvatar = async source => {
        const image = await loadIdentityAvatarImage(source);
        const avatarHash = calculateAvatarHash(image);
        const canvas = dc.createElement("canvas");

        canvas.width = 96;
        canvas.height = 96;

        const context = canvas.getContext("2d");

        if (!context) {
            throw new Error("Canvas 2D context is unavailable.");
        }

        const side = Math.min(image.naturalWidth, image.naturalHeight);
        const sourceX = (image.naturalWidth - side) / 2;
        const sourceY = (image.naturalHeight - side) / 2;

        context.drawImage(
            image,
            sourceX,
            sourceY,
            side,
            side,
            0,
            0,
            96,
            96
        );

        const avatar = canvas.toDataURL("image/webp", 0.82);

        if (!avatar.startsWith("data:image/webp")) {
            throw new Error("The browser could not encode the avatar as WebP.");
        }

        return { avatar, avatarHash };
    };

    /**
     * Synchronizes an avatar only inside the preference record of its own identity.
     * @param {string} identityId
     * @param {string|null} source
     * @return {Promise<void>}
     */
    const syncIdentityAvatar = async (identityId, source) => {
        if (!DBMethods || typeof identityId !== "string" || !identityId) {
            return;
        }

        await preferenceSaveQueue;

        const key = "preferences:authchain:" + identityId;
        const stored = await DBMethods.read({
            tbn: "config",
            tbk: key
        });

        const currentRecord =
            stored && typeof stored === "object" && !Array.isArray(stored)
                ? stored
                : {};

        if (isGenericIdentityAvatar(source)) {
            if (
                Object.prototype.hasOwnProperty.call(currentRecord, "avatar") ||
                Object.prototype.hasOwnProperty.call(currentRecord, "avatarHash")
            ) {
                const nextRecord = { ...currentRecord };
                delete nextRecord.avatar;
                delete nextRecord.avatarHash;

                if (Object.keys(nextRecord).length) {
                    await DBMethods.update([
                        {
                            tbn: "config",
                            tbk: key,
                            tbv: nextRecord
                        }
                    ]);
                } else {
                    await DBMethods.delete({
                        tbn: "config",
                        tbk: key
                    });
                }

                if (activeIdentityId === identityId) {
                    activeProfile.avatar = null;
                    activeProfile.avatarHash = null;
                }
            }

            return;
        }

        if (typeof source !== "string") return;

        const prepared = await prepareIdentityAvatar(source);
        const storedAvatar = currentRecord.avatar;

        if (typeof storedAvatar === "string" && storedAvatar) {
            const storedHash =
                currentRecord.avatarHash ||
                calculateAvatarHash(await loadIdentityAvatarImage(storedAvatar));

            if (getAvatarHashDistance(storedHash, prepared.avatarHash) <= 6) {
                if (!currentRecord.avatarHash) {
                    await DBMethods.update([
                        {
                            tbn: "config",
                            tbk: key,
                            tbv: {
                                ...currentRecord,
                                avatarHash: storedHash
                            }
                        }
                    ]);
                }

                if (activeIdentityId === identityId) {
                    activeProfile.avatar = storedAvatar;
                    activeProfile.avatarHash = storedHash;
                }

                return;
            }
        }

        await DBMethods.update([
            {
                tbn: "config",
                tbk: key,
                tbv: {
                    ...currentRecord,
                    avatar: prepared.avatar,
                    avatarHash: prepared.avatarHash
                }
            }
        ]);

        if (activeIdentityId === identityId) {
            activeProfile.avatar = prepared.avatar;
            activeProfile.avatarHash = prepared.avatarHash;
        }
    };

    const getDefaultLanguage = () => {
        for (const candidate of (navigator.languages || [])) {
            const prefix = String(candidate).split("-")[0].toLowerCase();
            const match = settings.source.language.find(
                code => code.split("-")[0].toLowerCase() === prefix
            );
            if (match) return match;
        }
        return "en-US";
    };

    const getProfilePreferences = stored => {
        const source =
            stored?.preferences &&
            typeof stored.preferences === "object" &&
            !Array.isArray(stored.preferences)
                ? stored.preferences
                : stored;

        const preferences = {};
        profilePreferenceKeys.forEach(key => {
            preferences[key] =
                typeof source?.[key] === "boolean" ? source[key] : false;
        });
        return preferences;
    };

    const renderPreferenceSwitch = (id, enabled) => {
        const element = dc.getElementById(id);
        if (!element) return;

        const indicator = element.querySelector(".preference-indicator");
        if (!indicator) return;

        indicator.textContent = enabled ? "🟢" : "🔴";
    };

    const renderAllPreferenceSwitches = () => {
        Object.entries(preferenceSwitches).forEach(([id, key]) => {
            renderPreferenceSwitch(id, userPreferences[key]);
        });
        renderPreferenceSwitch("sets-conn-notific2", userPreferences.connNotific2);
    };

    const applyProfileLanguage = async language => {
        const nextLanguage = settings.source.language.includes(language)
            ? language
            : getDefaultLanguage();

        activeProfile.language = nextLanguage;

        if (PolicyHandler.language !== nextLanguage) {
            await AWCookies.set("i18n", nextLanguage, {
                expire: 365,
                secure: wd.location.protocol === "https:"
            });
            wd.location.reload();
            return false;
        }

        return true;
    };

    persistActiveProfile = patch => {
        if (!DBMethods || !profileReady) return Promise.resolve();

        activeProfileCleared = false;
        if (clearedProfileMarker === activePreferenceKey) {
            try {
                wd.sessionStorage.removeItem(clearedProfileStorageKey);
            } catch {
            }
            clearedProfileMarker = null;
        }

        activeProfile = {
            ...activeProfile,
            ...patch,
            preferences: {
                ...activeProfile.preferences,
                ...(patch.preferences || {})
            }
        };

        const record = {
            language: activeProfile.language,
            theme: activeProfile.theme,
            preferences: { ...activeProfile.preferences },
            avatar: activeProfile.avatar || null,
            avatarHash: activeProfile.avatarHash || null
        };

        preferenceSaveQueue = preferenceSaveQueue
            .then(() =>
                DBMethods.modify(
                    {
                        tbn: "config",
                        tbk: activePreferenceKey
                    },
                    current => ({
                        ...(current && typeof current === "object" && !Array.isArray(current)
                            ? current
                            : {}),
                        ...record
                    })
                )
            )
            .catch(error => {
                console.error(
                    "[SETUP]: Could not save the active preference profile",
                    error
                );
            });

        return preferenceSaveQueue;
    };

    const readPreferenceProfile = async (identityId = null) => {
        const key = identityId
            ? "preferences:authchain:" + identityId
            : "preferences";

        const stored = DBMethods
            ? await DBMethods.read({ tbn: "config", tbk: key })
            : false;

        const exists =
            stored &&
            typeof stored === "object" &&
            !Array.isArray(stored);

        const preferences = getProfilePreferences(exists ? stored : null);

        return {
            key,
            profile: {
                language: exists
                    ? stored.language || (identityId ? getDefaultLanguage() : PolicyHandler.language)
                    : identityId
                      ? getDefaultLanguage()
                      : PolicyHandler.language,
                theme: exists
                    ? stored.theme === "dark" ? "dark" : stored.theme === "light" ? "light" : identityId ? "light" : getSavedTheme()
                    : identityId
                      ? "light"
                      : getSavedTheme(),
                preferences,
                avatar: typeof stored?.avatar === "string" ? stored.avatar : null,
                avatarHash:
                    typeof stored?.avatarHash === "string"
                        ? stored.avatarHash
                        : null,
                commentsPublicProfile:
                    stored?.commentsPublicProfile === true
            }
        };
    };

    const activatePreferenceProfile = async identityId => {
        if (identityId === activeIdentityId && profileReady) return;

        if (
            profileReady &&
            activeIdentityId === null &&
            identityId !== null &&
            !activeProfileCleared
        ) {
            await persistActiveProfile({});
        }

        await preferenceSaveQueue;

        const next = await readPreferenceProfile(identityId);

        if (activeProfileCleared && activePreferenceKey !== next.key) {
            try {
                wd.sessionStorage.removeItem(clearedProfileStorageKey);
            } catch {
            }
            clearedProfileMarker = null;
        }

        activeIdentityId = identityId;
        activePreferenceKey = next.key;
        activeProfileCleared = clearedProfileMarker === next.key;
        activeProfile = next.profile;

        profilePreferenceKeys.forEach(key => {
            userPreferences[key] = activeProfile.preferences[key];
        });

        userPreferences.connNotific2 = Boolean(Policy.analyticsEnabled);

        if (!identityId && DBMethods) {
            const legacy = await DBMethods.read({
                tbn: "config",
                tbk: "preferences"
            });

            const offlineRecord = await DBMethods.read({
                tbn: "config",
                tbk: "offlineStorage"
            });

            if (
                offlineRecord === false &&
                typeof legacy?.offlineStorage === "boolean"
            ) {
                await DBMethods.update([
                    {
                        tbn: "config",
                        tbk: "offlineStorage",
                        tbv: { enabled: legacy.offlineStorage }
                    }
                ]);
            }

            userPreferences.offlineStorage =
                typeof offlineRecord?.enabled === "boolean"
                    ? offlineRecord.enabled
                    : Boolean(legacy?.offlineStorage);
        } else if (DBMethods) {
            const offlineRecord = await DBMethods.read({
                tbn: "config",
                tbk: "offlineStorage"
            });
            userPreferences.offlineStorage = Boolean(offlineRecord?.enabled);
        }
        applyTheme(activeProfile.theme, { persist: true });
        renderAllPreferenceSwitches();
        profileReady = true;

        return applyProfileLanguage(activeProfile.language);
    };

    const clearPreferenceProfile = async identityId => {
        if (!DBMethods) return;

        const isIdentity = typeof identityId === "string" && identityId.length > 0;
        const key = isIdentity
            ? "preferences:authchain:" + identityId
            : "preferences";

        const messageKey = isIdentity
            ? "settings_slide.confirm_clear_identity_preferences"
            : "settings_slide.confirm_clear_anonymous_preferences";

        const confirmation = i18n.getWord(messageKey);
        if (!wd.confirm(confirmation)) return;

        try {
            const storedProfile = await DBMethods.read({
                tbn: "config",
                tbk: key
            });

            if (isIdentity && storedProfile?.avatar) {
                await DBMethods.update([
                    {
                        tbn: "config",
                        tbk: key,
                        tbv: {
                            avatar: storedProfile.avatar,
                            avatarHash: storedProfile.avatarHash || null
                        }
                    }
                ]);
            } else {
                await DBMethods.delete({ tbn: "config", tbk: key });
            }

            if (
                (isIdentity && activeIdentityId === identityId) ||
                (!isIdentity && activeIdentityId === null)
            ) {
                activeProfileCleared = true;
                clearedProfileMarker = key;
                try {
                    wd.sessionStorage.setItem(
                        clearedProfileStorageKey,
                        key
                    );
                } catch {
                }

                const defaults = {
                    language: getDefaultLanguage(),
                    theme: "light",
                    preferences: Object.fromEntries(
                        profilePreferenceKeys.map(key => [key, false])
                    ),
                    avatar:
                        isIdentity && typeof storedProfile?.avatar === "string"
                            ? storedProfile.avatar
                            : null,
                    avatarHash:
                        isIdentity && typeof storedProfile?.avatarHash === "string"
                            ? storedProfile.avatarHash
                            : null,
                    commentsPublicProfile: false
                };

                activeProfile = defaults;
                profilePreferenceKeys.forEach(key => {
                    userPreferences[key] = false;
                });

                applyTheme("light", { persist: true });
                renderAllPreferenceSwitches();
                await applyProfileLanguage(defaults.language);
            }
        } catch (error) {
            console.error("[SETUP]: Could not clear preference profile", error);
            SiteAnalytics?.trackError("preferences", error).catch(() => {});
        }
    };

    if (DBMethods) {
        try {
            await activatePreferenceProfile(null);
        } catch (error) {
            console.error("[SETUP]: Could not load anonymous preferences", error);
            SiteAnalytics?.trackError("preferences", error).catch(() => {});
        }
    } else {
        profileReady = true;
        userPreferences.connNotific2 = Boolean(Policy.analyticsEnabled);
        renderAllPreferenceSwitches();
    }

    dc.addEventListener("click", evt => {
        const element = evt.target.closest(
            "#settings-slide .preference-switch"
        );

        if (!element) return;

        if (element.id === "sets-conn-notific2") {
            userPreferences.connNotific2 = !userPreferences.connNotific2;
            renderPreferenceSwitch(
                "sets-conn-notific2",
                userPreferences.connNotific2
            );

            Policy.setAnalyticsConsent(
                userPreferences.connNotific2,
                DBMethods
            )
                .then(() =>
                    SiteAnalytics?.setEnabled(userPreferences.connNotific2)
                )
                .catch(error =>
                    console.error("[SETUP]: Could not save analytics consent", error)
                );
            return;
        }

        if (
            !Object.prototype.hasOwnProperty.call(
                preferenceSwitches,
                element.id
            )
        ) {
            return;
        }

        const key = preferenceSwitches[element.id];
        userPreferences[key] = !userPreferences[key];
        activeProfile.preferences[key] = userPreferences[key];

        renderPreferenceSwitch(element.id, userPreferences[key]);

        persistActiveProfile({
            preferences: { [key]: userPreferences[key] }
        });
    });

    dc.addEventListener("click", evt => {
        const themeButton = evt.target.closest(
            "#drawer-theme-dark, #drawer-theme-light"
        );
        if (!themeButton) return;

        const theme = dc.documentElement.dataset.theme === "dark" ? "dark" : "light";
        persistActiveProfile({ theme });
    });

    dc.addEventListener("click", evt => {
        const identityButton = evt.target.closest(
            "#settings-clear-identity-preferences"
        );
        if (identityButton && activeIdentityId) {
            clearPreferenceProfile(activeIdentityId);
            return;
        }

        const anonymousButton = evt.target.closest(
            "#settings-clear-anonymous-preferences"
        );
        if (anonymousButton) {
            clearPreferenceProfile(null);
        }
    });

    const identityClearButton = dc.getElementById(
        "settings-clear-identity-preferences"
    );
    identityClearButton?.classList.toggle("d-none", !activeIdentityId);

    const authChainPreferences = globalThis.AuthChain;
    if (
        authChainPreferences &&
        typeof authChainPreferences.onAuthChange === "function"
    ) {
        authChainPreferences.onAuthChange(session => {
            const identityId =
                typeof session?.id === "string" && session.id
                    ? session.id
                    : null;

            profileSwitchQueue = profileSwitchQueue
                .then(() => activatePreferenceProfile(identityId))
                .then(async () => {
                    identityClearButton?.classList.toggle(
                        "d-none",
                        !activeIdentityId
                    );

                    if (identityId) {
                        await syncIdentityAvatar(
                            identityId,
                            typeof session?.profile?.avatar === "string"
                                ? session.profile.avatar
                                : null
                        );
                    }
                })
                .catch(error => {
                    console.error(
                        "[AUTHCHAIN]: Could not activate identity preferences",
                        error
                    );
                });
        });
    }

    if (router === "post" && postRouteContext) {
        await profileSwitchQueue;

        const {
            mod,
            CommentsManager,
            codeEnhancementsPromise
        } = postRouteContext;

        await mod.initPostRoute({
            i18n,
            lazyLoad,
            language: PolicyHandler.language,
            codeEnhancementsPromise,
            database: DBMethods,
            settings,
            CommentsManager
        });
    }

    DrawerEvents(BrowserPermissions, Notify);

    // Offline installer: its module is loaded only when the offline modal opens.
    await templatesReadyPromise;

    // The drawer buttons come from templates, so apply the permission state only after they exist.
    await BrowserPermissions.ready;
    syncDrawerPermissions(BrowserPermissions);

    // Drawer buttons: install as app (shown only when the browser offers it) and offline (shown only when not installed).
    setOfflineInstalled(userPreferences.offlineStorage === true);
    bindInstallButton();
    initFastNotes({
        database: DBMethods,
        locale: () => PolicyHandler.language,
        translate: key => i18n.getWord(key),
        permissions: BrowserPermissions
    });
    dc.getElementById("drawer-offline")?.classList.toggle("d-none", userPreferences.offlineStorage === true);

    const offlineModal = dc.getElementById("modal-offline-resources");
    if (offlineModal && DBMethods) {
        offlineModal.addEventListener(
            "show.bs.modal",
            async () => {
                const { mountOfflineInstaller } = await import(
                    "./modules/models/OfflineInstaller.mjs"
                );
                await mountOfflineInstaller({
                    settings,
                    database: DBMethods,
                    preferences: userPreferences,
                    translate: key => i18n.getWord(key)
                });
            },
            { once: true }
        );
    }

    SlideMenus();

    ColorPallet("#color-palette-container");
};

if (dc.readyState === "loading") {
    _.DOM.event(dc, "DOMContentLoaded", SetupDOMReady);
} else {
    SetupDOMReady();
}

/**
 * Binds the press-and-hold button that clears all data.
 * @param {HTMLElement} button
 * @description The binding runs only once per button.
 */
const bindClearAllButton = button => {
    if (button.dataset.clearBound) return;
    button.dataset.clearBound = "true";

    let completed = false;

    PressHoldCollorCharger(
        button,
        () => {
            button.classList.add("background-charge-danger");
        },
        () => {
            button.classList.remove("background-charge-danger");
            if (!completed) return;
            completed = false;
            Policy.refuseStoragement(true)
                .then(() => wd.location.reload())
                .catch(error =>
                    console.error("[SETUP]: clear all data failed", error)
                );
        },
        () => {
            completed = true;
        },
        100
    );
};

const clearAllButton = dc.getElementById("clear-all-data-storage");
if (clearAllButton) bindClearAllButton(clearAllButton);

new MutationObserver(() => {
    const button = dc.getElementById("clear-all-data-storage");
    if (button) bindClearAllButton(button);
}).observe(dc.body, { childList: true, subtree: true });

/**
 * Shows a random footoodle in the footer.
 * @description Does nothing when there are no footoodles in the settings.
 */
const injectFootoodle = () => {
    const list = settings.articles?.footoodles ?? [];
    if (!list.length) return;

    const item = list[Math.floor(Math.random() * list.length)];

    const title = document.getElementById("footer-fh-title");
    const content = document.getElementById("footer-fh-content");
    const image = document.getElementById("footer-fh-img");

    if (title) title.textContent = item.title;
    if (content) content.textContent = item.content;
    if (image) {
        image.style.backgroundImage = `url("/${String(item.image || "").replace(/^\/+/, "")}")`;
    }

    document.getElementById("foothead")?.classList.remove("d-none");
};

injectFootoodle();

// Share: uses the native share sheet when available, otherwise copies the link.
dc.addEventListener("click", async event => {
    if (!event.target.closest("#drawer-share")) return;

    const data = { title: document.title, url: location.href };

    try {
        if (navigator.share) {
            await navigator.share(data);
        } else {
            await navigator.clipboard?.writeText(location.href);
        }
    } catch {
        // the user cancelled the share sheet
    }
});