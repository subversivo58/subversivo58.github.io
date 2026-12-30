/**
 * @file TinyASR.worker.mjs
 * @description TinyASR WebAssembly recognition worker, adapted from the upstream web demo.
 * @license Apache-2.0
 * @see https://github.com/dkaraush/tinyasr
 * @see https://github.com/dkaraush/tinyasr/blob/c2e03f26442ab2e4b9e14c3919a85eede2f86d84/LICENSE
 *
 * This file was adapted from the upstream browser demonstration for modular use.
 * Changes: removed language identification, file transcription, and demo-only UI protocol.
 * The upstream multithreaded WebAssembly helper runtime and single-thread fallback are retained.
 */

let engine = null;
let memory = null;
let vad = null;
let model = 0;
let session = 0;
let helperCount = 0;
let runTask = null;
let control = null;
const models = new Map();
const BEAM = 1;

const HELPER_SOURCE = \`onmessage = event => {
    const worker = event.data;
    const exports = new WebAssembly.Instance(worker.module, {
        env: {
            memory: worker.memory,
            now: () => performance.now() / 1000,
            parallel_for: () => {
                throw new Error("Nested parallel step.");
            }
        }
    }).exports;

    exports.__stack_pointer.value = worker.stackTop;
    exports.__wasm_init_tls(worker.tls);
    postMessage("ready");

    const control = worker.control;
    const runTask = exports[worker.name + "_web_task"];
    let seen = 0;

    for (;;) {
        for (
            let spin = 0;
            Atomics.load(control, 0) === seen;
            spin++
        ) {
            if (spin > worker.spin) Atomics.wait(control, 0, seen);
        }

        seen = Atomics.load(control, 0);
        const count = control[1];
        const task = control[4];
        const context = control[5];

        for (;;) {
            const index = Atomics.add(control, 2, 1);
            if (index >= count) break;
            runTask(task, context, index);
        }

        Atomics.add(control, 3, 1);
        Atomics.notify(control, 3);
    }
};\`;

function parallelFor(count, task, context) {
    control[1] = count;
    control[4] = task;
    control[5] = context;
    Atomics.store(control, 2, 0);
    Atomics.store(control, 3, 0);
    Atomics.add(control, 0, 1);
    Atomics.notify(control, 0);

    for (;;) {
        const index = Atomics.add(control, 2, 1);
        if (index >= count) break;
        runTask(task, context, index);
    }

    for (let spin = 0, done; (done = Atomics.load(control, 3)) < helperCount; spin++) {
        if (spin > 2000) Atomics.wait(control, 3, done, 1);
    }
}

async function initializeEngine(message) {
    const now = () => performance.now() / 1000;

    if (
        message.mt &&
        message.threads > 1 &&
        self.crossOriginIsolated &&
        typeof SharedArrayBuffer === "function"
    ) {
        const helpers = [];
        let sourceUrl = null;
        let timeout = null;

        try {
            const sharedMemory = new WebAssembly.Memory({
                initial: 1024,
                maximum: 16384,
                shared: true
            });
            control = new Int32Array(new SharedArrayBuffer(64));
            const module = new WebAssembly.Module(message.mt);
            const exports = new WebAssembly.Instance(module, {
                env: {
                    memory: sharedMemory,
                    now,
                    parallel_for: parallelFor
                }
            }).exports;

            runTask = exports.tinyasr_web_task;
            if (typeof runTask !== "function") {
                throw new Error("The multithreaded WASM build has no task entry point.");
            }

            const allocate = exports.tinyasr_alloc;
            const stackSize = 1 << 20;
            sourceUrl = URL.createObjectURL(
                new Blob([HELPER_SOURCE], { type: "text/javascript" })
            );

            await new Promise((resolve, reject) => {
                let started = 0;
                timeout = setTimeout(
                    () => reject(new Error("TinyASR helper startup timed out.")),
                    10000
                );

                for (let index = 1; index < message.threads; index++) {
                    const helper = new Worker(sourceUrl);
                    helpers.push(helper);
                    helper.onerror = helper.onmessageerror = event => {
                        event.preventDefault?.();
                        reject(new Error("TinyASR helper worker failed to start."));
                    };
                    helper.onmessage = () => {
                        started++;
                        if (started === message.threads - 1) resolve();
                    };
                    helper.postMessage({
                        module,
                        name: "tinyasr",
                        memory: sharedMemory,
                        control,
                        stackTop: allocate(stackSize) + stackSize,
                        tls: allocate(exports.__tls_size.value),
                        spin: 2000
                    });
                }
            });

            helperCount = helpers.length;
            for (const helper of helpers) {
                helper.onerror = null;
                helper.onmessageerror = null;
                helper.onmessage = null;
            }

            memory = sharedMemory;
            return exports;
        } catch (error) {
            helpers.forEach(helper => helper.terminate());
            helperCount = 0;
            runTask = null;
            control = null;
            console.warn("[TinyASR] Multithreaded WASM unavailable; using one thread.", error);
        } finally {
            clearTimeout(timeout);
            if (sourceUrl) URL.revokeObjectURL(sourceUrl);
        }
    }

    helperCount = 0;
    runTask = null;
    control = null;
    const instance = await WebAssembly.instantiate(message.wasm, {
        env: { now }
    });
    memory = instance.exports.memory;
    return instance.exports;
}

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

    if (helperCount > 0) {
        engine.tinyasr_set_parallel_for(
            pointer,
            engine.tinyasr_web_parallel_for(),
            0,
            helperCount + 1
        );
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
            engine = await initializeEngine(message);
            self.postMessage({ type: "ready", threads: helperCount + 1 });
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
