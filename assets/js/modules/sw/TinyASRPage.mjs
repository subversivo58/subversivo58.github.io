/**
 * @file TinyASRPage.mjs
 * @description Serves the isolated document used by TinyASR multithreaded recognition.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2026 Lauro Moraes - [https://github.com/subversivo58]
 */

const TinyASRHTML = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>TinyASR recognition</title>
</head>
<body>
    <p id="status">Preparing speech recognition…</p>
    <script type="module" src="/assets/vendor/tinyasr/TinyASRWindow.mjs"></script>
</body>
</html>`;

/**
 * Returns the isolated TinyASR document.
 * @return {Response}
 */
function handleTinyASRPage() {
    return new Response(TinyASRHTML, {
        headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
            "Cross-Origin-Opener-Policy": "same-origin",
            "Cross-Origin-Embedder-Policy": "require-corp"
        }
    });
}

export { handleTinyASRPage };
