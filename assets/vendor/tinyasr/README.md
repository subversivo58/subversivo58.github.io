# TinyASR

Third-party speech-recognition components for the blog editor.

- Upstream project: https://github.com/dkaraush/tinyasr
- Upstream web demo: https://dkaraush.github.io/tinyasr/web/
- Imported upstream revision: `c2e03f26442ab2e4b9e14c3919a85eede2f86d84`
- TinyASR license: Apache-2.0 (see [LICENSE](./LICENSE)).
- Portuguese model: `en-es-it-pt.tzf.gz`.
- Voice activity detection: Silero VAD, MIT license.

Runtime assets included:
- `tinyasr.wasm`
- `en-es-it-pt.tzf.gz`
- `silero_vad.onnx.gz`

Only the browser runtime assets required by the editor are kept here. Unrelated language models, training sources, and native build sources are excluded.
