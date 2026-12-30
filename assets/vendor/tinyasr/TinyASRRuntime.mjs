/**
 * @file TinyASRRuntime.mjs
 * @description Runtime adapter for the modular TinyASR browser components, adapted from the upstream web demo.
 * @license Apache-2.0
 * @see https://github.com/dkaraush/tinyasr/blob/c2e03f26442ab2e4b9e14c3919a85eede2f86d84/LICENSE
 *
 * This file adapts the upstream demo's browser runtime and capture orchestration.
 * It is distributed under the upstream Apache-2.0 license.
 */

const MODEL_URL = new URL("./en-es-it-pt.tzf.gz", import.meta.url);
const VAD_URL = new URL("./silero_vad.onnx.gz", import.meta.url);
const WASM_URL = new URL("./tinyasr.wasm", import.meta.url);
const MULTITHREADED_WASM_URL = new URL("./tinyasr-mt.wasm", import.meta.url);
const WORKER_URL = new URL("./TinyASR.worker.mjs", import.meta.url);
const WORKLET_URL = new URL("./TinyASRAudioProcessor.mjs", import.meta.url);

const LANGUAGE = "pt";
const PROCESSOR_NAME = "tinyasr-audio";

async function fetchBuffer(url) {
    const response = await fetch(url, { cache: "no-cache" });
    if (!response.ok) {
        throw new Error(`Could not load ${url.pathname}: HTTP ${response.status}`);
    }
    return response.arrayBuffer();
}

async function decompressGzip(buffer) {
    if (typeof DecompressionStream !== "function") {
        throw new Error("This browser does not support gzip decompression.");
    }

    const header = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
    if (header[0] !== 0x1f || header[1] !== 0x8b) {
        return buffer;
    }

    return new Response(
        new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"))
    ).arrayBuffer();
}

/**
 * Provides the TinyASR runtime to the blog editor.
 */
export default class TinyASR {
    /**
     * @param {Object} [options={}]
     * @param {Function} [options.onEvents]
     * @param {Function} [options.onState]
     * @param {Function} [options.onError]
     */
    constructor(options = {}) {
        this.onEvents = options.onEvents || (() => {});
        this.onState = options.onState || (() => {});
        this.onError = options.onError || (() => {});

        this.worker = null;
        this.threads = 1;
        this.stream = null;
        this.audioContext = null;
        this.audioSource = null;
        this.audioNode = null;
        this.audioOutput = null;

        this.initialization = null;
        this.modelLoading = null;
        this.pending = new Map();
        this.sequence = 0;
        this.isRunning = false;
        this.isDestroyed = false;
    }

    /**
     * Waits for a specific response from the recognition worker.
     * @param {string} type
     * @return {Promise<Object>}
     */
    waitFor(type) {
        const id = ++this.sequence;

        return new Promise((resolve, reject) => {
            this.pending.set(id, { type, resolve, reject });
        });
    }

    /**
     * Handles messages from the recognition worker.
     * @param {MessageEvent} event
     */
    handleWorkerMessage(event) {
        const message = event.data;

        if (message.type === "events") {
            this.onEvents(message.events || []);
            return;
        }

        if (message.type === "error") {
            const error = new Error(message.message || "TinyASR worker error.");
            for (const [id, pending] of this.pending) {
                pending.reject(error);
                this.pending.delete(id);
            }
            this.onError(error);
            return;
        }

        for (const [id, pending] of this.pending) {
            if (pending.type !== message.type) continue;
            pending.resolve(message);
            this.pending.delete(id);
            break;
        }
    }

    /**
     * Initializes the worker and loads the WASM engine and VAD model.
     * @return {Promise<void>}
     */
    initialize() {
        if (this.initialization) return this.initialization;
        if (this.isDestroyed) return Promise.reject(new Error("TinyASR instance was destroyed."));

        this.onState("initializing");

        this.initialization = (async () => {
            this.worker = new Worker(WORKER_URL, { type: "module" });
            this.worker.addEventListener("message", event => this.handleWorkerMessage(event));
            this.worker.addEventListener("error", event => {
                const error = new Error(event.message || "TinyASR worker failed.");
                for (const [id, pending] of this.pending) {
                    pending.reject(error);
                    this.pending.delete(id);
                }
                this.onError(error);
            });

            const ready = this.waitFor("ready");
            const threads = self.crossOriginIsolated && typeof SharedArrayBuffer === "function"
                ? Math.min(4, navigator.hardwareConcurrency || 1)
                : 1;
            const [wasm, multithreadedWasm, compressedVad] = await Promise.all([
                fetchBuffer(WASM_URL),
                threads > 1
                    ? fetchBuffer(MULTITHREADED_WASM_URL).catch(() => null)
                    : Promise.resolve(null),
                fetchBuffer(VAD_URL)
            ]);
            const vad = await decompressGzip(compressedVad);

            this.worker.postMessage(
                { type: "init", wasm, mt: multithreadedWasm, threads, vad },
                [wasm, vad, ...(multithreadedWasm ? [multithreadedWasm] : [])]
            );

            const initialized = await ready;
            this.threads = initialized.threads || 1;
            this.onState("ready");
        })().catch(error => {
            this.initialization = null;
            this.onState("error");
            throw error;
        });

        return this.initialization;
    }

    /**
     * Loads the Portuguese acoustic model into the worker.
     * @return {Promise<void>}
     */
    loadModel() {
        if (this.modelLoading) return this.modelLoading;

        this.modelLoading = (async () => {
            const loaded = this.waitFor("loaded");
            const compressedModel = await fetchBuffer(MODEL_URL);
            const model = await decompressGzip(compressedModel);

            this.worker.postMessage(
                { type: "model", file: MODEL_URL.pathname.split("/").pop().replace(/\.gz$/, ""), buffer: model },
                [model]
            );

            await loaded;
        })().catch(error => {
            this.modelLoading = null;
            throw error;
        });

        return this.modelLoading;
    }

    /**
     * Starts microphone capture and streaming recognition.
     * The microphone request is initiated before asynchronous engine loading.
     * @return {Promise<void>}
     */
    async start() {
        if (this.isRunning) return;
        if (this.isDestroyed) throw new Error("TinyASR instance was destroyed.");

        if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error("Microphone capture is not supported by this browser.");
        }

        this.onState("initializing");

        try {
            const streamRequest = navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: false,
                    noiseSuppression: false,
                    autoGainControl: false
                }
            });

            this.stream = await streamRequest;
            await this.initialize();
            this.onState("capturing");
            await this.loadModel();

            this.audioContext = new AudioContext();
            await this.audioContext.audioWorklet.addModule(WORKLET_URL);

            this.audioSource = this.audioContext.createMediaStreamSource(this.stream);
            this.audioNode = new AudioWorkletNode(this.audioContext, PROCESSOR_NAME);
            this.audioNode.port.onmessage = event => {
                if (!this.worker || !this.isRunning) return;
                const audio = event.data;
                this.worker.postMessage({ type: "audio", audio }, [audio.buffer]);
            };

            // Keep the worklet active without playing microphone audio through the speakers.
            this.audioOutput = this.audioContext.createGain();
            this.audioOutput.gain.value = 0;
            this.audioSource.connect(this.audioNode);
            this.audioNode.connect(this.audioOutput);
            this.audioOutput.connect(this.audioContext.destination);

            if (this.audioContext.state === "suspended") {
                await this.audioContext.resume();
            }

            const started = this.waitFor("started");
            this.isRunning = true;
            const file = MODEL_URL.pathname.split("/").pop().replace(/\.gz$/, "");
            this.worker.postMessage({ type: "start", file, language: LANGUAGE });
            await started;

            this.isRunning = true;
            this.onState("recognizing");
        } catch (error) {
            await this.releaseAudio();
            this.isRunning = false;
            this.worker?.terminate();
            this.worker = null;
            this.initialization = null;
            this.modelLoading = null;

            for (const [id, pending] of this.pending) {
                pending.reject(error);
                this.pending.delete(id);
            }

            this.onState("error");
            throw error;
        }
    }

    /**
     * Stops microphone capture and finishes the active recognition session.
     * @return {Promise<void>}
     */
    async stop() {
        if (!this.isRunning && !this.stream) return;

        this.isRunning = false;
        const stopped = this.worker ? this.waitFor("stopped") : null;

        if (this.worker) {
            this.worker.postMessage({ type: "stop" });
        }

        await this.releaseAudio();
        if (stopped) await stopped;
        this.onState("ready");
    }

    /**
     * Releases microphone and Web Audio resources.
     * @return {Promise<void>}
     */
    async releaseAudio() {
        this.audioNode?.port && (this.audioNode.port.onmessage = null);
        this.audioNode?.disconnect();
        this.audioOutput?.disconnect();
        this.audioSource?.disconnect();

        this.audioNode = null;
        this.audioOutput = null;
        this.audioSource = null;

        if (this.stream) {
            this.stream.getTracks().forEach(track => track.stop());
            this.stream = null;
        }

        if (this.audioContext) {
            await this.audioContext.close().catch(() => {});
            this.audioContext = null;
        }
    }

    /**
     * Stops recognition and terminates the worker.
     * @return {Promise<void>}
     */
    async destroy() {
        if (this.isDestroyed) return;

        await this.stop();
        this.worker?.terminate();
        this.worker = null;
        this.isDestroyed = true;

        for (const [id, pending] of this.pending) {
            pending.reject(new Error("TinyASR instance was destroyed."));
            this.pending.delete(id);
        }
    }
}
