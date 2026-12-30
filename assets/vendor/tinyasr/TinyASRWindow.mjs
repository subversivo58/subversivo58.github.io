/**
 * @file TinyASRWindow.mjs
 * @description Isolated-window controller for multithreaded TinyASR recognition.
 * @license Apache-2.0
 * @see https://github.com/dkaraush/tinyasr/blob/c2e03f26442ab2e4b9e14c3919a85eede2f86d84/LICENSE
 */

import TinyASR from "./TinyASR.mjs";

const channelId = new URL(location.href).searchParams.get("channel");
const status = document.getElementById("status");

if (!channelId || typeof BroadcastChannel !== "function") {
    throw new Error("TinyASR communication channel is unavailable.");
}

const channel = new BroadcastChannel(`tinyasr-${channelId}`);
const recognition = new TinyASR({
    onEvents: events => channel.postMessage({ type: "events", events }),
    onState: state => {
        if (status) {
            status.textContent = state === "ready"
                ? `ready · ${recognition.threads} threads`
                : state;
        }
        channel.postMessage({
            type: "state",
            state,
            threads: state === "ready" ? recognition.threads : undefined
        });
    },
    onError: error => {
        channel.postMessage({ type: "error", message: error.message });
    }
});

channel.postMessage({ type: "ready" });

channel.addEventListener("message", async event => {
    const message = event.data || {};

    try {
        if (message.type === "start") {
            await recognition.start();
            channel.postMessage({ type: "started" });
        } else if (message.type === "stop") {
            await recognition.stop();
            channel.postMessage({ type: "stopped" });
        } else if (message.type === "close") {
            await recognition.destroy();
            channel.postMessage({ type: "closed" });
            channel.close();
            window.close();
        }
    } catch (error) {
        channel.postMessage({ type: "error", message: error.message });
    }
});

window.addEventListener("pagehide", () => {
    channel.postMessage({ type: "closed" });
    channel.close();
    recognition.destroy().catch(() => {});
});
