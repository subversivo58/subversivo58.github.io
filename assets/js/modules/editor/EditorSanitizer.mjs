/**
 * @file EditorSanitizer.mjs
 * @description HTML sanitization, picture-to-img editor unwrapping, plain-text extraction, automatic summary, and media hash extraction.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */

import { stripCodeHighlight, readCodeText } from '../lib/Highlight.mjs'
import { ALLOWED_TAGS } from './EditorConstants.mjs'

/**
 * Removes unsafe or unsupported nodes from pasted HTML.
 * @param {string} rawHtml
 * @return {string} The sanitized HTML string.
 */
export const sanitizePastedHTML = rawHtml => {
    const parser = new DOMParser()
    const doc = parser.parseFromString(String(rawHtml || ''), 'text/html')
    const fragment = document.createDocumentFragment()

    const walk = (node, targetParent) => {
        for (const child of Array.from(node.childNodes)) {
            if (child.nodeType === Node.TEXT_NODE) {
                targetParent.appendChild(document.createTextNode(child.textContent))
                continue
            }
            if (child.nodeType !== Node.ELEMENT_NODE) continue

            const tag = child.tagName.toUpperCase()
            if (/^(SCRIPT|STYLE|META|LINK|XML|OBJECT|EMBED|IFRAME|NOSCRIPT|O:P)$/i.test(tag)) {
                continue
            }

            if (!ALLOWED_TAGS.has(tag)) {
                walk(child, targetParent)
                continue
            }

            if (tag === 'PRE') {
                const cleanPre = document.createElement('pre')
                const innerCode = child.querySelector('code')
                const langMatch = /(?:^|\s)(language-\S+)/.exec(innerCode?.className || '')
                const cleanCode = document.createElement('code')
                if (langMatch) {
                    cleanCode.className = langMatch[1]
                }
                cleanCode.textContent = readCodeText(innerCode || child)
                cleanPre.appendChild(cleanCode)
                targetParent.appendChild(cleanPre)
                continue
            }

            const cleanEl = document.createElement(tag.toLowerCase())

            if (tag === 'A') {
                const href = child.getAttribute('href') || ''
                if (/^(https?:\/\/|\/|mailto:|#)/i.test(href)) {
                    cleanEl.setAttribute('href', href)
                    if (href.startsWith('http')) {
                        cleanEl.setAttribute('target', '_blank')
                        cleanEl.setAttribute('rel', 'nofollow noopener noreferrer')
                        cleanEl.classList.add('ext-link-icon')
                    }
                }
            } else if (tag === 'IMG') {
                const src = child.getAttribute('data-src') || child.getAttribute('src') || ''
                if (/^(https?:\/\/|\/assets\/|blob:)/i.test(src)) {
                    cleanEl.setAttribute('src', src)
                    cleanEl.setAttribute('alt', child.getAttribute('alt') || '')
                    cleanEl.className = 'img-fluid'
                    if (child.dataset.mediaHash) {
                        cleanEl.dataset.mediaHash = child.dataset.mediaHash
                    }
                } else {
                    continue
                }
            } else if (tag === 'TABLE') {
                cleanEl.className = 'table table-bordered table-sm'
            }

            walk(child, cleanEl)
            targetParent.appendChild(cleanEl)
        }
    }

    walk(doc.body, fragment)
    const holder = document.createElement('div')
    holder.appendChild(fragment)
    return holder.innerHTML
}

/**
 * Normalizes published picture/lazy images and code blocks for editable mode.
 * @param {string} html
 * @return {string}
 */
export const unwrapPicturesForEditor = html => {
    const parser = new DOMParser()
    const doc = parser.parseFromString(html, 'text/html')

    doc.querySelectorAll('pre').forEach(pre => {
        const code = pre.querySelector('code')
        if (code) {
            code.textContent = readCodeText(code)
        } else {
            const newCode = doc.createElement('code')
            newCode.textContent = readCodeText(pre)
            pre.replaceChildren(newCode)
        }
    })
    stripCodeHighlight(doc.body)

    doc.querySelectorAll('img').forEach(img => {
        const dataSrc = img.getAttribute('data-src')
        if (dataSrc && (!img.getAttribute('src') || img.getAttribute('src').includes('1x1.gif'))) {
            img.setAttribute(
                'src',
                dataSrc.startsWith('/') || dataSrc.startsWith('http') || dataSrc.startsWith('blob:')
                    ? dataSrc
                    : `/${dataSrc.replace(/^\/+/, '')}`
            )
        }
        img.removeAttribute('data-lazy-target')
        img.removeAttribute('loading')
        img.classList.remove('lazy-isloaded')
    })

    return doc.body.innerHTML
}

/**
 * Extracts normalized plain text from either the HTML source field or contenteditable surface.
 * @param {Object} options
 * @param {boolean} options.sourceMode
 * @param {HTMLTextAreaElement|null} [options.htmlSourceEl]
 * @param {HTMLElement|null} [options.contentEl]
 * @return {string}
 */
export const extractPlainText = ({ sourceMode, htmlSourceEl, contentEl }) => {
    const source = sourceMode
        ? (() => {
            const tmp = document.createElement('div')
            tmp.innerHTML = htmlSourceEl?.value || ''
            return tmp.textContent || ''
        })()
        : (contentEl?.textContent || '')

    return source.replace(/\s+/g, ' ').trim()
}

/**
 * Builds a summary of up to 160 characters from plain text, cut at a word boundary.
 * @param {string} text
 * @param {number} [limit=160]
 * @return {string}
 */
export const buildAutomaticSummary = (text, limit = 160) => {
    if (!text) return ''
    if (text.length <= limit) return text
    const excerpt = text.slice(0, limit + 1)
    const lastSpace = excerpt.lastIndexOf(' ')
    return (lastSpace > 0 ? excerpt.slice(0, lastSpace) : excerpt.slice(0, limit)).trim()
}

/**
 * Extracts the image hashes referenced in an HTML string.
 * @param {string} html
 * @return {Set<string>}
 */
export const extractHashesFromHTML = html => {
    const hashes = new Set()
    const pattern = /data-media-hash="([A-Za-z0-9_-]+)"/g
    let match
    while ((match = pattern.exec(String(html || ''))) !== null) {
        hashes.add(match[1])
    }
    return hashes
}
