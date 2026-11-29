/**
 * @file EditorSpeech.mjs
 * @description Speech recognition setup and microphone button controls for the WYSIWYG editor.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */

/**
 * Enables the microphone button only when microphone permission is granted.
 * @param {Object} editor
 * @return {Promise<void>}
 */
export const updateMicrophoneButton = async editor => {
    if (!editor.elements.microphone || !editor.permissions) return
    await editor.permissions.ready
    editor.elements.microphone.disabled = editor.permissions.status.microphone !== 'granted'
}

/**
 * Updates the microphone button for the active or inactive state.
 * @param {Object} editor
 * @param {boolean} active
 */
export const setSpeechRecognitionActive = (editor, active) => {
    editor.isRecognizing = active
    const mic = editor.elements.microphone
    if (!mic) return
    mic.classList.toggle('btn-outline-secondary', !active)
    mic.classList.toggle('btn-danger', active)
    mic.classList.toggle('pulse-red', active)
}

/**
 * Creates the speech recognition object when the browser supports it.
 * @param {Object} editor
 * @return {boolean} false when speech recognition is unavailable.
 */
export const initializeSpeechRecognition = editor => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
        editor.recognition = null
        return false
    }

    editor.recognition = new SpeechRecognition()
    editor.recognition.lang = document.documentElement.lang || 'pt-BR'
    editor.recognition.continuous = true
    editor.recognition.interimResults = false
    editor.recognition.maxAlternatives = 1

    editor.recognition.onresult = event => {
        let chunk = ''
        for (let i = event.resultIndex; i < event.results.length; i++) {
            if (event.results[i].isFinal) {
                chunk += event.results[i][0].transcript + ' '
            }
        }
        if (chunk.trim()) {
            editor.elements.content.focus()
            editor.restoreSelection()
            document.execCommand('insertText', false, chunk)
            editor.saveSelection()
            editor.markAsChanged()
            editor.updatePreview()
        }
    }

    editor.recognition.onstart = () => setSpeechRecognitionActive(editor, true)
    editor.recognition.onend = () => setSpeechRecognitionActive(editor, false)
    editor.recognition.onerror = event => {
        setSpeechRecognitionActive(editor, false)
        editor.setStatus('speech_error', event.error)
    }

    return true
}

/**
 * Starts or stops speech recognition. Shows a status message when unavailable.
 * @param {Object} editor
 */
export const toggleSpeechRecognition = editor => {
    if (!editor.recognition) {
        editor.setStatus('speech_unavailable')
        return
    }
    if (editor.isRecognizing) {
        try {
            editor.recognition.abort()
        } finally {
            setSpeechRecognitionActive(editor, false)
        }
        return
    }
    editor.saveSelection()
    setSpeechRecognitionActive(editor, true)
    try {
        editor.recognition.start()
    } catch (error) {
        setSpeechRecognitionActive(editor, false)
        editor.setStatus('speech_start_error', error.message)
    }
}
