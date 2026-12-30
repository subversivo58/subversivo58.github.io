/**
 * @file TinyASRAudioProcessor.mjs
 * @description 16 kHz mono audio resampler adapted from the TinyASR web demo.
 * @license Apache-2.0
 * @see https://github.com/dkaraush/tinyasr
 * @see https://github.com/dkaraush/tinyasr/blob/c2e03f26442ab2e4b9e14c3919a85eede2f86d84/LICENSE
 *
 * This file was adapted from the upstream browser demonstration for modular use.
 * Changes: extracted the inline AudioWorkletProcessor into a standalone module.
 */

class TinyASRAudioProcessor extends AudioWorkletProcessor {
    constructor() {
        super();
        this.ratio = sampleRate / 16000;
        this.position = 0;
        this.previous = 0;
        this.previousInput = 0;
        this.output = [];
    }

    process(inputs) {
        const channel = inputs[0]?.[0];
        if (!channel) return true;

        const ratio = this.ratio;
        const length = channel.length;
        const samples = new Float32Array(length);

        for (let index = 0; index < length; index++) {
            const before = index > 0 ? channel[index - 1] : this.previous;
            const current = channel[index];
            const after = index + 1 < length ? channel[index + 1] : current;
            samples[index] = ratio >= 2
                ? (before + current + after) / 3
                : current;
        }

        let position = this.position;

        while (position < length - 1) {
            const index = Math.floor(position);
            const fraction = position - index;
            const before = index < 0 ? this.previousInput : samples[index];
            this.output.push(before + (samples[index + 1] - before) * fraction);
            position += ratio;
        }

        this.position = position - length;
        this.previous = channel[length - 1];
        this.previousInput = samples[length - 1];

        if (this.output.length >= 640) {
            const chunk = Float32Array.from(this.output);
            this.output = [];
            this.port.postMessage(chunk, [chunk.buffer]);
        }

        return true;
    }
}

registerProcessor("tinyasr-audio", TinyASRAudioProcessor);
