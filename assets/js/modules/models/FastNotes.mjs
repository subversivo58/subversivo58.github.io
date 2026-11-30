/**
 * @file FastNotes.mjs
 * @description Quick notes modal controller. Provides a rich inline editor supporting multiple voice recordings and compressed images at the cursor position, and renders/plays/deletes saved notes from IndexedDB.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

/**
 * Maximum length of one audio note, in milliseconds.
 * @type {number}
 */
const MAX_RECORDING_MS = 120000;

/**
 * Target bitrate for voice notes (8 kbps mono Opus ≈ 1 KB/s).
 * @type {number}
 */
const LOW_AUDIO_BITRATE = 8000;

/**
 * Maximum length of one video note, in milliseconds.
 * @type {number}
 */
const MAX_VIDEO_RECORDING_MS = 60000;

/**
 * Target video bitrate for note clips (140 kbps ≈ 17.5 KB/s).
 * @type {number}
 */
const LOW_VIDEO_BITRATE = 140000;

/**
 * Target audio bitrate inside video notes (12 kbps mono Opus ≈ 1.5 KB/s).
 * @type {number}
 */
const LOW_VIDEO_AUDIO_BITRATE = 12000;

/**
 * IndexedDB store and key used to persist notes.
 * @type {{store: string, key: string}}
 */
const NOTES_STORAGE = {
    store: "config",
    key: "notes"
};

/**
 * Audio formats tried, in order of preference.
 * @type {string[]}
 */
const MIME_TYPES = [
    "audio/webm;codecs=opus",
    "audio/ogg;codecs=opus",
    "audio/webm",
    "audio/mp4"
];

/**
 * Video+audio formats tried in order of strongest compression first.
 * @type {string[]}
 */
const VIDEO_MIME_TYPES = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm;codecs=h264,opus",
    "video/webm",
    "video/mp4"
];

/**
 * Formats a number of seconds as m:ss.
 * @param {number} seconds - Duration in seconds.
 * @return {string}
 */
const formatDuration = seconds => {
    const safe = Math.max(0, Math.floor(Number(seconds) || 0));
    const minutes = Math.floor(safe / 60);
    const rest = String(safe % 60).padStart(2, "0");
    return `${minutes}:${rest}`;
};

/**
 * Formats a byte count into a compact human-readable label.
 * @param {number} bytes
 * @return {string}
 */
const formatBytes = bytes => {
    const size = Number(bytes) || 0;
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
};

/**
 * Formats an ISO timestamp using the active site locale.
 * @param {string} isoString
 * @param {string} locale
 * @return {string}
 */
const formatDate = (isoString, locale) => {
    if (!isoString) return "";
    const parsed = new Date(isoString);
    if (Number.isNaN(parsed.getTime())) return String(isoString);

    try {
        return new Intl.DateTimeFormat(locale || "en-US", {
            dateStyle: "short",
            timeStyle: "short"
        }).format(parsed);
    } catch {
        return parsed.toLocaleString();
    }
};

/**
 * Chooses the first audio format the browser can record.
 * @return {string} MIME type, or an empty string to let the browser choose.
 */
const pickMimeType = () =>
    MIME_TYPES.find(type => window.MediaRecorder?.isTypeSupported?.(type)) || "";

/**
 * Chooses the first video+audio format the browser can record.
 * @return {string} MIME type, or an empty string to let the browser choose.
 */
const pickVideoMimeType = () =>
    VIDEO_MIME_TYPES.find(type => window.MediaRecorder?.isTypeSupported?.(type)) || "";

/**
 * Reports whether the device screen is currently in landscape orientation.
 * @return {boolean}
 */
const isLandscapeNow = () => {
    if (window.matchMedia) return window.matchMedia("(orientation: landscape)").matches;
    return window.innerWidth > window.innerHeight;
};

/**
 * Stops every track of a MediaStream, releasing the camera or microphone.
 * @param {MediaStream|null} stream
 * @return {void}
 */
const stopStreamTracks = stream => {
    if (!stream || typeof stream.getTracks !== "function") return;
    stream.getTracks().forEach(track => track.stop());
};

/**
 * Allowed structural/formatting tags kept when serializing or rendering rich note bodies.
 * @type {Set<string>}
 */
const SAFE_RICH_TAGS = new Set([
    "DIV",
    "P",
    "BR",
    "SPAN",
    "B",
    "STRONG",
    "I",
    "EM",
    "U",
    "S",
    "UL",
    "OL",
    "LI",
    "BLOCKQUOTE"
]);

/**
 * Generates a compact unique identifier for inline media widgets.
 * @return {string}
 */
const createMediaId = () =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `m-${crypto.randomUUID().slice(0, 8)}`
        : `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/**
 * Checks whether a picked file is an image via MIME type or extension fallback.
 * @param {File} file
 * @return {boolean}
 */
const isImageFile = file => {
    if (!file) return false;
    return file.type
        ? file.type.startsWith("image/")
        : /\.(jpe?g|png|webp|gif|svg|avif|bmp|heic|heif)$/i.test(file.name || "");
};

/**
 * Compresses and resizes an image attachment into a compact WebP File when possible.
 * @param {File} file
 * @return {Promise<File>}
 */
const optimizeNoteImage = async file => {
    try {
        const { ImageProcessor } = await import("../lib/ImageProcessor.mjs");
        const processor = new ImageProcessor({
            maxLandscapeWidth: 960,
            maxPortraitHeight: 720,
            maxSquareSize: 640,
            quality: 0.65
        });
        const processed = await processor.optimize(file);
        if (processed instanceof File) return processed;
        if (processed instanceof Blob && processed.size > 0) {
            return new File([processed], file.name || "note-image", {
                type: processed.type || file.type || "image/webp",
                lastModified: file.lastModified || Date.now()
            });
        }
    } catch (error) {
        console.warn("[FastNotes]: Falling back to original image attachment.", error);
    }
    return file;
};

/**
 * Returns the shared AudioContext constructor when available.
 * @return {typeof AudioContext|null}
 */
const getAudioContextClass = () =>
    window.AudioContext || window.webkitAudioContext || null;

/**
 * Requests a mono speech microphone stream with fallback to default audio constraints.
 * @return {Promise<MediaStream>}
 */
const requestVoiceStream = async () => {
    try {
        return await navigator.mediaDevices.getUserMedia({
            audio: {
                channelCount: 1,
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true
            }
        });
    } catch {
        return navigator.mediaDevices.getUserMedia({ audio: true });
    }
};

/**
 * Creates a low-bitrate MediaRecorder instance, falling back if the browser rejects bitrate hints.
 * @param {MediaStream} stream
 * @param {string} mimeType
 * @return {MediaRecorder}
 */
const createLowBitrateRecorder = (stream, mimeType) => {
    const options = {
        audioBitsPerSecond: LOW_AUDIO_BITRATE,
        bitsPerSecond: LOW_AUDIO_BITRATE
    };
    if (mimeType) {
        options.mimeType = mimeType;
    }

    try {
        return new MediaRecorder(stream, options);
    } catch {
        return new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    }
};

/**
 * Requests a compact 360p/15fps camera + mono speech microphone stream with graceful fallbacks.
 * @return {Promise<MediaStream>}
 */
const requestVideoStream = async (facingMode = "environment") => {
    const audio = {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
    };

    try {
        return await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: { ideal: facingMode },
                width: { ideal: 640, max: 640 },
                height: { ideal: 360, max: 480 },
                frameRate: { ideal: 15, max: 20 }
            },
            audio
        });
    } catch {
        try {
            return await navigator.mediaDevices.getUserMedia({
                video: { facingMode: { ideal: facingMode }, width: { ideal: 640 }, height: { ideal: 360 } },
                audio: true
            });
        } catch {
            return navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        }
    }
};

/**
 * Requests a video-only camera stream for the requested facing mode or next available video device.
 * @param {"user"|"environment"} facingMode
 * @param {string} [excludeDeviceId=""]
 * @return {Promise<MediaStream>}
 */
const requestCameraOnlyStream = async (facingMode, excludeDeviceId = "") => {
    const baseVideo = {
        width: { ideal: 640, max: 640 },
        height: { ideal: 360, max: 480 },
        frameRate: { ideal: 15, max: 20 }
    };

    try {
        return await navigator.mediaDevices.getUserMedia({
            video: { ...baseVideo, facingMode: { exact: facingMode } },
            audio: false
        });
    } catch {
        try {
            const devices = (await navigator.mediaDevices.enumerateDevices?.()) || [];
            const cams = devices.filter(d => d.kind === "videoinput");
            const nextCam = cams.find(d => d.deviceId && d.deviceId !== excludeDeviceId);
            if (nextCam) {
                return await navigator.mediaDevices.getUserMedia({
                    video: { ...baseVideo, deviceId: { exact: nextCam.deviceId } },
                    audio: false
                });
            }
        } catch {
            // Fall through to ideal facingMode constraint
        }

        try {
            return await navigator.mediaDevices.getUserMedia({
                video: { ...baseVideo, facingMode: { ideal: facingMode } },
                audio: false
            });
        } catch {
            return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
    }
};

/**
 * Waits briefly until a preview <video> element reports positive frame dimensions.
 * @param {HTMLVideoElement|null} videoEl
 * @return {Promise<{width: number, height: number}>}
 */
const waitForVideoDimensions = videoEl =>
    new Promise(resolve => {
        if (!videoEl) {
            resolve({ width: 640, height: 360 });
            return;
        }
        if (videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
            resolve({ width: videoEl.videoWidth, height: videoEl.videoHeight });
            return;
        }
        if (typeof HTMLCanvasElement === "undefined") {
            resolve({ width: 640, height: 360 });
            return;
        }

        let settled = false;
        const finish = () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            videoEl.removeEventListener?.("loadedmetadata", finish);
            resolve({
                width: videoEl.videoWidth || 640,
                height: videoEl.videoHeight || 360
            });
        };

        const timer = setTimeout(finish, 350);
        videoEl.addEventListener?.("loadedmetadata", finish);
    });

/**
 * Creates a heavily compressed video+audio MediaRecorder instance with safe bitrate fallbacks.
 * @param {MediaStream} stream
 * @param {string} mimeType
 * @return {MediaRecorder}
 */
const createLowBitrateVideoRecorder = (stream, mimeType) => {
    const base = mimeType ? { mimeType } : {};
    const attempts = [
        {
            ...base,
            videoBitsPerSecond: LOW_VIDEO_BITRATE,
            audioBitsPerSecond: LOW_VIDEO_AUDIO_BITRATE
        },
        {
            ...base,
            bitsPerSecond: LOW_VIDEO_BITRATE + LOW_VIDEO_AUDIO_BITRATE
        },
        ...(mimeType ? [{ mimeType }] : [])
    ];

    for (const options of attempts) {
        try {
            return new MediaRecorder(stream, options);
        } catch {
            // Try next supported MediaRecorder option set
        }
    }

    return new MediaRecorder(stream);
};

/**
 * Updates progress bar value and visual fill percentage.
 * @param {HTMLInputElement|null} progressEl
 * @param {number} ratio - Normalized progress between 0 and 1.
 * @return {void}
 */
const updateProgressBar = (progressEl, ratio) => {
    if (!progressEl) return;
    const clamped = Math.max(0, Math.min(1, Number(ratio) || 0));
    progressEl.value = String(Math.round(clamped * 1000));
    progressEl.style.setProperty("--nf-progress", `${(clamped * 100).toFixed(2)}%`);
};

/**
 * Updates play/pause button icon and accessible label.
 * @param {HTMLButtonElement|null} buttonEl
 * @param {boolean} playing
 * @return {void}
 */
const updatePlayButton = (buttonEl, playing) => {
    if (!buttonEl) return;
    buttonEl.textContent = playing ? "⏸" : "▶";
    buttonEl.setAttribute("aria-label", playing ? "Pause audio" : "Play audio");
};

/**
 * Creates a reusable audio playback controller with seekable progress bar and Web Audio API fallback.
 * @param {Object} config
 * @param {HTMLButtonElement|null} config.playButton
 * @param {HTMLInputElement|null} config.progressInput
 * @param {HTMLElement|null} config.timeLabel
 * @param {HTMLAudioElement|null} [config.audioElement=null]
 * @param {Function} [config.onBeforePlay] - Callback invoked before playback starts (e.g. to pause sibling players).
 * @return {Object} Controller API.
 */
const createAudioController = ({
    playButton,
    progressInput,
    timeLabel,
    audioElement = null,
    onBeforePlay = null
}) => {
    let sourceBlob = null;
    let objectUrl = null;
    let fallbackDuration = 0;
    let audioEl = null;
    let playRaf = null;

    let fallbackCtx = null;
    let fallbackBuffer = null;
    let fallbackSource = null;
    let fallbackPlaying = false;
    let fallbackOffset = 0;
    let fallbackStartTime = 0;

    const getTotalDuration = () => {
        if (audioEl && Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
            return audioEl.duration;
        }
        if (fallbackBuffer && fallbackBuffer.duration > 0) {
            return fallbackBuffer.duration;
        }
        return Math.max(0, fallbackDuration);
    };

    const renderTime = (currentSeconds, showCurrent = false) => {
        if (!timeLabel) return;
        const total = getTotalDuration();
        const totalLabel = total > 0 ? formatDuration(total) : "--:--";
        timeLabel.textContent = showCurrent
            ? `${formatDuration(currentSeconds)} / ${totalLabel}`
            : totalLabel;
    };

    const stopLoop = () => {
        if (playRaf) {
            cancelAnimationFrame(playRaf);
            playRaf = null;
        }
    };

    const stopFallback = (resetOffset = false) => {
        if (fallbackSource) {
            try {
                fallbackSource.onended = null;
                fallbackSource.stop();
                fallbackSource.disconnect();
            } catch {
                // ignore already-stopped buffer source
            }
            fallbackSource = null;
        }
        if (fallbackPlaying && fallbackCtx) {
            fallbackOffset += Math.max(0, fallbackCtx.currentTime - fallbackStartTime);
        }
        fallbackPlaying = false;
        if (resetOffset) fallbackOffset = 0;
    };

    const disposeFallback = () => {
        stopFallback(true);
        fallbackBuffer = null;
        if (fallbackCtx) {
            fallbackCtx.close().catch(() => {});
            fallbackCtx = null;
        }
    };

    const tick = () => {
        const total = getTotalDuration();

        if (fallbackPlaying && fallbackCtx) {
            const elapsed = fallbackOffset + Math.max(0, fallbackCtx.currentTime - fallbackStartTime);
            updateProgressBar(progressInput, total > 0 ? elapsed / total : 0);
            renderTime(elapsed, true);
            playRaf = requestAnimationFrame(tick);
            return;
        }

        if (audioEl && !audioEl.paused && !audioEl.ended) {
            const current = audioEl.currentTime || 0;
            updateProgressBar(progressInput, total > 0 ? current / total : 0);
            renderTime(current, true);
            playRaf = requestAnimationFrame(tick);
            return;
        }

        stopLoop();
    };

    const ensureAudioEl = () => {
        if (audioEl) return audioEl;

        const target = audioElement || new Audio();
        target.preload = "auto";
        target.muted = false;
        target.volume = 1;

        target.addEventListener("loadedmetadata", () => {
            renderTime(target.currentTime || 0, !target.paused && target.currentTime > 0);
        });

        target.addEventListener("play", () => {
            updatePlayButton(playButton, true);
            stopLoop();
            playRaf = requestAnimationFrame(tick);
        });

        target.addEventListener("pause", () => {
            stopLoop();
            updatePlayButton(playButton, false);
            if (!target.ended) {
                const total = getTotalDuration();
                const current = target.currentTime || 0;
                updateProgressBar(progressInput, total > 0 ? current / total : 0);
                renderTime(current, current > 0);
            }
        });

        target.addEventListener("ended", () => {
            stopLoop();
            updatePlayButton(playButton, false);
            updateProgressBar(progressInput, 0);
            renderTime(0, false);
        });

        audioEl = target;
        return audioEl;
    };

    const playFallback = async () => {
        const AudioCtx = getAudioContextClass();
        if (!AudioCtx || !sourceBlob) {
            throw new Error("Audio playback is not supported in this browser.");
        }

        if (!fallbackCtx) fallbackCtx = new AudioCtx();
        if (fallbackCtx.state === "suspended") await fallbackCtx.resume();
        if (!fallbackBuffer) {
            const raw = await sourceBlob.arrayBuffer();
            fallbackBuffer = await fallbackCtx.decodeAudioData(raw.slice(0));
            if (!fallbackDuration && fallbackBuffer.duration > 0) {
                fallbackDuration = fallbackBuffer.duration;
            }
        }

        const total = fallbackBuffer.duration || getTotalDuration();
        if (fallbackOffset >= total) fallbackOffset = 0;

        const source = fallbackCtx.createBufferSource();
        source.buffer = fallbackBuffer;
        source.connect(fallbackCtx.destination);
        fallbackSource = source;
        fallbackStartTime = fallbackCtx.currentTime;
        fallbackPlaying = true;

        source.onended = () => {
            if (fallbackSource !== source) return;
            fallbackSource = null;
            fallbackPlaying = false;
            fallbackOffset = 0;
            stopLoop();
            updatePlayButton(playButton, false);
            updateProgressBar(progressInput, 0);
            renderTime(0, false);
        };

        updatePlayButton(playButton, true);
        source.start(0, fallbackOffset);
        stopLoop();
        playRaf = requestAnimationFrame(tick);
    };

    const pause = () => {
        stopLoop();
        if (audioEl && !audioEl.paused) audioEl.pause();
        if (fallbackPlaying) stopFallback(false);
        updatePlayButton(playButton, false);
    };

    const clear = () => {
        stopLoop();
        disposeFallback();

        if (audioEl) {
            audioEl.pause();
            audioEl.removeAttribute("src");
            audioEl.load?.();
        }
        if (objectUrl) {
            URL.revokeObjectURL(objectUrl);
            objectUrl = null;
        }
        sourceBlob = null;
        fallbackDuration = 0;
        updatePlayButton(playButton, false);
        updateProgressBar(progressInput, 0);
        if (timeLabel) timeLabel.textContent = "0:00";
    };

    const load = (blob, knownSeconds = 0) => {
        clear();
        sourceBlob = blob;
        fallbackDuration = Math.max(0, Number(knownSeconds) || 0);
        objectUrl = URL.createObjectURL(blob);

        const target = ensureAudioEl();
        target.src = objectUrl;
        target.load?.();

        updatePlayButton(playButton, false);
        updateProgressBar(progressInput, 0);
        renderTime(0, false);
    };

    playButton?.addEventListener("click", async () => {
        if (!sourceBlob) return;

        if (fallbackPlaying) {
            pause();
            return;
        }

        const target = ensureAudioEl();
        if (!target.paused && !target.ended) {
            target.pause();
            return;
        }

        onBeforePlay?.(controller);

        if (target.ended && target.readyState >= 1) {
            target.currentTime = 0;
        }

        try {
            await target.play();
        } catch (err) {
            console.warn("[FastNotes]: HTMLAudio playback failed, using Web Audio fallback:", err);
            try {
                await playFallback();
            } catch (fallbackErr) {
                updatePlayButton(playButton, false);
                console.error("[FastNotes]: Audio playback failed:", fallbackErr);
            }
        }
    });

    progressInput?.addEventListener("input", () => {
        if (!sourceBlob) return;

        const ratio = Math.max(0, Math.min(1, Number(progressInput.value) / 1000));
        const total = getTotalDuration();
        const targetTime = ratio * total;

        updateProgressBar(progressInput, ratio);
        renderTime(targetTime, targetTime > 0);

        if (fallbackBuffer) {
            const wasPlaying = fallbackPlaying;
            stopFallback(false);
            fallbackOffset = targetTime;
            if (wasPlaying) playFallback().catch(() => {});
            return;
        }

        if (audioEl && audioEl.readyState >= 1) {
            try {
                audioEl.currentTime = targetTime;
            } catch {
                // ignore seek errors on non-seekable streams
            }
        }
    });

    const controller = { load, pause, clear };
    return controller;
};

/**
 * Mounts the rich notes editor, inline recording/image insertion at caret, and Saved Notes tab.
 * @description Looks for the notes form by its id and the controls marked with data attributes. Calling it more than once is safe.
 * @param {Object} [options={}]
 * @param {Object|null} [options.database=null] - Shared IndexedDB connection.
 * @param {Function|null} [options.locale=null] - Returns the active BCP-47 language tag.
 * @param {Function|null} [options.translate=null] - Returns a translated label by i18n key.
 * @return {void}
 */
export function initFastNotes({ database = null, locale = null, translate = null, permissions = null } = {}) {
    const form = document.getElementById("fats-notes-form");
    if (!form) {
        console.warn("[FastNotes]: Notes form not found; the templates may not be loaded yet.");
        return;
    }

    if (form.dataset.fastNotesBound === "1") return;

    const modal = document.getElementById("modal-fast-notes");
    const root = modal || form;

    const elements = {
        editor: form.querySelector("[data-notes-editor]"),
        textInput: form.querySelector("[data-notes-text]"),
        htmlInput: form.querySelector("[data-notes-html]"),
        metaInput: form.querySelector("[data-notes-media-meta]"),
        mic: form.querySelector("[data-notes-mic]"),
        recBox: form.querySelector("[data-notes-rec]"),
        recMeter: form.querySelector("[data-notes-meter]"),
        recFill: form.querySelector("[data-notes-rec-fill]"),
        recTime: form.querySelector("[data-notes-rec-time]"),
        video: form.querySelector("[data-notes-video]"),
        videoBox: form.querySelector("[data-notes-video-box]"),
        videoPreview: form.querySelector("[data-notes-video-preview]"),
        videoFlip: form.querySelector("[data-notes-video-flip]"),
        videoFill: form.querySelector("[data-notes-video-fill]"),
        videoTime: form.querySelector("[data-notes-video-time]"),
        imageBtn: form.querySelector("[data-notes-image-btn]"),
        imagePicker: form.querySelector("[data-notes-image-picker]"),
        savedTab: root.querySelector("#notes-saved-tab"),
        newTab: root.querySelector("#notes-new-tab"),
        savedCount: root.querySelector("[data-notes-count]"),
        savedEmpty: root.querySelector("[data-notes-saved-empty]"),
        savedList: root.querySelector("[data-notes-saved-list]")
    };

    // Validate the required elements BEFORE marking the form as initialized, so a later call can retry.
    const requiredElements = [
        elements.editor,
        elements.mic,
        elements.textInput,
        elements.htmlInput,
        elements.metaInput
    ];
    if (requiredElements.some(element => !element)) {
        console.warn("[FastNotes]: Required editor elements are missing; the notes editor was not initialized.");
        return;
    }
    form.dataset.fastNotesBound = "1";

    const meterBars = elements.recMeter
        ? [...elements.recMeter.querySelectorAll("span")]
        : [];

    let recorder = null;
    let chunks = [];
    let stopTimer = null;
    let recRaf = null;
    let recContext = null;
    let startedAt = 0;
    let discardAudio = false;

    let videoRecorder = null;
    let videoChunks = [];
    let videoStopTimer = null;
    let videoRaf = null;
    let videoStartedAt = 0;
    let discardVideo = false;
    let preferredFacing = "environment";
    let activeVideoTracks = [];
    let activeAudioTracks = [];
    let activeDeviceId = "";
    let videoDrawTimer = null;
    let composedTracks = [];
    let canFlipLive = false;
    let isSwitchingCamera = false;
    let savedRange = null;
    // Bumped when the modal closes, so capture requests answered after closing are discarded.
    let captureGeneration = 0;
    let micStarting = false;
    let videoStarting = false;
    let notesQueue = Promise.resolve();

    const mediaStore = new Map();
    const editorControllers = new Set();
    const savedControllers = new Set();
    const savedObjectUrls = new Set();

    const t = (key, fallback) => {
        const value = typeof translate === "function" ? translate(key) : "";
        return value && typeof value === "string" ? value : fallback;
    };

    const getLocale = () => (typeof locale === "function" ? locale() : "en-US") || "en-US";

    const pauseControllers = (set, except = null) => {
        set.forEach(ctrl => {
            if (ctrl !== except) ctrl.pause();
        });
    };

    const pauseAllVideos = (except = null) => {
        root.querySelectorAll("video").forEach(videoEl => {
            if (videoEl !== except && videoEl !== elements.videoPreview && !videoEl.paused) {
                videoEl.pause();
            }
        });
    };

    const pauseAllAudio = () => {
        pauseControllers(editorControllers, null);
        pauseControllers(savedControllers, null);
    };

    const pauseAllMedia = (exceptVideo = null) => {
        pauseAllAudio();
        pauseAllVideos(exceptVideo);
    };

    /**
     * Updates the floating label and invalid indicator state of the rich editor.
     * @return {void}
     */
    const syncEditorState = () => {
        const hasText = elements.editor.textContent.replace(/\u200B/g, "").trim().length > 0;
        const hasMedia = Boolean(elements.editor.querySelector("[data-note-media]"));
        const filled = hasText || hasMedia;
        elements.editor.classList.toggle("has-content", filled);
        if (filled) elements.editor.classList.remove("is-invalid");
    };

    /**
     * Captures the current caret range inside the rich editor (outside media widgets).
     * @return {void}
     */
    const saveCaret = () => {
        const sel = window.getSelection?.();
        if (!sel || sel.rangeCount === 0) return;

        const range = sel.getRangeAt(0);
        if (!elements.editor.contains(range.commonAncestorContainer)) return;

        const next = range.cloneRange();
        const anchorEl = next.startContainer.nodeType === 1
            ? next.startContainer
            : next.startContainer.parentElement;
        const mediaHost = anchorEl?.closest?.("[data-note-media]");
        if (mediaHost && elements.editor.contains(mediaHost)) {
            next.setStartAfter(mediaHost);
            next.collapse(true);
        }

        savedRange = next;
    };

    /**
     * Inserts a DOM node into the rich editor at the saved caret position (or at the end).
     * @param {HTMLElement} node
     * @param {boolean} [blockTrailingBreak=false]
     * @return {void}
     */
    const insertAtCaret = (node, blockTrailingBreak = false) => {
        let range = null;
        if (savedRange && elements.editor.contains(savedRange.startContainer)) {
            range = savedRange.cloneRange();
        } else {
            range = document.createRange();
            range.selectNodeContents(elements.editor);
            range.collapse(false);
        }

        range.deleteContents();
        range.insertNode(node);

        const afterRange = document.createRange();
        const parent = node.parentNode || elements.editor;
        if (blockTrailingBreak) {
            if (node.nextSibling?.nodeName === "BR") {
                node.nextSibling.remove();
            }
            if (!node.nextSibling) {
                const line = document.createElement("div");
                line.appendChild(document.createElement("br"));
                parent.appendChild(line);
                afterRange.setStart(line, 0);
            } else {
                afterRange.setStartAfter(node);
            }
            afterRange.collapse(true);
        } else {
            const spacer = document.createTextNode(" ");
            if (node.nextSibling) {
                parent.insertBefore(spacer, node.nextSibling);
            } else {
                parent.appendChild(spacer);
            }
            afterRange.setStartAfter(spacer);
            afterRange.collapse(true);
        }

        savedRange = afterRange.cloneRange();

        elements.editor.focus();
        const sel = window.getSelection?.();
        if (sel) {
            sel.removeAllRanges();
            sel.addRange(afterRange);
        }

        syncEditorState();
    };

    /**
     * Builds a full-width inline <picture> widget with an individual delete button for the rich editor.
     * @param {{id: string, file: File, objectUrl: string}} entry
     * @return {HTMLDivElement}
     */
    const createInlineImageWidget = entry => {
        const wrap = document.createElement("div");
        wrap.className = "nf-inline-media nf-inline-image w-100";
        wrap.setAttribute("contenteditable", "false");
        wrap.dataset.noteMedia = "image";
        wrap.dataset.mediaId = entry.id;

        const picture = document.createElement("picture");
        picture.className = "d-block w-100";

        const img = document.createElement("img");
        img.className = "img-fluid w-100 nf-inline-thumb";
        img.src = entry.objectUrl;
        img.alt = entry.file.name || "Note image";

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn btn-sm btn-outline-danger rounded-0 cp nf-inline-remove";
        delBtn.textContent = "🗑";
        delBtn.dataset.mediaRemove = entry.id;
        delBtn.setAttribute("aria-label", "Remove image");

        picture.appendChild(img);
        wrap.appendChild(picture);
        wrap.appendChild(delBtn);
        return wrap;
    };

    /**
     * Creates an audio player bar populated from a Blob/File.
     * @param {Object} options
     * @param {Blob} options.blob
     * @param {number} [options.duration=0]
     * @param {string} [options.mediaId=""]
     * @param {boolean} [options.removable=false]
     * @param {Set<Object>} options.registry
     * @param {Function} options.onPlay
     * @return {{element: HTMLDivElement, controller: Object}}
     */
    const buildAudioBarElement = ({
        blob,
        duration = 0,
        mediaId = "",
        removable = false,
        registry,
        onPlay
    }) => {
        const bar = document.createElement("div");
        bar.className = removable ? "nf-audio-bar nf-inline-media nf-inline-audio" : "nf-audio-bar";

        if (removable) {
            bar.setAttribute("contenteditable", "false");
            bar.dataset.noteMedia = "audio";
            bar.dataset.mediaId = mediaId;
            bar.dataset.duration = String(duration || 0);
        }

        const playBtn = document.createElement("button");
        playBtn.type = "button";
        playBtn.className = "btn btn-sm btn-outline-secondary rounded-0 cp nf-play-btn";
        playBtn.textContent = "▶";
        playBtn.setAttribute("aria-label", "Play audio");

        const range = document.createElement("input");
        range.type = "range";
        range.className = "nf-audio-progress mx-2";
        range.min = "0";
        range.max = "1000";
        range.value = "0";
        range.step = "1";
        range.setAttribute("aria-label", "Audio progress");

        const timeSpan = document.createElement("span");
        timeSpan.className = "small mr-2 nf-time";
        timeSpan.textContent = duration > 0 ? formatDuration(duration) : "--:--";

        const sizeSpan = document.createElement("span");
        sizeSpan.className = "small text-muted nf-time";
        sizeSpan.textContent = formatBytes(blob.size);

        const audioEl = document.createElement("audio");
        audioEl.preload = "auto";
        audioEl.setAttribute("playsinline", "");
        audioEl.hidden = true;

        bar.appendChild(playBtn);
        bar.appendChild(range);
        bar.appendChild(timeSpan);
        bar.appendChild(sizeSpan);

        if (removable) {
            const delBtn = document.createElement("button");
            delBtn.type = "button";
            delBtn.className = "btn btn-sm btn-outline-danger rounded-0 cp ml-1";
            delBtn.textContent = "🗑";
            delBtn.dataset.mediaRemove = mediaId;
            delBtn.setAttribute("aria-label", "Delete audio");
            bar.appendChild(delBtn);
        }

        bar.appendChild(audioEl);

        const ctrl = createAudioController({
            playButton: playBtn,
            progressInput: range,
            timeLabel: timeSpan,
            audioElement: audioEl,
            onBeforePlay: current => {
                pauseAllVideos(null);
                onPlay?.(current);
            }
        });
        ctrl.load(blob, duration);
        registry.add(ctrl);

        return { element: bar, controller: ctrl };
    };

    /**
     * Builds an inline or saved video player block with duration/size metadata and optional remove button.
     * @param {Object} options
     * @param {Blob} options.blob
     * @param {number} [options.duration=0]
     * @param {string} [options.mediaId=""]
     * @param {boolean} [options.removable=false]
     * @param {string} [options.objectUrl=""]
     * @return {HTMLDivElement}
     */
    const buildVideoBlockElement = ({
        blob,
        duration = 0,
        mediaId = "",
        removable = false,
        objectUrl = ""
    }) => {
        const wrap = document.createElement("div");
        wrap.className = removable
            ? "nf-inline-media nf-inline-video w-100"
            : "nf-saved-video-wrap w-100";

        if (removable) {
            wrap.setAttribute("contenteditable", "false");
            wrap.dataset.noteMedia = "video";
            wrap.dataset.mediaId = mediaId;
            wrap.dataset.duration = String(duration || 0);
        }

        const videoEl = document.createElement("video");
        videoEl.className = removable
            ? "w-100 d-block nf-video-player"
            : "w-100 d-block nf-saved-video";
        videoEl.controls = true;
        videoEl.preload = "metadata";
        videoEl.setAttribute("playsinline", "");
        videoEl.src = objectUrl;

        const metaBar = document.createElement("div");
        metaBar.className = removable ? "nf-video-meta" : "nf-saved-video-meta";

        const info = document.createElement("span");
        info.className = "small text-muted nf-time";
        const sizeLabel = formatBytes(blob.size);
        const setInfoText = secs => {
            const durLabel = secs > 0 ? formatDuration(secs) : "--:--";
            info.textContent = `🎥 ${durLabel} · ${sizeLabel}`;
        };
        setInfoText(duration);

        videoEl.addEventListener("loadedmetadata", () => {
            if (Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
                setInfoText(videoEl.duration);
            }
        });

        videoEl.addEventListener("play", () => {
            pauseAllMedia(videoEl);
        });

        metaBar.appendChild(info);

        if (removable) {
            const delBtn = document.createElement("button");
            delBtn.type = "button";
            delBtn.className = "btn btn-sm btn-outline-danger rounded-0 cp";
            delBtn.textContent = "🗑";
            delBtn.dataset.mediaRemove = mediaId;
            delBtn.setAttribute("aria-label", "Remove video");
            metaBar.appendChild(delBtn);
        }

        wrap.appendChild(videoEl);
        wrap.appendChild(metaBar);
        return wrap;
    };

    /**
     * Inserts a compressed image file at the current caret inside the rich editor.
     * @param {File} file
     * @return {void}
     */
    const insertImageAtCaret = file => {
        const id = createMediaId();
        const entry = {
            id,
            kind: "image",
            file,
            duration: 0,
            objectUrl: URL.createObjectURL(file),
            controller: null
        };
        mediaStore.set(id, entry);
        insertAtCaret(createInlineImageWidget(entry), true);
    };

    /**
     * Inserts a recorded audio file player at the current caret inside the rich editor.
     * @param {File} file
     * @param {number} seconds
     * @return {void}
     */
    const insertAudioAtCaret = (file, seconds) => {
        const id = createMediaId();
        const duration = Math.max(1, seconds);
        const { element, controller } = buildAudioBarElement({
            blob: file,
            duration,
            mediaId: id,
            removable: true,
            registry: editorControllers,
            onPlay: current => {
                pauseControllers(editorControllers, current);
                pauseControllers(savedControllers, null);
            }
        });

        mediaStore.set(id, {
            id,
            kind: "audio",
            file,
            duration,
            objectUrl: null,
            controller
        });

        insertAtCaret(element, true);
    };

    /**
     * Inserts a recorded compressed video player at the current caret inside the rich editor.
     * @param {File} file
     * @param {number} seconds
     * @return {void}
     */
    const insertVideoAtCaret = (file, seconds) => {
        const id = createMediaId();
        const duration = Math.max(1, seconds);
        const objectUrl = URL.createObjectURL(file);
        const element = buildVideoBlockElement({
            blob: file,
            duration,
            mediaId: id,
            removable: true,
            objectUrl
        });

        mediaStore.set(id, {
            id,
            kind: "video",
            file,
            duration,
            objectUrl,
            controller: null
        });

        insertAtCaret(element, true);
    };

    /**
     * Removes a single inline media widget by ID and frees its resources.
     * @param {string} id
     * @return {void}
     */
    const removeMediaById = id => {
        const widget = elements.editor.querySelector(`[data-note-media][data-media-id="${id}"]`);
        const videoEl = widget?.querySelector?.("video");
        if (videoEl) {
            videoEl.pause();
            videoEl.removeAttribute("src");
            videoEl.load?.();
        }
        widget?.remove();

        const entry = mediaStore.get(id);
        if (entry) {
            if (entry.controller) {
                entry.controller.clear();
                editorControllers.delete(entry.controller);
            }
            if (entry.objectUrl) {
                URL.revokeObjectURL(entry.objectUrl);
            }
            mediaStore.delete(id);
        }

        if (savedRange && !elements.editor.contains(savedRange.startContainer)) {
            savedRange = null;
        }
        syncEditorState();
    };

    /**
     * Clears all draft text, widgets, controllers, and object URLs in the rich editor.
     * @return {void}
     */
    const clearEditor = () => {
        editorControllers.forEach(ctrl => ctrl.clear());
        editorControllers.clear();

        elements.editor.querySelectorAll("video").forEach(videoEl => {
            videoEl.pause();
            videoEl.removeAttribute("src");
            videoEl.load?.();
        });

        mediaStore.forEach(entry => {
            if (entry.objectUrl) URL.revokeObjectURL(entry.objectUrl);
        });
        mediaStore.clear();

        elements.editor.textContent = "";
        elements.editor.classList.remove("has-content", "is-invalid");
        savedRange = null;

        if (elements.textInput) elements.textInput.value = "";
        if (elements.htmlInput) elements.htmlInput.value = "";
        if (elements.metaInput) elements.metaInput.value = "";
        if (elements.imagePicker) elements.imagePicker.value = "";
    };

    /**
     * Serializes the rich editor DOM into sanitized HTML, plain text, and ordered active media items.
     * @return {{html: string, plainText: string, mediaList: Array<{id: string, kind: string, duration: number, file: File}>}}
     */
    const serializeEditor = () => {
        const container = document.createElement("div");
        const textParts = [];
        const mediaList = [];

        const walk = (srcNode, dstParent) => {
            for (const child of Array.from(srcNode.childNodes)) {
                if (child.nodeType === 3) {
                    const text = (child.textContent || "").replace(/\u200B/g, "");
                    if (text) {
                        textParts.push(text);
                        dstParent.appendChild(document.createTextNode(text));
                    }
                    continue;
                }
                if (child.nodeType !== 1) continue;

                const mediaId = child.dataset?.mediaId;
                if (child.dataset?.noteMedia && mediaId) {
                    const entry = mediaStore.get(mediaId);
                    if (entry) {
                        const slot = document.createElement("div");
                        slot.dataset.noteMedia = entry.kind;
                        slot.dataset.mediaId = entry.id;
                        if (entry.duration) slot.dataset.duration = String(entry.duration);
                        dstParent.appendChild(slot);
                        mediaList.push({
                            id: entry.id,
                            kind: entry.kind,
                            duration: entry.duration || 0,
                            file: entry.file
                        });
                    }
                    continue;
                }

                const tag = child.tagName.toUpperCase();
                if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|NOSCRIPT|AUDIO|VIDEO)$/i.test(tag)) {
                    continue;
                }

                const isBlock = /^(DIV|P|LI|BLOCKQUOTE|BR)$/i.test(tag);
                if (isBlock && textParts.length && !textParts[textParts.length - 1].endsWith("\n")) {
                    textParts.push("\n");
                }

                if (SAFE_RICH_TAGS.has(tag)) {
                    const clean = document.createElement(tag.toLowerCase());
                    walk(child, clean);
                    dstParent.appendChild(clean);
                } else {
                    walk(child, dstParent);
                }
            }
        };

        walk(elements.editor, container);

        return {
            html: container.innerHTML,
            plainText: textParts.join("").replace(/\n{3,}/g, "\n\n").trim(),
            mediaList
        };
    };

    /**
     * Stops the live recording indicator UI and releases recording AudioContext.
     * @return {void}
     */
    const stopRecordingUI = () => {
        if (recRaf) {
            cancelAnimationFrame(recRaf);
            recRaf = null;
        }
        if (recContext) {
            recContext.close().catch(() => {});
            recContext = null;
        }
        meterBars.forEach(bar => {
            bar.style.height = "20%";
        });
        if (elements.recFill) elements.recFill.style.width = "0%";
        if (elements.recTime) elements.recTime.textContent = "0:00";
        if (elements.recBox) {
            elements.recBox.classList.add("d-none");
            elements.recBox.classList.remove("d-flex");
        }
        elements.mic.dataset.recording = "";
        elements.mic.textContent = "🎤";
        elements.mic.setAttribute("aria-label", "Record audio");
    };

    /**
     * Starts the live recording indicator bar and microphone level meter.
     * @param {MediaStream} stream
     * @return {void}
     */
    const startRecordingUI = stream => {
        elements.mic.dataset.recording = "1";
        elements.mic.textContent = "⏹";
        elements.mic.setAttribute("aria-label", "Stop recording");

        if (elements.recBox) {
            elements.recBox.classList.remove("d-none");
            elements.recBox.classList.add("d-flex");
        }

        let analyser = null;
        let freqData = null;

        try {
            const AudioCtx = getAudioContextClass();
            if (AudioCtx && meterBars.length) {
                recContext = new AudioCtx();
                const source = recContext.createMediaStreamSource(stream);
                analyser = recContext.createAnalyser();
                analyser.fftSize = 64;
                analyser.smoothingTimeConstant = 0.75;
                source.connect(analyser);
                freqData = new Uint8Array(analyser.frequencyBinCount);
            }
        } catch {
            analyser = null;
            freqData = null;
        }

        const updateMeter = () => {
            if (!recorder || recorder.state === "inactive") return;

            const elapsedMs = Date.now() - startedAt;
            const ratio = Math.min(1, elapsedMs / MAX_RECORDING_MS);

            if (elements.recFill) {
                elements.recFill.style.width = `${(ratio * 100).toFixed(2)}%`;
            }
            if (elements.recTime) {
                elements.recTime.textContent = formatDuration(elapsedMs / 1000);
            }

            if (analyser && freqData && meterBars.length) {
                analyser.getByteFrequencyData(freqData);
                const step = Math.max(1, Math.floor(freqData.length / meterBars.length));
                meterBars.forEach((bar, index) => {
                    const value = freqData[Math.min(freqData.length - 1, index * step)] || 0;
                    const pct = Math.max(18, Math.round((value / 255) * 100));
                    bar.style.height = `${pct}%`;
                });
            } else if (meterBars.length) {
                const phase = elapsedMs / 140;
                meterBars.forEach((bar, index) => {
                    const wave = 0.5 + 0.5 * Math.sin(phase + index * 0.7);
                    const pct = Math.round(20 + wave * 65);
                    bar.style.height = `${pct}%`;
                });
            }

            recRaf = requestAnimationFrame(updateMeter);
        };

        recRaf = requestAnimationFrame(updateMeter);
    };

    /**
     * Stops the recorder, if it is running.
     * @return {void}
     */
    const stopRecording = (discard = false) => {
        clearTimeout(stopTimer);
        if (discard) discardAudio = true;
        if (recorder && recorder.state !== "inactive") {
            try {
                if (!discard && recorder.state === "recording") {
                    recorder.requestData?.();
                }
            } catch {
                // requestData is optional across implementations
            }
            recorder.stop();
        }
    };

    /**
     * Starts low-bitrate voice recording from the microphone.
     * Every failure path releases the microphone stream and the recorder reference.
     * @return {Promise<void>}
     */
    const startRecording = async () => {
        const generation = captureGeneration;
        pauseAllMedia(null);
        if (videoRecorder) stopVideoRecording();

        const stream = await requestVoiceStream();
        if (generation !== captureGeneration) {
            // The modal was closed while the permission prompt was open: release the microphone and stop.
            stopStreamTracks(stream);
            return;
        }

        let localRecorder = null;
        try {
            const mimeType = pickMimeType();
            localRecorder = createLowBitrateRecorder(stream, mimeType);
            recorder = localRecorder;
            chunks = [];
            discardAudio = false;

            localRecorder.addEventListener("dataavailable", event => {
                if (event.data && event.data.size > 0) chunks.push(event.data);
            });

            localRecorder.addEventListener("stop", () => {
                stopStreamTracks(stream);

                const rawType = localRecorder.mimeType || mimeType || "audio/webm";
                const type = rawType.split(";")[0] || "audio/webm";
                const extension = type.includes("mp4")
                    ? "m4a"
                    : type.includes("ogg")
                      ? "ogg"
                      : "webm";
                const seconds = Math.max(1, Math.round((Date.now() - startedAt) / 1000));

                const shouldDiscard = discardAudio;
                const capturedChunks = chunks.slice();
                if (recorder === localRecorder) recorder = null;
                discardAudio = false;
                stopRecordingUI();

                if (shouldDiscard || !capturedChunks.length) return;

                const blob = new Blob(capturedChunks, { type: rawType });
                if (!blob.size) return;

                const file = new File([blob], `note-audio.${extension}`, { type });
                insertAudioAtCaret(file, seconds);
            });

            startedAt = Date.now();
            localRecorder.start(250);
            startRecordingUI(stream);
        } catch (error) {
            clearTimeout(stopTimer);
            if (localRecorder && localRecorder.state !== "inactive") {
                // The stop listener releases the UI and discards the partial capture.
                discardAudio = true;
                localRecorder.stop();
            } else {
                recorder = null;
                chunks = [];
                stopRecordingUI();
            }
            stopStreamTracks(stream);
            throw error;
        }

        stopTimer = setTimeout(() => stopRecording(false), MAX_RECORDING_MS);
    };

    /**
     * Stops the live video recording indicator UI and releases the camera preview stream.
     * @return {void}
     */
    const cleanupVideoSession = () => {
        if (videoDrawTimer) {
            clearInterval(videoDrawTimer);
            videoDrawTimer = null;
        }
        composedTracks.forEach(track => track.stop());
        composedTracks = [];
        activeVideoTracks.forEach(track => track.stop());
        activeVideoTracks = [];
        activeAudioTracks.forEach(track => track.stop());
        activeAudioTracks = [];
        activeDeviceId = "";
        canFlipLive = false;
        isSwitchingCamera = false;
    };

    /**
     * Stops the live video recording indicator UI and releases the camera preview stream.
     * @return {void}
     */
    const stopVideoRecordingUI = () => {
        if (videoRaf) {
            cancelAnimationFrame(videoRaf);
            videoRaf = null;
        }
        if (elements.videoPreview) {
            elements.videoPreview.pause();
            elements.videoPreview.srcObject = null;
        }
        if (elements.videoFlip) {
            elements.videoFlip.disabled = false;
            elements.videoFlip.hidden = true;
        }
        if (elements.videoFill) elements.videoFill.style.width = "0%";
        if (elements.videoTime) elements.videoTime.textContent = "0:00";
        if (elements.videoBox) {
            elements.videoBox.classList.add("d-none");
            elements.videoBox.classList.remove("d-flex");
        }
        if (elements.video) {
            elements.video.dataset.recording = "";
            elements.video.textContent = "🎥";
            elements.video.setAttribute("aria-label", "Record video");
        }
    };

    /**
     * Shows the live muted camera preview and updates the video recording timer bar.
     * @param {MediaStream} stream
     * @return {void}
     */
    const startVideoRecordingUI = stream => {
        if (elements.video) {
            elements.video.dataset.recording = "1";
            elements.video.textContent = "⏹";
            elements.video.setAttribute("aria-label", "Stop video recording");
        }

        if (elements.videoPreview) {
            elements.videoPreview.muted = true;
            elements.videoPreview.srcObject = stream;
            elements.videoPreview.play?.().catch(() => {});
        }

        if (elements.videoFlip) {
            elements.videoFlip.disabled = false;
            elements.videoFlip.hidden = !canFlipLive;
        }

        if (elements.videoBox) {
            elements.videoBox.classList.remove("d-none");
            elements.videoBox.classList.add("d-flex");
        }

        const updateTimer = () => {
            if (!videoRecorder || videoRecorder.state === "inactive") return;

            const elapsedMs = Date.now() - videoStartedAt;
            const ratio = Math.min(1, elapsedMs / MAX_VIDEO_RECORDING_MS);

            if (elements.videoFill) {
                elements.videoFill.style.width = `${(ratio * 100).toFixed(2)}%`;
            }
            if (elements.videoTime) {
                elements.videoTime.textContent = formatDuration(elapsedMs / 1000);
            }

            videoRaf = requestAnimationFrame(updateTimer);
        };

        videoRaf = requestAnimationFrame(updateTimer);
    };

    /**
     * Stops the active video recorder, optionally discarding captured chunks.
     * @param {boolean} [discard=false]
     * @return {void}
     */
    const stopVideoRecording = (discard = false) => {
        clearTimeout(videoStopTimer);
        if (discard) discardVideo = true;
        if (videoRecorder && videoRecorder.state !== "inactive") {
            try {
                if (!discard && videoRecorder.state === "recording") {
                    videoRecorder.requestData?.();
                }
            } catch {
                // requestData is optional across implementations
            }
            videoRecorder.stop();
        } else {
            cleanupVideoSession();
            stopVideoRecordingUI();
        }
    };

    /**
     * Flips between rear ("environment") and selfie ("user") cameras live while recording without cutting audio or splitting the video file.
     * @return {Promise<void>}
     */
    const switchVideoCamera = async () => {
        const session = videoRecorder;
        if (!session || session.state === "inactive" || isSwitchingCamera || !canFlipLive) {
            return;
        }

        const generation = captureGeneration;
        // True only while this same recording is still running and the modal has not been closed since the flip started.
        const isCurrent = () =>
            generation === captureGeneration && videoRecorder === session && session.state !== "inactive";

        isSwitchingCamera = true;
        if (elements.videoFlip) elements.videoFlip.disabled = true;

        const previousFacing = preferredFacing;
        const previousDeviceId = activeDeviceId;
        const nextFacing = previousFacing === "user" ? "environment" : "user";

        // Release the active camera first because mobile browsers restrict concurrent front/rear access.
        activeVideoTracks.forEach(track => track.stop());
        activeVideoTracks = [];

        try {
            let nextStream = null;
            try {
                nextStream = await requestCameraOnlyStream(nextFacing, previousDeviceId);
                preferredFacing = nextFacing;
            } catch {
                nextStream = await requestCameraOnlyStream(previousFacing, "").catch(() => null);
                preferredFacing = previousFacing;
            }

            if (!isCurrent()) {
                // The recording ended or the modal closed during the request: do not reactivate the camera.
                stopStreamTracks(nextStream);
                return;
            }

            if (!nextStream) {
                // Neither camera could be reopened. Stop and keep what was captured instead of recording a frozen or black feed.
                console.warn("[FastNotes]: Camera flip failed; stopping the video note.");
                stopVideoRecording(false);
                return;
            }

            activeVideoTracks = nextStream.getVideoTracks();
            activeDeviceId = activeVideoTracks[0]?.getSettings?.().deviceId || "";
            if (elements.videoPreview) {
                elements.videoPreview.srcObject = nextStream;
                elements.videoPreview.play?.().catch(() => {});
            }
        } catch (error) {
            console.warn("[FastNotes]: Camera flip failed:", error);
            if (isCurrent()) stopVideoRecording(false);
        } finally {
            if (isCurrent()) {
                isSwitchingCamera = false;
                if (elements.videoFlip) elements.videoFlip.disabled = false;
            }
        }
    };

    /**
     * Counts the video input devices. Returns 0 when the count is unavailable, which keeps the flip button enabled.
     * @return {Promise<number>}
     */
    const countVideoInputs = async () => {
        try {
            const devices = (await navigator.mediaDevices.enumerateDevices?.()) || [];
            return devices.filter(d => d.kind === "videoinput").length;
        } catch {
            return 0;
        }
    };

    /**
     * Draws the live camera preview into a canvas and returns its video track, so the camera can be flipped mid-recording.
     * Returns null when no frame is decoded yet or the canvas cannot be used; the caller then records the raw camera stream.
     * @return {MediaStreamTrack[]|null}
     */
    const startComposedFrames = () => {
        const video = elements.videoPreview;
        if (!video || video.readyState < 2 || !(video.videoWidth > 0) || !(video.videoHeight > 0)) return null;
        if (
            typeof HTMLCanvasElement === "undefined" ||
            typeof HTMLCanvasElement.prototype.captureStream !== "function"
        ) {
            return null;
        }

        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;

        const frameSize = () => (isLandscapeNow() ? { w: 640, h: 360 } : { w: 360, h: 640 });
        const initialFrame = frameSize();
        canvas.width = initialFrame.w;
        canvas.height = initialFrame.h;

        const drawFrame = () => {
            const vw = video.videoWidth;
            const vh = video.videoHeight;
            if (!vw || !vh) return;

            const { w: targetW, h: targetH } = frameSize();
            if (canvas.width !== targetW || canvas.height !== targetH) {
                canvas.width = targetW;
                canvas.height = targetH;
            }

            // The camera stream usually arrives in its sensor orientation (landscape),
            // so rotate the drawn image whenever it does not match the screen orientation.
            const screenIsLandscape = targetW > targetH;
            const sourceIsLandscape = vw > vh;
            const rotate = screenIsLandscape !== sourceIsLandscape;
            const fitW = rotate ? vh : vw;
            const fitH = rotate ? vw : vh;
            const scale = Math.min(targetW / fitW, targetH / fitH);

            ctx.fillStyle = "#000";
            ctx.fillRect(0, 0, targetW, targetH);
            ctx.save();
            ctx.translate(targetW / 2, targetH / 2);
            if (rotate) ctx.rotate(Math.PI / 2);
            ctx.drawImage(video, (-vw * scale) / 2, (-vh * scale) / 2, vw * scale, vh * scale);
            ctx.restore();
        };

        drawFrame();
        videoDrawTimer = setInterval(drawFrame, Math.round(1000 / 15));
        composedTracks = canvas.captureStream(15).getVideoTracks();
        return composedTracks;
    };

    /**
     * Stops the canvas drawing loop and the tracks it produced.
     * @return {void}
     */
    const releaseComposedFrames = () => {
        if (videoDrawTimer) {
            clearInterval(videoDrawTimer);
            videoDrawTimer = null;
        }
        composedTracks.forEach(track => track.stop());
        composedTracks = [];
    };

    /**
     * Starts ultra-compressed 360p/15fps audio+video recording from camera and microphone, supporting live front/rear flip.
     * Every failure path releases the camera, the microphone and the recorder reference.
     * @return {Promise<void>}
     */
    const startVideoRecording = async () => {
        const generation = captureGeneration;
        pauseAllMedia(null);
        if (recorder) stopRecording();

        const initialStream = await requestVideoStream(preferredFacing);
        if (generation !== captureGeneration) {
            // The modal was closed while the permission prompt was open: release the camera and stop.
            stopStreamTracks(initialStream);
            return;
        }

        let localRecorder = null;
        try {
            activeVideoTracks = initialStream.getVideoTracks();
            activeAudioTracks = initialStream.getAudioTracks();
            activeDeviceId = activeVideoTracks[0]?.getSettings?.().deviceId || "";
            canFlipLive = false;

            const previewStream = typeof MediaStream === "function"
                ? new MediaStream(activeVideoTracks)
                : initialStream;

            if (elements.videoBox) {
                elements.videoBox.classList.remove("d-none");
                elements.videoBox.classList.add("d-flex");
            }
            if (elements.videoPreview) {
                elements.videoPreview.muted = true;
                elements.videoPreview.srcObject = previewStream;
                elements.videoPreview.play?.().catch(() => {});
            }

            const cameraCount = await countVideoInputs();
            await waitForVideoDimensions(elements.videoPreview);
            if (generation !== captureGeneration) {
                const cancelled = new Error("Video recording cancelled: the modal was closed.");
                cancelled.name = "AbortError";
                throw cancelled;
            }

            // Compose the preview through a canvas when possible so the camera can be flipped live.
            // If the canvas has no 2D context or no frame is ready, record the raw camera stream instead of a black feed.
            let recordingStream = initialStream;
            try {
                const frameTracks = startComposedFrames();
                if (frameTracks && frameTracks.length) {
                    recordingStream = new MediaStream([...frameTracks, ...activeAudioTracks]);
                    canFlipLive = cameraCount !== 1;
                } else {
                    releaseComposedFrames();
                }
            } catch (error) {
                console.warn("[FastNotes]: Canvas composition unavailable, recording the raw camera stream.", error);
                releaseComposedFrames();
            }

            const mimeType = pickVideoMimeType();
            localRecorder = createLowBitrateVideoRecorder(recordingStream, mimeType);
            videoRecorder = localRecorder;
            videoChunks = [];
            discardVideo = false;

            localRecorder.addEventListener("dataavailable", event => {
                if (event.data && event.data.size > 0) videoChunks.push(event.data);
            });

            localRecorder.addEventListener("stop", () => {
                cleanupVideoSession();

                const rawType = localRecorder.mimeType || mimeType || "video/webm";
                const type = rawType.split(";")[0] || "video/webm";
                const extension = type.includes("mp4") ? "mp4" : "webm";
                const seconds = Math.max(1, Math.round((Date.now() - videoStartedAt) / 1000));

                const shouldDiscard = discardVideo;
                const capturedChunks = videoChunks.slice();
                if (videoRecorder === localRecorder) videoRecorder = null;
                discardVideo = false;
                stopVideoRecordingUI();

                if (shouldDiscard || !capturedChunks.length) return;

                const blob = new Blob(capturedChunks, { type: rawType });
                if (!blob.size) return;

                const file = new File([blob], `note-video.${extension}`, { type });
                insertVideoAtCaret(file, seconds);
            });

            videoStartedAt = Date.now();
            localRecorder.start(250);
            startVideoRecordingUI(previewStream);
            videoStopTimer = setTimeout(() => stopVideoRecording(false), MAX_VIDEO_RECORDING_MS);
        } catch (error) {
            clearTimeout(videoStopTimer);
            if (localRecorder && localRecorder.state !== "inactive") {
                // The stop listener finishes the cleanup and discards the partial capture.
                discardVideo = true;
                localRecorder.stop();
            } else {
                videoRecorder = null;
                videoChunks = [];
                cleanupVideoSession();
                stopVideoRecordingUI();
            }
            stopStreamTracks(initialStream);

            if (error?.name === "AbortError") return;
            throw error;
        }
    };

    /**
     * Clears rendered saved note players and revokes their object URLs.
     * @return {void}
     */
    const disposeSavedList = () => {
        savedControllers.forEach(ctrl => ctrl.clear());
        savedControllers.clear();
        if (elements.savedList) {
            elements.savedList.querySelectorAll("video").forEach(videoEl => {
                videoEl.pause();
                videoEl.removeAttribute("src");
                videoEl.load?.();
            });
            elements.savedList.textContent = "";
        }
        savedObjectUrls.forEach(url => URL.revokeObjectURL(url));
        savedObjectUrls.clear();
    };

    /**
     * Reads saved notes from IndexedDB.
     * @param {Object} [options={}]
     * @param {boolean} [options.strict=false] - When true, read failures are rethrown instead of returned as an empty list.
     * @return {Promise<Array>}
     */
    const readSavedNotes = async ({ strict = false } = {}) => {
        if (!database) return [];
        try {
            const list = await database.read({
                tbn: NOTES_STORAGE.store,
                tbk: NOTES_STORAGE.key
            });
            // The wrapper returns false (or nothing) only when the key does not exist yet.
            if (list === false || list === undefined || list === null) return [];
            if (Array.isArray(list)) return list;
            throw new TypeError("Saved notes record has an unexpected format.");
        } catch (error) {
            console.error("[FastNotes]: Could not read saved notes:", error);
            if (strict) throw error;
            return [];
        }
    };

    /**
     * Runs note writes one after another so two quick deletions cannot overwrite each other.
     * @param {Function} task - Async function that performs the write.
     * @return {Promise<*>}
     */
    const queueNotesWrite = task => {
        const run = notesQueue.then(task);
        notesQueue = run.catch(() => {});
        return run;
    };

    /**
     * Deletes a saved note by id (or index fallback) and refreshes the list.
     * A failed read aborts the operation: it is never taken as an empty list, which would erase every note.
     * @param {string} noteId
     * @param {number} fallbackIndex
     * @return {Promise<void>}
     */
    const deleteSavedNote = (noteId, fallbackIndex) =>
        queueNotesWrite(async () => {
            if (!database) return;

            const current = await readSavedNotes({ strict: true });
            const next = current.filter((entry, idx) =>
                noteId ? entry?.id !== noteId : idx !== fallbackIndex
            );

            if (next.length === current.length) {
                // Nothing matched (the list is stale); leave the stored record untouched.
                await refreshSavedNotes();
                return;
            }

            await database.create([
                {
                    tbn: NOTES_STORAGE.store,
                    tbk: NOTES_STORAGE.key,
                    tbv: [next]
                }
            ]);

            await refreshSavedNotes();
        });

    /**
     * Renders a saved full-width <picture> element with click-to-zoom toggle.
     * @param {Blob} blob
     * @param {string} altText
     * @return {HTMLElement}
     */
    const buildSavedImageElement = (blob, altText) => {
        const picture = document.createElement("picture");
        picture.className = "d-block w-100 nf-saved-image-wrap";

        const imgEl = document.createElement("img");
        imgEl.className = "img-fluid w-100 nf-saved-image";
        imgEl.loading = "lazy";
        imgEl.alt = altText;

        const imgUrl = URL.createObjectURL(blob);
        savedObjectUrls.add(imgUrl);
        imgEl.src = imgUrl;

        imgEl.addEventListener("click", () => {
            imgEl.classList.toggle("is-expanded");
        });

        picture.appendChild(imgEl);
        return picture;
    };

    /**
     * Safely renders saved rich HTML and resolves embedded media placeholders against stored Blobs.
     * @param {Object} note
     * @param {string} altText
     * @return {HTMLDivElement}
     */
    const buildSavedRichBody = (note, altText) => {
        const wrap = document.createElement("div");
        wrap.className = "nf-saved-rich";

        let metaList = [];
        try {
            metaList = Array.isArray(note.mediaMeta)
                ? note.mediaMeta
                : JSON.parse(note.mediaMeta || "[]");
        } catch {
            metaList = [];
        }

        const blobs = Array.isArray(note.media) ? note.media : [];
        const mediaById = new Map();
        metaList.forEach((meta, idx) => {
            if (meta?.id && blobs[idx] instanceof Blob && blobs[idx].size > 0) {
                mediaById.set(meta.id, {
                    kind: meta.kind,
                    duration: Number(meta.duration) || 0,
                    blob: blobs[idx]
                });
            }
        });

        const doc = new DOMParser().parseFromString(String(note.html || ""), "text/html");
        const walkSaved = (srcNode, dstParent) => {
            for (const child of Array.from(srcNode.childNodes)) {
                if (child.nodeType === 3) {
                    dstParent.appendChild(document.createTextNode(child.textContent || ""));
                    continue;
                }
                if (child.nodeType !== 1) continue;

                const mediaId = child.dataset?.mediaId;
                const mediaKind = child.dataset?.noteMedia;
                if (mediaKind && mediaId) {
                    const entry = mediaById.get(mediaId);
                    if (entry?.blob instanceof Blob && entry.blob.size > 0) {
                        if (entry.kind === "image" || mediaKind === "image") {
                            dstParent.appendChild(buildSavedImageElement(entry.blob, altText));
                        } else if (entry.kind === "audio" || mediaKind === "audio") {
                            const { element } = buildAudioBarElement({
                                blob: entry.blob,
                                duration: entry.duration || Number(child.dataset.duration) || 0,
                                removable: false,
                                registry: savedControllers,
                                onPlay: current => {
                                    pauseControllers(editorControllers, null);
                                    pauseControllers(savedControllers, current);
                                }
                            });
                            dstParent.appendChild(element);
                        } else if (entry.kind === "video" || mediaKind === "video") {
                            const url = URL.createObjectURL(entry.blob);
                            savedObjectUrls.add(url);
                            dstParent.appendChild(
                                buildVideoBlockElement({
                                    blob: entry.blob,
                                    duration: entry.duration || Number(child.dataset.duration) || 0,
                                    removable: false,
                                    objectUrl: url
                                })
                            );
                        }
                    }
                    continue;
                }

                const tag = child.tagName.toUpperCase();
                if (!SAFE_RICH_TAGS.has(tag)) {
                    if (!/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|NOSCRIPT)$/i.test(tag)) {
                        walkSaved(child, dstParent);
                    }
                    continue;
                }

                const clean = document.createElement(tag.toLowerCase());
                walkSaved(child, clean);
                dstParent.appendChild(clean);
            }
        };

        walkSaved(doc.body, wrap);
        return wrap;
    };

    /**
     * Builds a DOM card for one saved note (supporting both rich notes and legacy single-media notes).
     * @param {Object} note
     * @param {number} originalIndex
     * @return {HTMLElement}
     */
    const buildSavedNoteCard = (note, originalIndex) => {
        const card = document.createElement("article");
        card.className = "nf-saved-item";

        const head = document.createElement("div");
        head.className = "nf-saved-head";

        const titleWrap = document.createElement("div");
        const title = document.createElement("h6");
        title.className = "nf-saved-title";
        const cleanTitle = typeof note?.title === "string" ? note.title.trim() : "";
        title.textContent = cleanTitle || t("modals.notes.untitled", "Untitled");

        const meta = document.createElement("div");
        meta.className = "nf-saved-meta";
        const dateText = formatDate(note?.sentAt, getLocale());
        const category = typeof note?.category === "string" ? note.category.trim() : "";
        meta.textContent = [dateText, category].filter(Boolean).join(" · ");

        titleWrap.appendChild(title);
        if (meta.textContent) titleWrap.appendChild(meta);

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn btn-sm btn-outline-danger rounded-0 cp";
        delBtn.textContent = "🗑";
        delBtn.setAttribute("aria-label", t("modals.notes.delete", "Delete note"));
        delBtn.addEventListener("click", () => {
            deleteSavedNote(note?.id || "", originalIndex).catch(err =>
                console.error("[FastNotes]: Failed to delete note:", err)
            );
        });

        head.appendChild(titleWrap);
        head.appendChild(delBtn);
        card.appendChild(head);

        const rawTags = typeof note?.tags === "string" ? note.tags.trim() : "";
        if (rawTags) {
            const tagsWrap = document.createElement("div");
            tagsWrap.className = "nf-saved-tags";
            rawTags
                .split(",")
                .map(tag => tag.trim())
                .filter(Boolean)
                .forEach(tag => {
                    const badge = document.createElement("span");
                    badge.className = "badge badge-secondary rounded-0";
                    badge.textContent = tag;
                    tagsWrap.appendChild(badge);
                });
            if (tagsWrap.childElementCount) card.appendChild(tagsWrap);
        }

        if (typeof note?.html === "string" && note.html.trim()) {
            card.appendChild(buildSavedRichBody(note, cleanTitle || "Note image"));
            return card;
        }

        const bodyText = typeof note?.note === "string" ? note.note.trim() : "";
        if (bodyText) {
            const p = document.createElement("p");
            p.className = "nf-saved-text";
            p.textContent = bodyText;
            card.appendChild(p);
        }

        if (note?.audio instanceof Blob && note.audio.size > 0) {
            const { element } = buildAudioBarElement({
                blob: note.audio,
                duration: 0,
                removable: false,
                registry: savedControllers,
                onPlay: current => {
                    pauseControllers(editorControllers, null);
                    pauseControllers(savedControllers, current);
                }
            });
            card.appendChild(element);
        }

        if (note?.image instanceof Blob && note.image.size > 0) {
            card.appendChild(buildSavedImageElement(note.image, cleanTitle || "Note image"));
        }

        if (note?.video instanceof Blob && note.video.size > 0) {
            const url = URL.createObjectURL(note.video);
            savedObjectUrls.add(url);
            card.appendChild(
                buildVideoBlockElement({
                    blob: note.video,
                    duration: 0,
                    removable: false,
                    objectUrl: url
                })
            );
        }

        return card;
    };

    /**
     * Loads and renders all saved notes from IndexedDB and updates the tab counter.
     * @return {Promise<void>}
     */
    const refreshSavedNotes = async () => {
        disposeSavedList();
        const notes = await readSavedNotes();

        if (elements.savedCount) {
            elements.savedCount.textContent = String(notes.length);
        }

        if (elements.savedEmpty) {
            elements.savedEmpty.hidden = notes.length > 0;
        }

        if (!elements.savedList || !notes.length) return;

        const indexed = notes.map((note, idx) => ({ note, idx }));
        indexed.sort((a, b) => {
            const ta = Date.parse(a.note?.sentAt || "") || 0;
            const tb = Date.parse(b.note?.sentAt || "") || 0;
            return tb - ta || b.idx - a.idx;
        });

        const fragment = document.createDocumentFragment();
        indexed.forEach(({ note, idx }) => {
            fragment.appendChild(buildSavedNoteCard(note, idx));
        });
        elements.savedList.appendChild(fragment);
    };

    ["keyup", "mouseup", "touchend", "focus", "input"].forEach(ev => {
        elements.editor.addEventListener(ev, () => {
            saveCaret();
            if (ev === "input") syncEditorState();
        });
    });

    elements.editor.addEventListener("paste", event => {
        const plain = event.clipboardData?.getData("text/plain");
        if (typeof plain !== "string") return;

        event.preventDefault();
        const sel = window.getSelection?.();
        if (!sel || sel.rangeCount === 0) return;

        const range = sel.getRangeAt(0);
        if (!elements.editor.contains(range.commonAncestorContainer)) return;

        range.deleteContents();
        const textNode = document.createTextNode(plain);
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        saveCaret();
        syncEditorState();
    });

    elements.editor.addEventListener("click", event => {
        const removeBtn = event.target?.closest?.("[data-media-remove]");
        if (!removeBtn) return;

        event.preventDefault();
        event.stopPropagation();
        removeMediaById(removeBtn.dataset.mediaRemove);
    });

    [elements.mic, elements.imageBtn, elements.video].forEach(btn => {
        btn?.addEventListener("mousedown", saveCaret);
    });

    // Capture buttons stay usable only when the browser can ask or already allows it.
    // Denied (or still checking/error) buttons are disabled, so no request or console error happens.
    const canStartCapture = key => {
        if (!permissions?.status) return true;
        const state = permissions.status[key];
        return state === "prompt" || state === "unsupported" || state === "granted";
    };

    const syncCaptureButtons = () => {
        if (!permissions?.status) return;
        if (elements.mic) elements.mic.disabled = !canStartCapture("microphone") && !recorder;
        if (elements.video) elements.video.disabled = !canStartCapture("camera") && !videoRecorder;
    };

    permissions?.ready?.then(syncCaptureButtons);
    permissions?.onChange?.(syncCaptureButtons);
    syncCaptureButtons();

    elements.mic.addEventListener("click", async () => {
        if (recorder) {
            stopRecording();
            return;
        }

        // Ignore repeated taps while the microphone permission prompt is still open.
        if (micStarting || !canStartCapture("microphone")) return;

        micStarting = true;
        try {
            await startRecording();
        } catch (error) {
            stopRecordingUI();
            console.error("[FastNotes]: Microphone access failed:", error);
        } finally {
            micStarting = false;
        }
    });

    elements.video?.addEventListener("click", async () => {
        if (videoRecorder) {
            stopVideoRecording();
            return;
        }

        // Ignore repeated taps while the camera permission prompt is still open.
        if (videoStarting || !canStartCapture("camera")) return;

        videoStarting = true;
        try {
            await startVideoRecording();
        } catch (error) {
            console.error("[FastNotes]: Camera access failed:", error);
        } finally {
            videoStarting = false;
        }
    });

    elements.videoFlip?.addEventListener("click", () => {
        switchVideoCamera().catch(() => {});
    });


    elements.imageBtn?.addEventListener("click", () => {
        if (!elements.imagePicker) return;
        elements.imagePicker.value = "";
        elements.imagePicker.click();
    });

    elements.imagePicker?.addEventListener("change", async () => {
        const files = [...(elements.imagePicker.files || [])].filter(isImageFile);
        if (!files.length) return;

        for (const raw of files) {
            const processed = await optimizeNoteImage(raw);
            insertImageAtCaret(processed);
        }
        elements.imagePicker.value = "";
    });

    form.addEventListener(
        "submit",
        event => {
            const { html, plainText, mediaList } = serializeEditor();
            if (!plainText && !mediaList.length) {
                event.preventDefault();
                event.stopPropagation();
                elements.editor.classList.add("is-invalid");
                elements.editor.focus();
                return;
            }

            if (elements.textInput) elements.textInput.value = plainText;
            if (elements.htmlInput) elements.htmlInput.value = html;
            if (elements.metaInput) {
                elements.metaInput.value = JSON.stringify(
                    mediaList.map(({ id, kind, duration }) => ({ id, kind, duration }))
                );
            }
        },
        true
    );

    form.addEventListener("formdata", event => {
        const { mediaList } = serializeEditor();
        event.formData.delete("media[]");
        mediaList.forEach(({ id, file }) => {
            event.formData.append("media[]", file, id);
        });
    });

    elements.savedTab?.addEventListener("click", () => {
        pauseControllers(editorControllers, null);
        pauseAllVideos(null);
        refreshSavedNotes().catch(() => {});
    });

    elements.newTab?.addEventListener("click", () => {
        pauseControllers(savedControllers, null);
        pauseAllVideos(null);
    });

    modal?.addEventListener("show.bs.modal", () => {
        refreshSavedNotes().catch(() => {});
    });

    modal?.addEventListener("hidden.bs.modal", () => {
        // Invalidate capture requests still waiting for a permission answer; they release their streams when they resume.
        captureGeneration++;
        stopRecording();
        stopVideoRecording();
        pauseAllMedia(null);
    });

    // The form reset (after a successful submission) clears the rich editor and refreshes saved notes.
    form.addEventListener("reset", () => {
        stopRecording(true);
        stopVideoRecording(true);
        clearEditor();
        refreshSavedNotes().catch(() => {});
    });

    refreshSavedNotes().catch(() => {});
}
