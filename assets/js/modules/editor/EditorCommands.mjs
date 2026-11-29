/**
 * @file EditorCommands.mjs
 * @description Toolbar formatting commands, inline/block code, link & table inline bars, keyboard shortcuts, and paste handling.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */

import { sanitizePastedHTML } from './EditorSanitizer.mjs'

/**
 * Applies a document command to the content area.
 * @param {Object} editor
 * @param {string} command - Command name for execCommand.
 * @param {string|null} [value=null] - Command value.
 */
export const applyCommand = (editor, command, value = null) => {
    if (editor.sourceMode) return
    editor.elements.content.focus()
    editor.restoreSelection()
    try {
        document.execCommand(command, false, value)
    } catch {
    }
    editor.saveSelection()
    editor.markAsChanged()
    editor.updateDerivedMetadata()
    if (editor.previewVisible) editor.updatePreview()
    refreshToolbarState(editor)
}

/**
 * Applies a block tag (for example h2, p or blockquote) to the current selection.
 * @param {Object} editor
 * @param {string} tag
 */
export const applyBlockTag = (editor, tag) => {
    if (editor.sourceMode) return
    editor.elements.content.focus()
    editor.restoreSelection()

    if (tag === 'pre') {
        insertCodeBlock(editor)
        return
    }

    const formatValue = /^h[1-6]|p|blockquote$/i.test(tag) ? `<${tag.toLowerCase()}>` : '<p>'
    try {
        document.execCommand('formatBlock', false, formatValue)
    } catch {
        // Simple fallback
    }
    editor.saveSelection()
    editor.markAsChanged()
    editor.updateDerivedMetadata()
    if (editor.previewVisible) editor.updatePreview()
    refreshToolbarState(editor)
}

/**
 * Runs the toolbar action with the given name.
 * @param {Object} editor
 * @param {string} action - Action name, such as undo, redo or bold.
 */
export const applyToolbarAction = (editor, action) => {
    if (editor.sourceMode) return

    switch (action) {
        case 'undo':
            applyCommand(editor, 'undo')
            break
        case 'redo':
            applyCommand(editor, 'redo')
            break
        case 'bold':
            applyCommand(editor, 'bold')
            break
        case 'italic':
            applyCommand(editor, 'italic')
            break
        case 'underline':
            applyCommand(editor, 'underline')
            break
        case 'strike':
            applyCommand(editor, 'strikeThrough')
            break
        case 'clear-format':
            applyCommand(editor, 'removeFormat')
            break
        case 'unordered-list':
            applyCommand(editor, 'insertUnorderedList')
            break
        case 'ordered-list':
            applyCommand(editor, 'insertOrderedList')
            break
        case 'align-left':
            applyCommand(editor, 'justifyLeft')
            break
        case 'align-center':
            applyCommand(editor, 'justifyCenter')
            break
        case 'align-right':
            applyCommand(editor, 'justifyRight')
            break
        case 'align-justify':
            applyCommand(editor, 'justifyFull')
            break
        case 'quote':
            applyBlockTag(editor, 'blockquote')
            break
        case 'code':
            insertCodeBlock(editor)
            break
        case 'inline-code':
            toggleInlineCode(editor)
            break
        case 'hr':
            applyCommand(editor, 'insertHorizontalRule')
            break
        case 'link':
            openLinkBar(editor)
            break
        case 'table':
            editor.saveSelection()
            editor.elements.linkBar.hidden = true
            editor.elements.tableBar.hidden = !editor.elements.tableBar.hidden
            break
    }
}

/**
 * Wraps the selection in an inline code element, or removes it when already applied.
 * @param {Object} editor
 */
export const toggleInlineCode = editor => {
    editor.elements.content.focus()
    editor.restoreSelection()
    const selection = window.getSelection()
    if (!selection || !selection.rangeCount) return
    const range = selection.getRangeAt(0)
    if (!editor.elements.content.contains(range.commonAncestorContainer)) return

    const existingCode = (range.commonAncestorContainer.nodeType === 1
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement
    )?.closest('code')

    if (existingCode && !existingCode.closest('pre')) {
        const text = document.createTextNode(existingCode.textContent || '')
        existingCode.replaceWith(text)
    } else {
        const code = document.createElement('code')
        if (range.collapsed) {
            code.textContent = 'code'
            range.insertNode(code)
            range.selectNodeContents(code)
        } else {
            const text = range.toString()
            range.deleteContents()
            code.textContent = text
            range.insertNode(code)
            range.setStartAfter(code)
            range.collapse(true)
        }
        selection.removeAllRanges()
        selection.addRange(range)
    }

    editor.saveSelection()
    editor.markAsChanged()
    if (editor.previewVisible) editor.updatePreview()
}

/**
 * Inserts a code block with the selected text, or a placeholder when nothing is selected.
 * @param {Object} editor
 */
export const insertCodeBlock = editor => {
    editor.elements.content.focus()
    editor.restoreSelection()
    const selection = window.getSelection()
    const selected = selection?.toString() || '// code'

    const pre = document.createElement('pre')
    const code = document.createElement('code')
    code.textContent = selected
    pre.appendChild(code)

    const after = document.createElement('p')
    after.innerHTML = '<br>'

    if (selection && selection.rangeCount) {
        const range = selection.getRangeAt(0)
        range.deleteContents()
        range.insertNode(after)
        range.insertNode(pre)
        const inside = document.createRange()
        inside.selectNodeContents(code)
        selection.removeAllRanges()
        selection.addRange(inside)
    } else {
        editor.elements.content.append(pre, after)
    }

    editor.highlightEditorCodeBlocks({ preserveCaret: true })
    editor.saveSelection()
    editor.markAsChanged()
    if (editor.previewVisible) editor.updatePreview()
}

/**
 * Applies a font size from the allowed list (12px to 32px).
 * @param {Object} editor
 * @param {string} size
 */
export const applyFontSize = (editor, size) => {
    const allowed = ['12px', '14px', '16px', '18px', '20px', '24px', '28px', '32px']
    if (!allowed.includes(size) || editor.sourceMode) return

    editor.elements.content.focus()
    editor.restoreSelection()

    const selection = window.getSelection()
    if (!selection || !selection.rangeCount) return
    const range = selection.getRangeAt(0)
    if (!editor.elements.content.contains(range.commonAncestorContainer)) return

    const span = document.createElement('span')
    span.style.fontSize = size

    if (range.collapsed) {
        span.textContent = '\u200B'
        range.insertNode(span)
        range.setStart(span.firstChild, 1)
        range.collapse(true)
    } else {
        const frag = range.extractContents()
        span.appendChild(frag)
        range.insertNode(span)
        range.selectNodeContents(span)
    }

    selection.removeAllRanges()
    selection.addRange(range)
    editor.saveSelection()
    editor.markAsChanged()
    if (editor.previewVisible) editor.updatePreview()
}

/**
 * Opens the link bar, pre-filled from the link under the selection.
 * @param {Object} editor
 */
export const openLinkBar = editor => {
    editor.saveSelection()
    const selection = window.getSelection()
    const anchor = selection?.anchorNode
        ? (selection.anchorNode.nodeType === 1 ? selection.anchorNode : selection.anchorNode.parentElement)?.closest('a')
        : null

    editor.elements.tableBar.hidden = true
    editor.elements.linkBar.hidden = false
    editor.elements.linkUrl.value = anchor ? (anchor.getAttribute('href') || '') : 'https://'
    editor.elements.linkText.value = anchor ? (anchor.textContent || '') : (selection?.toString() || '')
    editor.elements.linkBlank.checked = anchor ? anchor.getAttribute('target') === '_blank' : true
    editor.elements.linkRemove.hidden = !anchor
    editor.elements.linkUrl.focus()
}

/**
 * Creates or updates a link from the values in the link bar.
 * @param {Object} editor
 */
export const applyLinkFromBar = editor => {
    const rawUrl = (editor.elements.linkUrl.value || '').trim()
    const label = (editor.elements.linkText.value || '').trim()
    const openBlank = editor.elements.linkBlank.checked

    if (!rawUrl || !/^(https?:\/\/|\/|mailto:|#)/i.test(rawUrl)) {
        editor.elements.linkUrl.focus()
        return
    }

    editor.elements.content.focus()
    editor.restoreSelection()

    const selection = window.getSelection()
    if (!selection || !selection.rangeCount) return
    const range = selection.getRangeAt(0)
    const existing = (range.commonAncestorContainer.nodeType === 1
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement
    )?.closest('a')

    if (existing) {
        existing.setAttribute('href', rawUrl)
        if (label) existing.textContent = label
        if (openBlank) {
            existing.setAttribute('target', '_blank')
            existing.setAttribute('rel', 'nofollow noopener noreferrer')
            existing.classList.add('ext-link-icon')
        } else {
            existing.removeAttribute('target')
            existing.removeAttribute('rel')
            existing.classList.remove('ext-link-icon')
        }
    } else {
        const anchor = document.createElement('a')
        anchor.setAttribute('href', rawUrl)
        anchor.textContent = label || range.toString() || rawUrl
        if (openBlank) {
            anchor.setAttribute('target', '_blank')
            anchor.setAttribute('rel', 'nofollow noopener noreferrer')
            anchor.classList.add('ext-link-icon')
        }
        range.deleteContents()
        range.insertNode(anchor)
        range.setStartAfter(anchor)
        range.collapse(true)
        selection.removeAllRanges()
        selection.addRange(range)
    }

    editor.elements.linkBar.hidden = true
    editor.saveSelection()
    editor.markAsChanged()
    if (editor.previewVisible) editor.updatePreview()
}

/**
 * Removes the link at the current selection.
 * @param {Object} editor
 */
export const removeLinkAtSelection = editor => {
    editor.elements.content.focus()
    editor.restoreSelection()
    const selection = window.getSelection()
    const anchor = selection?.anchorNode
        ? (selection.anchorNode.nodeType === 1 ? selection.anchorNode : selection.anchorNode.parentElement)?.closest('a')
        : null

    if (anchor) {
        const text = document.createTextNode(anchor.textContent || '')
        anchor.replaceWith(text)
        editor.markAsChanged()
        if (editor.previewVisible) editor.updatePreview()
    }
    editor.elements.linkBar.hidden = true
}

/**
 * Inserts a table with the rows and columns from the table bar.
 * @param {Object} editor
 */
export const insertTableFromBar = editor => {
    const rows = Math.min(20, Math.max(1, Number(editor.elements.tableRows.value) || 3))
    const cols = Math.min(10, Math.max(1, Number(editor.elements.tableCols.value) || 3))

    const table = document.createElement('table')
    table.className = 'table table-bordered table-sm'

    const thead = document.createElement('thead')
    const headRow = document.createElement('tr')
    for (let c = 0; c < cols; c++) {
        const th = document.createElement('th')
        th.scope = 'col'
        th.textContent = `Col ${c + 1}`
        headRow.appendChild(th)
    }
    thead.appendChild(headRow)
    table.appendChild(thead)

    if (rows > 1) {
        const tbody = document.createElement('tbody')
        for (let r = 1; r < rows; r++) {
            const tr = document.createElement('tr')
            for (let c = 0; c < cols; c++) {
                const td = document.createElement('td')
                td.innerHTML = '<br>'
                tr.appendChild(td)
            }
            tbody.appendChild(tr)
        }
        table.appendChild(tbody)
    }

    editor.elements.content.focus()
    editor.restoreSelection()

    const selection = window.getSelection()
    const after = document.createElement('p')
    after.innerHTML = '<br>'

    if (selection && selection.rangeCount) {
        const range = selection.getRangeAt(0)
        range.deleteContents()
        range.insertNode(after)
        range.insertNode(table)
    } else {
        editor.elements.content.append(table, after)
    }

    editor.elements.tableBar.hidden = true
    editor.saveSelection()
    editor.markAsChanged()
    if (editor.previewVisible) editor.updatePreview()
}

/**
 * Handles keyboard shortcuts and Enter/Tab behavior in the content area.
 * @param {Object} editor
 * @param {KeyboardEvent} event
 */
export const handleKeyDown = (editor, event) => {
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey) {
        const key = event.key.toLowerCase()
        if (key === 'b') {
            event.preventDefault()
            applyToolbarAction(editor, 'bold')
            return
        }
        if (key === 'i') {
            event.preventDefault()
            applyToolbarAction(editor, 'italic')
            return
        }
        if (key === 'u') {
            event.preventDefault()
            applyToolbarAction(editor, 'underline')
            return
        }
        if (key === 'k') {
            event.preventDefault()
            openLinkBar(editor)
            return
        }
    }

    if (event.key === 'Delete' || event.key === 'Backspace') {
        if (editor.selectedImage) {
            event.preventDefault()
            editor.deleteSelectedImage()
            return
        }
    }

    if (event.key === 'Tab') {
        const selection = window.getSelection()
        const pre = selection?.anchorNode
            ? (selection.anchorNode.nodeType === 1 ? selection.anchorNode : selection.anchorNode.parentElement)?.closest('pre')
            : null
        if (pre) {
            event.preventDefault()
            document.execCommand('insertText', false, '    ')
            editor.markAsChanged()
            editor.scheduleCodeHighlight()
            if (editor.previewVisible) editor.updatePreview()
        }
        return
    }

    if (event.key === 'Enter') {
        const selection = window.getSelection()
        const pre = selection?.anchorNode
            ? (selection.anchorNode.nodeType === 1 ? selection.anchorNode : selection.anchorNode.parentElement)?.closest('pre')
            : null
        if (pre) {
            event.preventDefault()
            if (event.ctrlKey || event.metaKey || event.shiftKey) {
                let next = pre.nextElementSibling
                if (!next) {
                    next = document.createElement('p')
                    next.innerHTML = '<br>'
                    pre.after(next)
                }
                const exitRange = document.createRange()
                exitRange.selectNodeContents(next)
                exitRange.collapse(true)
                selection.removeAllRanges()
                selection.addRange(exitRange)
                editor.saveSelection()
            } else {
                document.execCommand('insertText', false, '\n')
                editor.markAsChanged()
                editor.scheduleCodeHighlight()
                if (editor.previewVisible) editor.updatePreview()
            }
        }
    }
}

/**
 * Handles paste events inside the editor.
 * @param {Object} editor
 * @param {ClipboardEvent} event
 * @return {Promise<void>}
 */
export const handlePaste = async (editor, event) => {
    const clipboard = event.clipboardData
    if (!clipboard) return

    const selection = window.getSelection()
    const insidePre = selection?.anchorNode
        ? (selection.anchorNode.nodeType === 1 ? selection.anchorNode : selection.anchorNode.parentElement)?.closest('pre')
        : null
    if (insidePre && editor.elements.content.contains(insidePre)) {
        const plain = clipboard.getData('text/plain')
        if (plain !== undefined) {
            event.preventDefault()
            document.execCommand('insertText', false, String(plain).replace(/\r\n?/g, '\n'))
            editor.saveSelection()
            editor.markAsChanged()
            editor.highlightEditorCodeBlocks({ preserveCaret: true })
            editor.updateDerivedMetadata()
            if (editor.previewVisible) editor.updatePreview()
            return
        }
    }

    const imageFiles = Array.from(clipboard.files || []).filter(
        file => file.type && file.type.startsWith('image/')
    )
    if (imageFiles.length) {
        event.preventDefault()
        await editor.insertImages(imageFiles)
        return
    }

    const html = clipboard.getData('text/html')
    if (html) {
        event.preventDefault()
        const clean = sanitizePastedHTML(html)
        document.execCommand('insertHTML', false, clean)
        editor.highlightEditorCodeBlocks({ preserveCaret: true })
        editor.saveSelection()
        editor.markAsChanged()
        editor.updateDerivedMetadata()
        if (editor.previewVisible) editor.updatePreview()
    }
}

/**
 * Updates the toolbar buttons to reflect the formats at the caret.
 * @param {Object} editor
 */
export const refreshToolbarState = editor => {
    if (editor.sourceMode) return
    const commands = {
        bold: 'bold',
        italic: 'italic',
        underline: 'underline',
        strike: 'strikeThrough',
        'unordered-list': 'insertUnorderedList',
        'ordered-list': 'insertOrderedList'
    }

    for (const [action, cmd] of Object.entries(commands)) {
        const btn = editor.elements.toolbar.querySelector(`[data-editor-action="${action}"]`)
        if (!btn) continue
        try {
            btn.classList.toggle('active', document.queryCommandState(cmd))
        } catch {
        }
    }

    if (editor.elements.blockFormat) {
        try {
            const block = String(document.queryCommandValue('formatBlock') || 'p')
                .replace(/[<>]/g, '')
                .toLowerCase()
            if (editor.elements.blockFormat.querySelector(`option[value="${block}"]`)) {
                editor.elements.blockFormat.value = block
            }
        } catch {
        }
    }
}
