/**
 * @file FeedbackForms.mjs
 * @description Handles drawer feedback rating, validation, reset and form submission states.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

import { dc } from "../helpers/Exporter.mjs";
import Toaster from "./Toaster.mjs";

const FORM_STATUS = {
    "bugs-report-form": {
        ok: "drawer.bug_report.sent",
        fail: "drawer.bug_report.failed"
    },
    "feedback-form": {
        ok: "drawer.feedback.notific.success.message",
        fail: "drawer.feedback.notific.error.message"
    },
    "fasts-notes-form": {
        ok: "drawer.notes_form.sent",
        fail: "drawer.notes_form.failed"
    }
};

/**
 * Form ids with a submission in progress. Prevents duplicate sends from repeated taps on Save.
 * @type {Set<string>}
 */
const submitting = new Set();

/**
 * Paints the feedback stars up to the given value.
 * @param {number} value
 */
const paintRating = value => {
    dc.querySelectorAll("#drawer-feedback-block .star-rating").forEach(star => {
        star.textContent = Number(star.dataset.starValue) <= value ? "★" : "☆";
    });
};

/**
 * Sets the value of the feedback rating field. A falsy value clears it.
 * @param {number|null} value
 */
const setRating = value => {
    const input = dc.getElementById("feedback-rating");
    if (!input) return;

    if (value) {
        input.value = String(value);
        input.disabled = false;
    } else {
        input.value = "";
        input.disabled = true;
    }

    paintRating(value || 0);
};

/**
 * Shows a custom validation message on a field. The message is cleared only when the user edits the field,
 * so it stays visible. Does nothing when the field is missing from the template.
 * @param {HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement|null|undefined} field
 * @param {string} message
 */
const flagField = (field, message) => {
    if (!field) return;
    field.setCustomValidity(message);
    field.reportValidity();
    field.addEventListener(
        "input",
        () => field.setCustomValidity(""),
        { once: true }
    );
};

/**
 * Registers delegated listeners for drawer feedback rating stars, reset, and submission.
 * @param {Object} options
 * @param {Object} options.i18n - Translator instance providing transcript().
 */
export const initFeedbackForms = ({ i18n }) => {
    dc.addEventListener("click", event => {
        const star = event.target.closest("#drawer-feedback-block .star-rating");
        if (!star) return;

        const value = Number(star.dataset.starValue);
        const input = dc.getElementById("feedback-rating");
        const current = input && !input.disabled ? Number(input.value) : 0;

        setRating(current === value ? 0 : value);
    });

    dc.addEventListener("reset", event => {
        if (event.target && event.target.id === "feedback-form") {
            setRating(0);
        }
    });

    dc.addEventListener("submit", async event => {
        const form = event.target;
        const keys = FORM_STATUS[form?.id];

        if (!keys) return;

        event.preventDefault();

        // Ignore repeated taps while this form is already being sent.
        if (submitting.has(form.id)) return;

        const status = dc.getElementById(`${form.id}-status`);

        /**
         * Shows a translated status message with a CSS class.
         * @param {string} key - i18n key of the message.
         * @param {string} cls - CSS class to apply.
         */
        const showStatus = (key, cls) => {
            if (!status) return;
            status.className = `small mt-2 mb-0 i18n ${cls}`;
            status.setAttribute("data-i18n-html", key);
            status.removeAttribute("translated");
            status.hidden = false;
            i18n.transcript();
        };

        if (
            form.id === "feedback-form" ||
            form.id === "bugs-report-form"
        ) {
            const messageField = form.elements.namedItem("message");
            const message = messageField?.value.trim() || "";

            if (form.id === "feedback-form") {
                const ratingField = form.elements.namedItem("rating");
                const rating = Number(ratingField?.value);

                if (
                    !Number.isInteger(rating) ||
                    rating < 1 ||
                    rating > 5
                ) {
                    flagField(messageField, "Selecione uma avaliação de 1 a 5 estrelas.");
                    return;
                }

                if (message.length < 1 || message.length > 500) {
                    flagField(messageField, "A mensagem deve conter entre 1 e 500 caracteres.");
                    return;
                }
            }

            if (form.id === "bugs-report-form") {
                const typeField = form.elements.namedItem("type");
                const allowedTypes = [
                    "custom",
                    "css",
                    "javascript",
                    "language",
                    "plugin",
                    "server"
                ];

                if (!allowedTypes.includes(typeField?.value)) {
                    flagField(typeField, "Selecione um tipo de erro válido.");
                    return;
                }

                if (message.length < 1 || message.length > 280) {
                    flagField(messageField, "A descrição deve conter entre 1 e 280 caracteres.");
                    return;
                }
            }
        }

        // Lock the form and its submit controls until the request finishes or fails.
        const controls = [
            ...form.querySelectorAll('button:not([type]), button[type="submit"], input[type="submit"]')
        ];
        const previouslyDisabled = controls.map(control => control.disabled);
        submitting.add(form.id);
        controls.forEach(control => {
            control.disabled = true;
        });
        form.setAttribute("aria-busy", "true");

        try {
            const response = await fetch(form.action, {
                method: "POST",
                body: new FormData(form)
            });

            if (!response.ok) throw new Error(`HTTP ${response.status}`);

            form.reset();
            if (form.id === "feedback-form") setRating(0);
            if (form.id === "fasts-notes-form") {
                showStatus(keys.ok, "text-success");
            } else {
                Toaster.success(i18n.getWord(keys.ok));
            }
        } catch (error) {
            console.error("[FORM]:", error);
            if (form.id === "fasts-notes-form") {
                showStatus(keys.fail, "text-danger");
            } else {
                Toaster.error(i18n.getWord(keys.fail));
            }
        } finally {
            controls.forEach((control, index) => {
                control.disabled = previouslyDisabled[index];
            });
            form.removeAttribute("aria-busy");
            submitting.delete(form.id);
        }
    });
};
