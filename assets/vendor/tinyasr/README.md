# TinyASR

Third-party speech-recognition components and the blog integration layer.

- Upstream project: https://github.com/dkaraush/tinyasr
- Upstream web demo: https://dkaraush.github.io/tinyasr/web/
- Imported upstream revision: `c2e03f26442ab2e4b9e14c3919a85eede2f86d84`
- Upstream implementation license: Apache-2.0 (see [LICENSE](./LICENSE)).
- Portuguese model: `en-es-it-pt.tzf.gz`.
- Voice activity detection: Silero VAD, MIT license (see [SILERO-LICENSE](./SILERO-LICENSE)).

## Runtime assets

- `tinyasr.wasm` — WebAssembly recognition engine.
- `en-es-it-pt.tzf.gz` — multilingual model containing Portuguese.
- `silero_vad.onnx.gz` — Silero voice activity detection model.

## JavaScript modules

- `TinyASR.worker.mjs` — recognition worker adapted from the upstream demo. It retains the streaming recognition path and omits language identification, file transcription, and multithread helpers.
- `TinyASRAudioProcessor.mjs` — standalone AudioWorklet module extracted from the demo's inline audio processor.
- `TinyASRRuntime.mjs` — browser runtime adapter derived from the demo. It loads the engine/model, manages microphone capture, and streams 16 kHz audio to the worker.
- `TinyASR.mjs` — original blog integration entry point. It is intentionally a thin import/export facade and uses the blog's MIT license.

The adapted upstream JavaScript modules retain the TinyASR Apache-2.0 licensing and identify their upstream source. The blog facade is original project code and does not contain copied upstream implementation.

## Scope

Only browser runtime components required for live Portuguese speech recognition in the editor are kept here. Language identification, unrelated language models, file transcription UI, training sources, and native build sources are excluded. The optional `tinypar.tpar.gz` asset is not currently included or loaded.
