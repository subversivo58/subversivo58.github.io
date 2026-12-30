/**
 * @file EditorSpeech.mjs
 * @description TinyASR speech recognition setup and microphone button controls for the WYSIWYG editor.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.3.0 [development stage]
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
 * Converts committed TinyASR word events into text and inserts them at the saved cursor.
 * @param {Object} editor
 * @param {Array<Object>} events
 */
const insertRecognizedEvents = (editor, events) => {
    const words = []

    for (const event of events) {
        if (event.type !== 'commit' && event.type !== 'replace') continue
        if (!Array.isArray(event.words)) continue
        words.push(...event.words)
    }

    if (!words.length) return

    const chunk = words.reduce((text, word, index) => {
        if (word.text === '\n' || word.text === '\n\n') return text + word.text
        return text + (index && !word.join ? ' ' : '') + word.text
    }, '')

    if (!chunk.trim()) return

    editor.elements.content.focus()
    editor.restoreSelection()

    const selection = window.getSelection()
    if (selection && selection.rangeCount) {
        const range = selection.getRangeAt(0)
        range.deleteContents()
        const node = document.createTextNode(chunk)
        range.insertNode(node)
        range.setStartAfter(node)
        range.collapse(true)
        selection.removeAllRanges()
        selection.addRange(range)
    } else {
        document.execCommand('insertText', false, chunk)
    }

    editor.saveSelection()
    editor.markAsChanged()
    editor.updatePreview()
}

/**
 * Creates a BroadcastChannel bridge to the isolated TinyASR window.
 * @param {Object} editor
 * @return {Object}
 */
const createSpeechBridge = editor => {
    let channel = null
    let popup = null
    let pending = new Map()
    let requestId = 0

    const waitFor = (type, timeout = 120000) => {
        const id = ++requestId
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                pending.delete(id)
                reject(new Error('TinyASR window did not respond in time.'))
            }, timeout)
            pending.set(id, {
                type,
                resolve: value => {
                    clearTimeout(timer)
                    resolve(value)
                },
                reject: error => {
                    clearTimeout(timer)
                    reject(error)
                }
            })
        })
    }

    const handleMessage = event => {
        const message = event.data || {}

        if (message.type === 'events') {
            insertRecognizedEvents(editor, message.events || [])
            return
        }

        if (message.type === 'state') {
            if (message.state === 'capturing' || message.state === 'recognizing') {
                setSpeechRecognitionActive(editor, true)
            } else if (message.state === 'ready' || message.state === 'error') {
                setSpeechRecognitionActive(editor, false)
            }
            return
        }

        if (message.type === 'closed') {
            for (const item of pending.values()) {
                item.reject(new Error('TinyASR window was closed.'))
            }
            pending.clear()
            channel?.close()
            channel = null
            popup = null
            setSpeechRecognitionActive(editor, false)
            return
        }

        if (message.type === 'error') {
            setSpeechRecognitionActive(editor, false)
            editor.setStatus('speech_error', message.message || 'TinyASR failed.')
        }

        for (const [id, item] of pending) {
            if (item.type !== message.type) continue
            pending.delete(id)
            if (message.type === 'error') {
                item.reject(new Error(message.message || 'TinyASR failed.'))
            } else {
                item.resolve(message)
            }
            break
        }
    }

    const openWindow = () => {
        if (channel) return Promise.resolve()

        channel?.close()
        channel = null
        popup = null

        const id = typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`

        channel = new BroadcastChannel(`tinyasr-${id}`)
        channel.addEventListener('message', handleMessage)
        const ready = waitFor('ready', 20000)

        popup = window.open(
            `/tinyasr.html?channel=${encodeURIComponent(id)}`,
            'tinyasr-recognition',
            'popup,width=420,height=260'
        )

        if (!popup) {
            const error = new Error('The browser blocked the TinyASR window.')
            for (const [id, item] of pending) {
                if (item.type !== 'ready') continue
                pending.delete(id)
                item.reject(error)
                break
            }
            channel.close()
            channel = null
        }

        return ready
    }

    return {
        async start() {
            await openWindow()
            const started = waitFor('started')
            channel.postMessage({ type: 'start' })
            await started
        },

        async stop() {
            if (!channel) {
                setSpeechRecognitionActive(editor, false)
                return
            }
            const stopped = waitFor('stopped', 30000)
            channel.postMessage({ type: 'stop' })
            await stopped
            setSpeechRecognitionActive(editor, false)
        },

        async destroy() {
            if (channel) {
                try {
                    const stopped = waitFor('stopped', 10000)
                    channel.postMessage({ type: 'stop' })
                    await stopped
                    channel.postMessage({ type: 'close' })
                } catch {
                    // The isolated window may already have closed.
                }
            }
            channel?.close()
            channel = null
            popup = null
            for (const item of pending.values()) {
                item.reject(new Error('TinyASR bridge was destroyed.'))
            }
            pending.clear()
        }
    }
}

/**
 * Creates the TinyASR integration bridge.
 * @param {Object} editor
 * @return {boolean} false when the required browser APIs are unavailable.
 */
export const initializeSpeechRecognition = editor => {
    if (
        typeof Worker !== 'function' ||
        typeof WebAssembly !== 'object' ||
        typeof AudioWorkletNode !== 'function' ||
        typeof AudioContext !== 'function' ||
        typeof BroadcastChannel !== 'function' ||
        !navigator.mediaDevices?.getUserMedia
    ) {
        editor.recognition = null
        return false
    }

    editor.recognition = createSpeechBridge(editor)
    return true
}

/**
 * Starts or stops TinyASR speech recognition.
 * @param {Object} editor
 */
export const toggleSpeechRecognition = async editor => {
    if (!editor.recognition) {
        editor.setStatus('speech_unavailable')
        return
    }

    if (editor.isRecognizing) {
        try {
            await editor.recognition.stop()
        } catch (error) {
            editor.setStatus('speech_error', error.message)
        } finally {
            setSpeechRecognitionActive(editor, false)
        }
        return
    }

    editor.saveSelection()

    try {
        await editor.recognition.start()
    } catch (error) {
        setSpeechRecognitionActive(editor, false)
        editor.setStatus('speech_start_error', error.message)
    }
}

/**
 * Releases TinyASR resources when the editor is destroyed.
 * @param {Object} editor
 */
export const destroySpeechRecognition = editor => {
    if (!editor.recognition) return
    editor.recognition.destroy().catch(error => {
        console.error('[WysiwygEditor]: Failed to release TinyASR:', error)
    })
    editor.recognition = null
    setSpeechRecognitionActive(editor, false)
}
