/**
 * @file EditorSpeech.mjs
 * @description TinyASR speech recognition setup and microphone button controls for the WYSIWYG editor.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.4.0 [development stage]
 */

import TinyASR from "../../../vendor/tinyasr/TinyASR.mjs";

/**
 * Enables the microphone button only when microphone permission is granted.
 * @param {Object} editor
 * @return {Promise<void>}
 */
export const updateMicrophoneButton = async editor => {
    const mic = editor.elements.microphone;
    if (!mic) return;

    if (editor.permissions?.ready) {
        await editor.permissions.ready;
    }

    mic.disabled = editor.permissions?.status?.microphone === "denied" ||
        Boolean(editor.speechStarting);
};

/**
 * Updates the microphone button for the active or inactive state.
 * @param {Object} editor
 * @param {boolean} active
 */
const setSpeechRecognitionUI = (editor, active) => {
    const mic = editor.elements.microphone;
    if (!mic) return;

    mic.classList.toggle("btn-outline-secondary", !active);
    mic.classList.toggle("btn-danger", active);
    mic.classList.toggle("pulse-red", active);
    mic.setAttribute("aria-pressed", String(active));
};

export const setSpeechRecognitionActive = (editor, active) => {
    editor.isRecognizing = active;
    setSpeechRecognitionUI(editor, active);
};

/**
 * Converts committed TinyASR word events into text and inserts them at the saved cursor.
 * @param {Object} editor
 * @param {Array<Object>} events
 */
const insertRecognizedEvents = (editor, events) => {
    const words = [];

    for (const event of events) {
        if (event.type !== "commit" && event.type !== "replace") continue;
        if (!Array.isArray(event.words)) continue;
        words.push(...event.words);
    }

    if (!words.length) return;

    const chunk = words.reduce((text, word, index) => {
        if (word.text === "\\n" || word.text === "\\n\\n") return text + word.text;
        return text + (index && !word.join ? " " : "") + word.text;
    }, "");

    if (!chunk.trim()) return;

    editor.elements.content.focus();
    editor.restoreSelection();

    const selection = window.getSelection();
    if (selection && selection.rangeCount) {
        const range = selection.getRangeAt(0);
        range.deleteContents();
        const node = document.createTextNode(chunk);
        range.insertNode(node);
        range.setStartAfter(node);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
    } else {
        document.execCommand("insertText", false, chunk);
    }

    editor.saveSelection();
    editor.markAsChanged();
    editor.updatePreview();
};

/**
 * Creates the TinyASR runtime directly in the admin document.
 * @param {Object} editor
 * @return {boolean} false when the required browser APIs are unavailable.
 */
export const initializeSpeechRecognition = editor => {
    if (
        typeof Worker !== "function" ||
        typeof WebAssembly !== "object" ||
        typeof AudioWorkletNode !== "function" ||
        typeof AudioContext !== "function" ||
        !navigator.mediaDevices?.getUserMedia
    ) {
        editor.recognition = null;
        return false;
    }

    editor.recognition = new TinyASR({
        onEvents: events => insertRecognizedEvents(editor, events),
        onState: state => {
            const recognition = editor.recognition;

            if (state === "recognizing") {
                setSpeechRecognitionActive(editor, true);
            } else if (state === "initializing" || state === "capturing") {
                setSpeechRecognitionUI(editor, true);
            } else if (state === "ready" || state === "error") {
                if (editor.speechStarting) {
                    setSpeechRecognitionUI(editor, true);
                } else {
                    setSpeechRecognitionActive(editor, false);
                }
            }

            if (state === "ready" && recognition) {
                editor.speechThreads = recognition.threads;
                const mic = editor.elements.microphone;
                if (mic) {
                    mic.dataset.tinyasrThreads = String(recognition.threads);
                    mic.title = `TinyASR · ${recognition.threads} thread(s)`;
                }
                console.info(`[TinyASR] Ready with ${recognition.threads} thread(s).`);
            }
        },
        onError: error => {
            if (!editor.speechStarting) {
                setSpeechRecognitionActive(editor, false);
            }
            editor.setStatus("speech_error", error.message);
        }
    });

    return true;
};

/**
 * Starts or stops TinyASR speech recognition.
 * @param {Object} editor
 */
export const toggleSpeechRecognition = async editor => {
    if (editor.speechStarting) return;

    if (!editor.recognition) {
        editor.setStatus("speech_unavailable");
        return;
    }

    const mic = editor.elements.microphone;
    editor.speechStarting = true;

    if (editor.isRecognizing) {
        if (mic) {
            mic.disabled = true;
            mic.setAttribute("aria-busy", "true");
        }

        try {
            await editor.recognition.stop();
        } catch (error) {
            editor.setStatus("speech_error", error.message);
        } finally {
            editor.speechStarting = false;
            setSpeechRecognitionActive(editor, false);
            if (mic) mic.removeAttribute("aria-busy");
            await updateMicrophoneButton(editor);
        }
        return;
    }

    editor.saveSelection();
    setSpeechRecognitionUI(editor, true);

    if (mic) {
        mic.disabled = true;
        mic.setAttribute("aria-busy", "true");
    }

    try {
        await editor.recognition.start();
    } catch (error) {
        setSpeechRecognitionActive(editor, false);
        editor.setStatus("speech_start_error", error.message);
    } finally {
        editor.speechStarting = false;
        if (!editor.isRecognizing) setSpeechRecognitionActive(editor, false);
        if (mic) mic.removeAttribute("aria-busy");
        await updateMicrophoneButton(editor);
    }
};

/**
 * Releases TinyASR resources when the editor is destroyed.
 * @param {Object} editor
 */
export const destroySpeechRecognition = editor => {
    if (!editor.recognition) return;
    editor.recognition.destroy().catch(error => {
        console.error("[WysiwygEditor]: Failed to release TinyASR:", error);
    });
    editor.recognition = null;
    setSpeechRecognitionActive(editor, false);
};
