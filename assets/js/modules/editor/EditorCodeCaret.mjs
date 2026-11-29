/**
 * @file EditorCodeCaret.mjs
 * @description Caret offset measurement/restoration inside code blocks and debounced syntax highlighting for the WYSIWYG editor.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */

import { highlightCodeBlocks } from '../lib/Highlight.mjs'

/**
 * Measures the caret position inside a code block as character offsets.
 * @param {HTMLElement} codeEl - Code element.
 * @return {{start: number, end: number}|null} null when the caret is outside the code element.
 */
export const measureCaretInCode = codeEl => {
    const selection = window.getSelection()
    if (!selection || !selection.rangeCount) return null
    const range = selection.getRangeAt(0)
    if (!codeEl.contains(range.startContainer) || !codeEl.contains(range.endContainer)) {
        return null
    }

    const offsetAt = (targetNode, targetOffset) => {
        let count = 0
        let done = false
        const walk = node => {
            if (done) return
            if (node === targetNode) {
                if (node.nodeType === Node.TEXT_NODE) {
                    count += Math.min(targetOffset, (node.nodeValue || '').length)
                } else {
                    const children = Array.from(node.childNodes)
                    for (let idx = 0; idx < Math.min(targetOffset, children.length); idx++) {
                        walk(children[idx])
                        if (done) return
                    }
                }
                done = true
                return
            }
            if (node.nodeType === Node.TEXT_NODE) {
                count += (node.nodeValue || '').length
                return
            }
            if (node.nodeType === Node.ELEMENT_NODE) {
                const tag = node.tagName.toUpperCase()
                if (tag === 'BR') {
                    count += 1
                    return
                }
                for (const child of node.childNodes) {
                    walk(child)
                    if (done) return
                }
            }
        }
        walk(codeEl)
        return count
    }

    return {
        start: offsetAt(range.startContainer, range.startOffset),
        end: offsetAt(range.endContainer, range.endOffset)
    }
}

/**
 * Restores the caret in a code block from offsets created by measureCaretInCode.
 * @param {HTMLElement} codeEl - Code element.
 * @param {{start: number, end: number}|null} offsets
 */
export const restoreCaretInCode = (codeEl, offsets) => {
    if (!offsets) return
    const selection = window.getSelection()
    if (!selection) return

    const locate = charIndex => {
        let remaining = Math.max(0, charIndex)
        let lastText = null
        const walker = document.createTreeWalker(codeEl, NodeFilter.SHOW_TEXT)
        let node
        while ((node = walker.nextNode())) {
            lastText = node
            const len = (node.nodeValue || '').length
            if (remaining <= len) {
                return { node, offset: remaining }
            }
            remaining -= len
        }
        if (lastText) {
            return { node: lastText, offset: (lastText.nodeValue || '').length }
        }
        return { node: codeEl, offset: codeEl.childNodes.length }
    }

    const startPos = locate(offsets.start)
    const endPos = locate(offsets.end)
    const range = document.createRange()
    range.setStart(startPos.node, startPos.offset)
    range.setEnd(endPos.node, endPos.offset)
    selection.removeAllRanges()
    selection.addRange(range)
}

/**
 * Applies syntax highlighting to code blocks in the editor while optionally preserving the caret.
 * @param {Object} editor - WysiwygEditor instance.
 * @param {Object} [options={}]
 * @param {boolean} [options.preserveCaret=true]
 */
export const highlightEditorCodeBlocks = (editor, { preserveCaret = true } = {}) => {
    const content = editor.elements.content
    if (!content || editor.sourceMode) return

    const selection = window.getSelection()
    const activeCode = preserveCaret && selection?.rangeCount
        ? (selection.anchorNode?.nodeType === 1
            ? selection.anchorNode
            : selection.anchorNode?.parentElement)?.closest('pre > code')
        : null

    const caretOffsets = activeCode && content.contains(activeCode)
        ? measureCaretInCode(activeCode)
        : null

    highlightCodeBlocks(content, {
        autoDetect: true,
        normalizeBarePre: true
    })

    if (activeCode && caretOffsets && content.contains(activeCode)) {
        restoreCaretInCode(activeCode, caretOffsets)
        editor.saveSelection()
    }
}

/**
 * Schedules a debounced code highlighting pass on the editor content.
 * @param {Object} editor - WysiwygEditor instance.
 */
export const scheduleCodeHighlight = editor => {
    if (editor.highlightTimer) {
        clearTimeout(editor.highlightTimer)
    }
    if (!editor.elements.content || editor.sourceMode || !editor.elements.content.querySelector('pre')) {
        return
    }
    editor.highlightTimer = setTimeout(() => {
        editor.highlightTimer = null
        highlightEditorCodeBlocks(editor, { preserveCaret: true })
    }, 140)
}
