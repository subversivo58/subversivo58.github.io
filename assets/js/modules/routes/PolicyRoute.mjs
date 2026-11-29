/**
 * @file PolicyRoute.mjs
 * @description Route handler for the policy page: printable summary, hash navigation, and cookie consent hold buttons.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

import _, { dc, wd } from "../helpers/Exporter.mjs";
import {
    ReadingTextTime,
    AnchorScrool,
    PressHoldCollorCharger
} from "../functions/Functions.mjs";
import BootstrapNative from "../vendor/bootstrap-native.mjs";

/**
 * Opens a print window with the given HTML.
 * @param {string} _html - Content to print.
 * @param {string} [_injectHeader=""] - Header to add to the print window.
 * @return {boolean}
 */
const PrinterJS = (_html, _injectHeader = "") => {
    const popup = window.open("about:blank", "PRINT", "rel=noopener");
    if (popup) {
        popup.opener = null;
        popup.location = location.origin;
        popup.document.write(`
            <!DOCTYPE html>
            <html lang="${document.documentElement.lang || "en-US"}">
            <head>
                <title>${document.title}</title>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no">
                <link type="text/css" rel="stylesheet" href="/assets/vendor/bootstrapv4/bootstrap.min.css">
                <link type="text/css" rel="stylesheet" href="/assets/css/main.css">
                ${_injectHeader}
            </head>
            <body class="markdown-body post-content">
                <h1>${document.title}</h1>
                ${_html}
                <script>
                    document.addEventListener('DOMContentLoaded', function() {
                        window.print();
                        window.close();
                    }, false);
                <\/script>
            </body>
            </html>
        `);
        popup.document.close();
        popup.focus();
    }
    return true;
};

/**
 * Initializes policy page badges, print action, anchor scrolling, and press-hold cookie consent buttons.
 * @param {Object} options
 * @param {Object} options.Policy - PolicyHandler instance.
 * @param {Object} options.i18n - Translator instance.
 */
export const initPolicyRoute = ({ Policy, i18n }) => {
    const GeneralPolicyBox = _.DOM.getById("policy-container-general");
    const DataStoragePolicyBox = _.DOM.getById("policy-container-storage");
    const TermsPolicyBox = _.DOM.getById("policy-container-terms");
    const PrivacyPolicyBox = _.DOM.getById("policy-container-privacy");

    if (
        GeneralPolicyBox &&
        !DataStoragePolicyBox &&
        TermsPolicyBox &&
        PrivacyPolicyBox
    ) {
        const PolicyHeaders = [
            `<h2>${i18n.getWord("pages.policy.privacy.heading")}</h2>`,
            `<h2>${i18n.getWord("pages.policy.terms.heading")}</h2>`,
            `<h2>${i18n.getWord("pages.policy.general.heading")}</h2>`
        ];
        const boxes = [PrivacyPolicyBox, TermsPolicyBox, GeneralPolicyBox];
        const AllPolicyContentHTML = boxes
            .map((elm, idx) => PolicyHeaders[idx] + elm.innerHTML)
            .join("");

        if (!GeneralPolicyBox.querySelector(".printable-launcher")) {
            const generalText = GeneralPolicyBox.textContent || "";
            GeneralPolicyBox.insertAdjacentHTML(
                "afterbegin",
                `
                <div class="col-12 my-2 px-0">
                    <span class="badge badge-light border-def contrast" title="${i18n.getWord("pages.policy.badges.reading_title")}">${_.replacePlaceholders(i18n.getWord("blog.read_time"), { minutes: ReadingTextTime(generalText).time })}</span>
                    <span class="badge badge-dark" title="${i18n.getWord("pages.policy.badges.version_title")}">${_.replacePlaceholders(i18n.getWord("pages.policy.badges.version"), { version: "1.0.0" })}</span>
                    <span class="badge badge-light border-def contrast mt-1 cp printable-launcher" title="${i18n.getWord("pages.policy.badges.print_title")}">${i18n.getWord("pages.policy.badges.print")}</span>
                </div>`
            );
        }

        const printBtn = GeneralPolicyBox.querySelector(".printable-launcher");
        if (printBtn) {
            printBtn.addEventListener(
                "click",
                () => {
                    PrinterJS(AllPolicyContentHTML);
                },
                false
            );
        }

        const targetHash = location.hash.slice(1);
        if (
            location.hash !== "" &&
            [
                "policy-general",
                "policy-terms",
                "policy-privacy",
                "cookie-agree"
            ].includes(targetHash)
        ) {
            let target = null;
            switch (targetHash) {
                case "policy-privacy":
                    target = _.DOM.getById("policy-container-privacy");
                    break;
                case "policy-terms":
                    target = _.DOM.getById("policy-container-terms");
                    break;
                case "policy-general":
                    target = _.DOM.getById("policy-container-general");
                    break;
                case "cookie-agree":
                    target = _.DOM.getById("policy-cookie-agree");
                    break;
            }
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
    } else {
        console.error("[POLICY]: policy containers not found");
    }

    const AcceptCookiesBtn = _.DOM.getById("yes-cookies-accept");
    if (!AcceptCookiesBtn) return;

    /**
     * Changes the cookie button so it opens the disable-cookies modal.
     */
    const GoToDisable = () => {
        AcceptCookiesBtn.innerHTML =
            i18n.dictionary().pages.policy.cookies.disable;
        AcceptCookiesBtn.setAttribute("data-toggle", "modal");
        AcceptCookiesBtn.setAttribute("data-target", "#modal-clear-metadata");

        _.DOM.waitEl(dc, "#modal-clear-metadata", list => {
            if (list[0]) {
                BootstrapNative.initCallback(AcceptCookiesBtn.parentElement);
            }
        });

        /**
         * Removes the modal attributes from the cookie button.
         */
        const RemoveAttr = () => {
            AcceptCookiesBtn.removeAttribute("data-toggle");
            AcceptCookiesBtn.removeAttribute("data-target");
        };

        [...dc.querySelectorAll("[data-charge-type]")].forEach(btn => {
            let finish;

            PressHoldCollorCharger(
                btn,
                () => {
                    btn.classList.add(btn.dataset.chargeType);
                },
                () => {
                    btn.classList.remove(btn.dataset.chargeType);
                    if (!finish) return;

                    if (btn.id === "clear-all-data-storage") {
                        Policy.refuseStoragement(true)
                            .then(() => {
                                RemoveAttr();
                                wd.location.reload(true);
                            })
                            .catch(error => {
                                console.error(
                                    "[POLICY]: could not clear the data storage",
                                    error
                                );
                            });
                    } else if (btn.id === "refuse-cookie-storage") {
                        Policy.refuseStoragement()
                            .then(() => {
                                RemoveAttr();
                                wd.location.reload(true);
                            })
                            .catch(error => {
                                console.error(
                                    "[POLICY]: could not disable cookies",
                                    error
                                );
                            });
                    }
                },
                () => {
                    finish = true;
                },
                100
            );
        });
    };

    if (Policy.permission === "authorized") {
        GoToDisable();
    } else {
        PressHoldCollorCharger(
            AcceptCookiesBtn,
            () => {
                AcceptCookiesBtn.classList.add("background-charge-success");
            },
            () => {
                AcceptCookiesBtn.classList.remove("background-charge-success");
            },
            () => {
                Policy.acceptStoragement()
                    .then(() => {
                        AcceptCookiesBtn.classList.remove(
                            "background-charge-success"
                        );
                        GoToDisable();
                    })
                    .catch(error => {
                        console.error(
                            "[POLICY]: could not enable cookies",
                            error
                        );
                    });
            },
            100
        );
    }
};
