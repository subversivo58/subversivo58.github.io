/**
 * @file TinyASR.worker.mjs
 * @description TinyASR WebAssembly recognition worker, adapted from the upstream web demo.
 * @license Apache-2.0
 * @see https://github.com/dkaraush/tinyasr
 * @see https://github.com/dkaraush/tinyasr/blob/c2e03f26442ab2e4b9e14c3919a85eede2f86d84/LICENSE
 *
 * This file was adapted from the upstream browser demonstration for modular use.
 * Changes: removed language identification, file transcription, multithread helpers,
 * and demo-only UI protocol. The single-thread streaming recognition path is retained.
 */

let engine = null;
let memory = null;
let vad = null;
let model = 0;
let session = 0;
const models = new Map();
const BEAM = 1;

const bytes = () => new Uint8Array(memory.buffer);

function readString(pointer) {
    if (!pointer) return null;
    const data = bytes();
    let end = pointer;
    while (data[end]) end++;
    return new TextDecoder().decode(data.subarray(pointer, end));
}

function allocate(data) {
    const pointer = engine.tinyasr_alloc(data.length);
    bytes().set(data, pointer);
    return [pointer, data.length];
}

function release([pointer, length]) {
    engine.tinyasr_dealloc(pointer, length);
}

function allocateString(value) {
    return allocate(new TextEncoder().encode(value + "\0"));
}

function withAudio(audio, callback) {
    const pointer = engine.tinyasr_alloc(audio.length * 4);
    new Float32Array(memory.buffer, pointer, audio.length).set(audio);
    try {
        return callback(pointer);
    } finally {
        engine.tinyasr_dealloc(pointer, audio.length * 4);
    }
}

function loadModel(file, buffer) {
    if (models.has(file)) return;

    const modelBytes = allocate(new Uint8Array(buffer));
    const vadBytes = allocate(vad);
    const errorPointer = engine.tinyasr_alloc(256);
    const pointer = engine.tinyasr_load(
        modelBytes[0],
        modelBytes[1],
        vadBytes[0],
        vadBytes[1],
        errorPointer,
        256
    );

    release(modelBytes);
    release(vadBytes);

    const error = readString(errorPointer);
    engine.tinyasr_dealloc(errorPointer, 256);

    if (!pointer) {
        throw new Error(error || `Could not load model: ${file}`);
    }

    models.set(file, pointer);
}

function createSession(language) {
    const languageBytes = allocateString(language || "");
    const errorPointer = engine.tinyasr_alloc(512);
    bytes()[errorPointer] = 0;

    const pointer = engine.tinyasr_session_new(
        model,
        languageBytes[0],
        engine.tinyasr_clock(),
        BEAM,
        0,
        errorPointer,
        512
    );

    const error = readString(errorPointer);
    release(languageBytes);
    engine.tinyasr_dealloc(errorPointer, 512);

    if (!pointer) {
        throw new Error(error || "Could not start speech recognition.");
    }

    return pointer;
}

function finishSession() {
    if (!session) return;

    const result = readString(engine.tinyasr_session_finish(session));
    if (result) {
        self.postMessage({ type: "events", events: JSON.parse(result) });
    }

    engine.tinyasr_session_free(session);
    session = 0;
}

self.onmessage = async event => {
    const message = event.data;

    try {
        if (message.type === "init") {
            vad = new Uint8Array(message.vad);
            const module = await WebAssembly.compile(message.wasm);
            const instance = await WebAssembly.instantiate(module, {
                env: { now: () => performance.now() / 1000 }
            });

            engine = instance.exports;
            memory = engine.memory;
            self.postMessage({ type: "ready" });
            return;
        }

        if (!engine) {
            throw new Error("TinyASR worker has not been initialized.");
        }

        if (message.type === "model") {
            loadModel(message.file, message.buffer);
            self.postMessage({ type: "loaded", file: message.file });
            return;
        }

        if (message.type === "start") {
            finishSession();
            model = models.get(message.file) || 0;
            if (!model) throw new Error(`Model is not loaded: ${message.file}`);
            session = createSession(message.language);
            self.postMessage({ type: "started" });
            return;
        }

        if (message.type === "audio") {
            if (!session) return;

            const result = readString(withAudio(
                message.audio,
                pointer => engine.tinyasr_session_push(session, pointer, message.audio.length)
            ));

            if (result) {
                self.postMessage({ type: "events", events: JSON.parse(result) });
            }
            return;
        }

        if (message.type === "stop") {
            finishSession();
            self.postMessage({ type: "stopped" });
        }
    } catch (error) {
        self.postMessage({
            type: "error",
            message: String(error?.stack || error)
        });
    }
};
