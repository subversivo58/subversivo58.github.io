/**
 * @file WysiwygEditor.mjs
 * @description Native WYSIWYG editor facade delegating commands, media, drafts, code caret, sanitization, and speech to dedicated modules.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
import _ from "../helpers/Exporter.mjs";
import PostManager from './PostManager.mjs'
import UnicodePicker from '../editors/UnicodePicker.mjs'
import AdminPosts from './AdminPosts.mjs'
import ImageProcessor from '../lib/ImageProcessor.mjs'
import {
    highlightCodeBlocks,
    stripCodeHighlight,
    readCodeText
} from '../lib/Highlight.mjs'
import { DRAFTS_STORE, AUTOSAVE_KEY } from '../editor/EditorConstants.mjs'
import {
    sanitizePastedHTML,
    unwrapPicturesForEditor,
    extractPlainText,
    buildAutomaticSummary,
    extractHashesFromHTML
} from '../editor/EditorSanitizer.mjs'
import {
    measureCaretInCode,
    restoreCaretInCode,
    highlightEditorCodeBlocks,
    scheduleCodeHighlight
} from '../editor/EditorCodeCaret.mjs'
import * as EditorCommands from '../editor/EditorCommands.mjs'
import * as EditorMedia from '../editor/EditorMedia.mjs'
import * as EditorDrafts from '../editor/EditorDrafts.mjs'
import * as EditorSpeech from '../editor/EditorSpeech.mjs'

class WysiwygEditor {
    /**
     * Creates the editor.
     * @param {Object} [options={}]
     * @param {Object} [options.permissions] - Permissions manager.
     * @param {HTMLElement} [options.root] - Root element.
     * @param {PostManager} [options.postManager] - Post manager used for slugs and drafts.
     */
    constructor(options = {}) {
        this.options = options
        this.permissions = options.permissions || null
        this.root = options.root || null
        this.analytics = options.analytics || null
        this.getLanguage = typeof options.getLanguage === 'function' ? options.getLanguage : null
        this.postManager = options.postManager || new PostManager({
            analytics: this.analytics,
            getLanguage: this.getLanguage
        })
        this.imageProcessor = options.imageProcessor || new ImageProcessor({ auto: true })
        this.onCreate = options.onCreate || (() => {})
        this.onStatus = options.onStatus || (() => {})
        this.translate = options.translate || (() => {})
        this.getAuthorId = options.getAuthorId || (() => '')
        this.db = options.db || null

        this.elements = {}
        this.hasChanges = false
        this.currentDraftKey = null
        this.slugManual = false

        this.summaryManual = false
        this.autoSummary = ''
        this.readingTime = 1
        this.wordCount = 0

        this._queue = Promise.resolve()
        this._pendingInserts = 0
        this.isGenerating = false

        this.mediaURLs = new Map()
        this.mediaLoading = new Set()
        this.mediaMissing = new Set()

        this.autoSaveTimer = null
        this.autoSaveInterval = 15000

        this.previewVisible = false
        this.sourceMode = false

        this.selectedImage = null
        this.savedRange = null
        this.highlightTimer = null

        this.recognition = null
        this.isRecognizing = false
        this.recognitionLastLength = 0

        this.isMounted = false
    }

    /**
     * Mounts the editor on the root element and binds its events.
     * @param {HTMLElement} [root=this.root]
     * @return {boolean} false when no root element is given.
     */
    mount(root = this.root) {
        if (!root) {
            console.error('[WysiwygEditor]: Root element not provided.')
            return false
        }

        this.root = root

        this.elements = {
            editor: this.root.querySelector('.wysiwyg-editor'),
            status: this.root.querySelector('#post-editor-status'),
            readingBadge: this.root.querySelector('#post-reading-badge'),
            title: this.root.querySelector('#post-title'),
            slug: this.root.querySelector('#post-slug'),
            slugLock: this.root.querySelector('#post-slug-lock'),
            slugPreview: this.root.querySelector('#post-slug-preview'),
            summary: this.root.querySelector('#post-summary'),
            summaryRestore: this.root.querySelector('#post-summary-restore'),
            content: this.root.querySelector('#post-content'),
            htmlSource: this.root.querySelector('#post-html-source'),
            tags: this.root.querySelector('#post-tags'),

            toolbar: this.root.querySelector('#post-editor-toolbar'),
            blockFormat: this.root.querySelector('#post-block-format'),
            fontSize: this.root.querySelector('#post-font-size'),
            foreColor: this.root.querySelector('#post-fore-color'),
            backColor: this.root.querySelector('#post-back-color'),
            addImage: this.root.querySelector('#post-add-image'),
            imageInput: this.root.querySelector('#post-image-input'),
            microphone: this.root.querySelector('#post-microphone'),
            emojiButton: this.root.querySelector('#post-emoji-button'),
            sourceToggle: this.root.querySelector('#post-source-toggle'),

            linkBar: this.root.querySelector('#wysiwyg-link-bar'),
            linkUrl: this.root.querySelector('#wysiwyg-link-url'),
            linkText: this.root.querySelector('#wysiwyg-link-text'),
            linkBlank: this.root.querySelector('#wysiwyg-link-blank'),
            linkApply: this.root.querySelector('#wysiwyg-link-apply'),
            linkRemove: this.root.querySelector('#wysiwyg-link-remove'),
            linkCancel: this.root.querySelector('#wysiwyg-link-cancel'),

            tableBar: this.root.querySelector('#wysiwyg-table-bar'),
            tableRows: this.root.querySelector('#wysiwyg-table-rows'),
            tableCols: this.root.querySelector('#wysiwyg-table-cols'),
            tableInsert: this.root.querySelector('#wysiwyg-table-insert'),
            tableCancel: this.root.querySelector('#wysiwyg-table-cancel'),

            imageOverlay: this.root.querySelector('#wysiwyg-image-overlay'),
            imgWidth: this.root.querySelector('#wysiwyg-img-width'),
            imgWidthLabel: this.root.querySelector('#wysiwyg-img-width-label'),
            imgAlt: this.root.querySelector('#wysiwyg-img-alt'),
            imgCaption: this.root.querySelector('#wysiwyg-img-caption'),
            imgDelete: this.root.querySelector('#wysiwyg-img-delete'),

            previewToggle: this.root.querySelector('#post-preview-toggle'),
            previewPanel: this.root.querySelector('#post-preview-panel'),
            previewClose: this.root.querySelector('#post-preview-close'),
            preview: this.root.querySelector('#post-preview'),

            saveDraft: this.root.querySelector('#post-save-draft'),
            draftList: this.root.querySelector('#post-draft-list'),
            openDraft: this.root.querySelector('#post-open-draft'),
            deleteDraft: this.root.querySelector('#post-delete-draft'),
            generate: this.root.querySelector('#post-generate')
        }

        try {
            document.execCommand('defaultParagraphSeparator', false, 'p')
        } catch {
        }

        this.updateSurfacePlaceholder()
        this.updateSlugPreview()
        this.initializeSpeechRecognition()
        this.updateMicrophoneButton()
        this.bindEvents()
        this.emojiPicker?.destroy()
        this.emojiPicker = this.elements.emojiButton
            ? new UnicodePicker({
                trigger: this.elements.emojiButton,
                target: this.elements.content
            })
            : null
        this.updateDerivedMetadata()
        this.startAutoSaveTimer()
        this.bindLifecycle()

        this.isMounted = true

        this.adminPosts = new AdminPosts(this)
        this.adminPosts.mount().catch(error => {
            console.error('[WysiwygEditor]: Failed to initialize post management:', error)
            this.analytics?.trackError?.('admin-posts', error)?.catch?.(() => {})
        })

        this.ready = this.initStorage()
        return true
    }

    /**
     * Shows the placeholder text when the content area is empty.
     */
    updateSurfacePlaceholder() {
        const surface = this.elements.content
        if (!surface) return
        const placeholder = this.message('content_placeholder')
        if (placeholder && placeholder !== 'content_placeholder') {
            surface.setAttribute('data-placeholder', placeholder)
        }
    }

    updateMicrophoneButton() { return EditorSpeech.updateMicrophoneButton(this) }
    initializeSpeechRecognition() { return EditorSpeech.initializeSpeechRecognition(this) }
    setSpeechRecognitionActive(active) { EditorSpeech.setSpeechRecognitionActive(this, active) }
    toggleSpeechRecognition() { EditorSpeech.toggleSpeechRecognition(this) }

    /**
     * Binds the events of the title, toolbar, content area, sidebar and controls.
     * @private
     */
    bindEvents() {
        const el = this.elements

        el.title.addEventListener('input', () => {
            if (!this.editingPost && !this.slugManual) {
                el.slug.value = this.postManager.slugify(el.title.value)
                this.updateSlugPreview()
            }
            this.markAsChanged()
        })

        el.slug.addEventListener('input', () => {
            this.slugManual = true
            el.slug.value = this.postManager.slugify(el.slug.value)
            this.updateSlugPreview()
            this.markAsChanged()
        })

        el.slugLock?.addEventListener('click', () => {
            const locked = el.slug.readOnly
            el.slug.readOnly = !locked
            el.slugLock.setAttribute('aria-pressed', String(locked))
            el.slugLock.textContent = locked ? '🔓' : '🔒'
            if (locked) el.slug.focus()
        })

        el.summary.addEventListener('input', () => {
            this.summaryManual = true
            this.markAsChanged()
        })

        el.summaryRestore.addEventListener('click', () => {
            this.summaryManual = false
            el.summary.value = this.autoSummary
            this.markAsChanged()
        })

        el.tags.addEventListener('input', () => this.markAsChanged())

        el.content.addEventListener('input', () => {
            this.saveSelection()
            this.markAsChanged()
            this.scheduleCodeHighlight()
            this.updateDerivedMetadata()
            if (this.previewVisible) this.updatePreview()
            this.refreshToolbarState()
        })

        el.content.addEventListener('keyup', () => {
            this.saveSelection()
            this.refreshToolbarState()
        })

        el.content.addEventListener('mouseup', () => {
            this.saveSelection()
            this.refreshToolbarState()
        })

        el.content.addEventListener('click', event => {
            const img = event.target.closest('img')
            if (img && el.content.contains(img)) {
                this.selectImage(img)
            } else {
                this.clearImageSelection()
            }
        })

        el.content.addEventListener('paste', event => {
            this.handlePaste(event)
        })

        el.content.addEventListener('keydown', event => {
            this.handleKeyDown(event)
        })

        el.htmlSource?.addEventListener('input', () => {
            this.markAsChanged()
            this.updateDerivedMetadata()
            if (this.previewVisible) this.updatePreview()
        })

        el.toolbar.addEventListener('mousedown', event => {
            const target = event.target.closest('button, label.wysiwyg-color-btn')
            if (
                target &&
                target.id !== 'post-preview-toggle' &&
                target.id !== 'post-source-toggle'
            ) {
                event.preventDefault()
            }
        })

        el.toolbar.addEventListener('click', event => {
            const button = event.target.closest('[data-editor-action]')
            if (!button || !el.toolbar.contains(button)) return
            const action = button.dataset.editorAction
            if (action === 'image' || action === 'microphone') return
            this.applyToolbarAction(action)
        })

        el.blockFormat?.addEventListener('change', () => {
            const tag = el.blockFormat.value || 'p'
            this.applyBlockTag(tag)
        })

        el.fontSize?.addEventListener('change', () => {
            if (el.fontSize.value) {
                this.applyFontSize(el.fontSize.value)
                el.fontSize.value = ''
            }
        })

        el.foreColor?.addEventListener('input', () => {
            this.applyCommand('foreColor', el.foreColor.value)
        })

        el.backColor?.addEventListener('input', () => {
            this.applyCommand('hiliteColor', el.backColor.value)
        })

        el.addImage.addEventListener('click', () => {
            this.saveSelection()
            el.imageInput.click()
        })

        el.imageInput.addEventListener('change', event => {
            this.insertImages(event.target.files)
            el.imageInput.value = ''
        })

        el.microphone.addEventListener('click', () => {
            this.toggleSpeechRecognition()
        })

        el.sourceToggle?.addEventListener('click', () => {
            this.toggleSourceMode()
        })

        el.previewToggle.addEventListener('click', () => {
            this.togglePreview()
        })

        el.previewClose.addEventListener('click', () => {
            this.togglePreview(false)
        })

        el.linkApply?.addEventListener('click', () => this.applyLinkFromBar())
        el.linkRemove?.addEventListener('click', () => this.removeLinkAtSelection())
        el.linkCancel?.addEventListener('click', () => {
            el.linkBar.hidden = true
            el.content.focus()
        })

        el.tableInsert?.addEventListener('click', () => this.insertTableFromBar())
        el.tableCancel?.addEventListener('click', () => {
            el.tableBar.hidden = true
            el.content.focus()
        })

        el.imageOverlay?.addEventListener('click', event => {
            const widthBtn = event.target.closest('[data-img-width]')
            if (widthBtn && this.selectedImage) {
                this.setImageWidth(Number(widthBtn.dataset.imgWidth))
                return
            }

            const alignBtn = event.target.closest('[data-img-align]')
            if (alignBtn && this.selectedImage) {
                this.setImageAlignment(alignBtn.dataset.imgAlign)
            }
        })

        el.imgWidth?.addEventListener('input', () => {
            if (this.selectedImage) {
                this.setImageWidth(Number(el.imgWidth.value))
            }
        })

        el.imgAlt?.addEventListener('input', () => {
            if (this.selectedImage) {
                this.selectedImage.alt = el.imgAlt.value
                this.markAsChanged()
            }
        })

        el.imgCaption?.addEventListener('input', () => {
            if (this.selectedImage) {
                this.setImageCaption(this.selectedImage, el.imgCaption.value)
            }
        })

        el.imgDelete?.addEventListener('click', () => {
            this.deleteSelectedImage()
        })

        el.saveDraft.addEventListener('click', () => this.saveDraft())
        el.openDraft.addEventListener('click', () => this.loadSelectedDraft())
        el.deleteDraft?.addEventListener('click', () => this.deleteSelectedDraft())
        el.generate.addEventListener('click', () => this.generatePost())
    }

    /**
     * Shows the post path (/posts/<slug>.html) computed from the slug field.
     */
    updateSlugPreview() {
        const slug = this.postManager.slugify(this.elements.slug?.value || '')
        if (this.elements.slugPreview) {
            this.elements.slugPreview.textContent = slug ? `/posts/${slug}.html` : ''
        }
    }

    /**
     * Saves the current selection when it is inside the content area.
     */
    saveSelection() {
        const selection = window.getSelection()
        if (!selection || !selection.rangeCount) return
        const range = selection.getRangeAt(0)
        if (this.elements.content.contains(range.commonAncestorContainer)) {
            this.savedRange = range.cloneRange()
        }
    }

    /**
     * Restores the selection saved by saveSelection.
     * @return {boolean} false when there is nothing to restore.
     */
    restoreSelection() {
        if (!this.savedRange) return false
        const selection = window.getSelection()
        if (!selection) return false
        selection.removeAllRanges()
        selection.addRange(this.savedRange)
        return true
    }

    applyCommand(command, value = null) { EditorCommands.applyCommand(this, command, value) }
    applyBlockTag(tag) { EditorCommands.applyBlockTag(this, tag) }
    applyToolbarAction(action) { EditorCommands.applyToolbarAction(this, action) }
    toggleInlineCode() { EditorCommands.toggleInlineCode(this) }
    insertCodeBlock() { EditorCommands.insertCodeBlock(this) }
    applyFontSize(size) { EditorCommands.applyFontSize(this, size) }
    openLinkBar() { EditorCommands.openLinkBar(this) }
    applyLinkFromBar() { EditorCommands.applyLinkFromBar(this) }
    removeLinkAtSelection() { EditorCommands.removeLinkAtSelection(this) }
    insertTableFromBar() { EditorCommands.insertTableFromBar(this) }
    handleKeyDown(event) { EditorCommands.handleKeyDown(this, event) }
    handlePaste(event) { return EditorCommands.handlePaste(this, event) }
    sanitizePastedHTML(rawHtml) { return sanitizePastedHTML(rawHtml) }
    refreshToolbarState() { EditorCommands.refreshToolbarState(this) }

    selectImage(img) { EditorMedia.selectImage(this, img) }
    clearImageSelection() { EditorMedia.clearImageSelection(this) }
    readImageWidthPercent(img) { return EditorMedia.readImageWidthPercent(img) }
    setImageWidth(percent) { EditorMedia.setImageWidth(this, percent) }
    setImageAlignment(align) { EditorMedia.setImageAlignment(this, align) }
    setImageCaption(img, text) { EditorMedia.setImageCaption(this, img, text) }
    deleteSelectedImage() { EditorMedia.deleteSelectedImage(this) }

    /**
     * Switches between the visual editor and HTML source mode.
     * @param {boolean} [enable]
     */
    toggleSourceMode(enable = !this.sourceMode) {
        const nextMode = Boolean(enable)
        if (nextMode === this.sourceMode) return

        this.clearImageSelection()

        if (nextMode) {
            const html = this.getCleanEditorHTML()
            this.sourceMode = true
            this.elements.htmlSource.value = html
            this.elements.content.hidden = true
            this.elements.htmlSource.hidden = false
            this.elements.sourceToggle?.classList.add('active')
            this.elements.sourceToggle?.setAttribute('aria-pressed', 'true')
            this.elements.htmlSource.focus()
        } else {
            const html = this.elements.htmlSource.value
            this.sourceMode = false
            this.elements.htmlSource.hidden = true
            this.elements.content.hidden = false
            this.setEditorHTML(html)
            this.elements.sourceToggle?.classList.remove('active')
            this.elements.sourceToggle?.setAttribute('aria-pressed', 'false')
            this.elements.content.focus()
        }

        if (this.previewVisible) this.updatePreview()
    }

    /**
     * Shows or hides the preview panel.
     * @param {boolean} [visible]
     */
    togglePreview(visible = !this.previewVisible) {
        this.previewVisible = Boolean(visible)
        this.elements.previewPanel.hidden = !this.previewVisible
        this.elements.previewToggle.setAttribute('aria-expanded', String(this.previewVisible))
        this.elements.previewToggle.classList.toggle('active', this.previewVisible)

        if (this.previewVisible) {
            this.updatePreview()
        } else {
            this.elements.previewToggle.focus()
        }
    }

    /**
     * Returns the post HTML from the source field in source mode, or from the content area otherwise.
     * @return {string}
     */
    getCleanEditorHTML() {
        if (this.sourceMode) {
            return this.elements.htmlSource.value
        }

        const clone = this.elements.content.cloneNode(true)
        clone.querySelectorAll('.wysiwyg-img-selected').forEach(node => {
            node.classList.remove('wysiwyg-img-selected')
        })
        clone.querySelectorAll('pre > code').forEach(code => {
            code.textContent = readCodeText(code)
        })
        stripCodeHighlight(clone)
        return clone.innerHTML
    }

    measureCaretInCode(codeEl) { return measureCaretInCode(codeEl) }
    restoreCaretInCode(codeEl, offsets) { restoreCaretInCode(codeEl, offsets) }
    highlightEditorCodeBlocks(options) { highlightEditorCodeBlocks(this, options) }
    scheduleCodeHighlight() { scheduleCodeHighlight(this) }

    /**
     * Loads HTML into the content area and highlights its code blocks.
     * @param {string} html
     */
    setEditorHTML(html) {
        const normalized = this.unwrapPicturesForEditor(String(html || ''))
        this.elements.content.innerHTML = normalized
        this.highlightEditorCodeBlocks({ preserveCaret: false })

        const missing = []
        this.elements.content.querySelectorAll('img[data-media-hash]').forEach(img => {
            const hash = img.dataset.mediaHash
            const url = this.mediaURLs.get(hash)
            if (url) {
                img.src = url
            } else if (!this.mediaMissing.has(hash)) {
                missing.push(hash)
            }
        })

        if (missing.length) {
            this.loadMedia([...new Set(missing)])
        }

        this.updateDerivedMetadata()
        if (this.previewVisible) this.updatePreview()
    }

    unwrapPicturesForEditor(html) { return unwrapPicturesForEditor(html) }

    /**
     * Updates the preview panel with the current content.
     */
    updatePreview() {
        if (!this.elements.content) return
        const html = this.getCleanEditorHTML()
        if (this.elements.preview) {
            this.elements.preview.innerHTML = this.unwrapPicturesForEditor(html)
            highlightCodeBlocks(this.elements.preview, {
                autoDetect: true,
                normalizeBarePre: true
            })
        }
        this.updateDerivedMetadata()
    }

    extractPlainText() {
        return extractPlainText({
            sourceMode: this.sourceMode,
            htmlSourceEl: this.elements.htmlSource,
            contentEl: this.elements.content
        })
    }

    buildAutomaticSummary() {
        return buildAutomaticSummary(this.extractPlainText())
    }

    /**
     * Updates the word count, reading time, and automatic summary.
     */
    updateDerivedMetadata() {
        const text = this.extractPlainText()
        const words = text ? text.split(/\s+/).length : 0
        this.wordCount = words
        this.readingTime = Math.max(1, Math.ceil(words / 250))

        this.autoSummary = buildAutomaticSummary(text)
        if (!this.summaryManual && this.elements.summary) {
            this.elements.summary.value = this.autoSummary
        }

        if (this.elements.readingBadge) {
            const template = this.message('reading_stats')
            this.elements.readingBadge.textContent = template && template !== 'reading_stats'
                ? _.replacePlaceholders(template, { words, minutes: this.readingTime })
                : `${words} · ${this.readingTime} min`
        }
    }

    /**
     * Marks the post as having unsaved changes.
     */
    markAsChanged() {
        this.hasChanges = true
        this.setStatus('pending_changes')
    }

    /**
     * Starts the timer that saves the draft automatically when there are changes.
     */
    startAutoSaveTimer() {
        if (this.autoSaveTimer) clearInterval(this.autoSaveTimer)
        this.autoSaveTimer = setInterval(() => {
            if (this.hasChanges) this.autoSave()
        }, this.autoSaveInterval)
    }

    /**
     * Returns the current post data.
     * @return {Object} Title, slug, summary, content and metadata.
     */
    getEditorData() {
        return {
            title: this.elements.title.value.trim(),
            slug: this.postManager.slugify(this.elements.slug.value || this.elements.title.value),
            summary: this.elements.summary.value.trim(),
            content: this.getCleanEditorHTML(),
            tags: this.elements.tags.value
                .split(',')
                .map(tag => tag.trim())
                .filter(Boolean),
            readingTime: this.readingTime
        }
    }

    insertImages(files) { return EditorMedia.insertImages(this, files) }
    readImageDimensions(blob) { return EditorMedia.readImageDimensions(blob) }
    hashFile(file) { return EditorMedia.hashFile(file) }
    loadMedia(hashes) { return EditorMedia.loadMedia(this, hashes) }
    releaseMedia() { EditorMedia.releaseMedia(this) }
    prepareImages(rawHtml) { return EditorMedia.prepareImages(this, rawHtml) }

    getDraftKey(title) { return EditorDrafts.getDraftKey(title) }
    buildDraftRecord() { return EditorDrafts.buildDraftRecord(this) }

    /**
     * Runs a storage task sequentially so IndexedDB operations do not overlap.
     * @private
     * @param {Function} task
     * @return {Promise<*>}
     */
    _enqueue(task) {
        const run = this._queue.then(task)
        this._queue = run.catch(() => {})
        return run
    }

    initStorage() { return EditorDrafts.initStorage(this) }

    /**
     * Saves the draft when the page is hidden or closed.
     * @private
     */
    bindLifecycle() {
        this._onHide = () => {
            if (document.visibilityState === 'hidden') this.autoSave()
        }
        this._onPageHide = () => {
            this.autoSave()
        }
        document.addEventListener('visibilitychange', this._onHide)
        window.addEventListener('pagehide', this._onPageHide)
    }

    /**
     * Removes the listeners added by bindLifecycle.
     * @private
     */
    unbindLifecycle() {
        document.removeEventListener('visibilitychange', this._onHide)
        window.removeEventListener('pagehide', this._onPageHide)
    }

    autoSave() { return EditorDrafts.autoSave(this) }

    /**
     * Returns a translated message from the editor message bank.
     * @param {string} id - Message identifier.
     * @param {...*} args - Values for placeholders.
     * @return {string}
     */
    message(id, ...args) {
        let bank = this.root ? this.root.querySelector(`[data-msg="${id}"]`) : null
        if (bank && !bank.textContent.trim()) {
            this.translate()
            bank = this.root.querySelector(`[data-msg="${id}"]`)
        }
        let text = bank ? bank.textContent.trim() : String(id)

        args.forEach((value, index) => {
            const bankItem = this.root
                ? Array.from(this.root.querySelectorAll('[data-msg]'))
                    .find(item => item.dataset.msg === String(value))
                : null
            const resolved = bankItem ? bankItem.textContent.trim() : value
            text = text.split(`{${index}}`).join(String(resolved))
        })

        return text
    }

    /**
     * Shows a status message in the editor and reports it through onStatus.
     * @param {string} id
     * @param {...*} args
     */
    setStatus(id, ...args) {
        const text = this.message(id, ...args)
        if (this.elements.status) {
            this.elements.status.textContent = text
        }
        this.onStatus(text)
    }

    saveDraft() { return EditorDrafts.saveDraft(this) }
    restoreAutoSave() { return EditorDrafts.restoreAutoSave(this) }
    loadDraftList(selected = '') { return EditorDrafts.loadDraftList(this, selected) }
    loadSelectedDraft() { return EditorDrafts.loadSelectedDraft(this) }
    deleteSelectedDraft() { return EditorDrafts.deleteSelectedDraft(this) }

    /**
     * Fills the editor with the data of a draft.
     * @param {Object} draft
     */
    restoreDraftData(draft) {
        if (this.sourceMode) this.toggleSourceMode(false)
        this.clearImageSelection()

        this.elements.title.value = draft.title || ''
        const resolvedSlug = draft.slug || this.postManager.slugify(draft.title || '')
        this.elements.slug.value = resolvedSlug
        this.slugManual = Boolean(draft.slug)
        this.updateSlugPreview()

        this.elements.summary.value = draft.summary || ''
        this.summaryManual = draft.summaryManual === true

        this.elements.tags.value = Array.isArray(draft.tags)
            ? draft.tags.join(', ')
            : (draft.tags || '')

        this.setEditorHTML(draft.content || '')
    }

    extractHashesFromHTML(html) { return extractHashesFromHTML(html) }
    cleanupImages() { return EditorDrafts.cleanupImages(this) }

    /**
     * Clears the editor fields, content and image selection.
     */
    resetEditor() {
        if (this.sourceMode) this.toggleSourceMode(false)
        this.clearImageSelection()

        this.elements.title.value = ''
        this.elements.slug.value = ''
        this.elements.slug.readOnly = false
        if (this.elements.slugLock) {
            this.elements.slugLock.textContent = '🔒'
            this.elements.slugLock.setAttribute('aria-pressed', 'false')
        }
        this.slugManual = false
        this.updateSlugPreview()

        this.elements.summary.value = ''
        this.elements.content.innerHTML = ''
        if (this.elements.htmlSource) this.elements.htmlSource.value = ''
        this.elements.tags.value = ''
        this.elements.imageInput.value = ''
        this.elements.linkBar.hidden = true
        this.elements.tableBar.hidden = true

        this.summaryManual = false
        this.autoSummary = ''
        this.readingTime = 1
        this.wordCount = 0

        this.currentDraftKey = null
        this.hasChanges = false

        this.previewVisible = false
        this.elements.previewPanel.hidden = true
        this.elements.previewToggle.setAttribute('aria-expanded', 'false')
        this.elements.previewToggle.classList.remove('active')

        this.elements.draftList.value = ''

        this.updateDerivedMetadata()
        this.releaseMedia()
        this.setStatus('editor_ready_new')
    }

    /**
     * Resets the editor and removes the automatic draft after a post is published.
     * @return {Promise<boolean>}
     */
    async confirmPublication() {
        this.resetEditor()

        if (this.db) {
            try {
                await this._enqueue(() => this.db.delete({ tbn: DRAFTS_STORE, tbk: AUTOSAVE_KEY }))
            } catch (error) {
                console.error('[WysiwygEditor]: Failed to clear autosave:', error)
            }
        }

        await this.cleanupImages()
        return true
    }

    /**
     * Generates the post file from the current content and publishes it.
     * @return {Promise<Object|boolean>}
     */
    async generatePost() {
        if (this.isGenerating) return false
        this.isGenerating = true

        const button = this.elements.generate
        const originalButtonText = button ? button.textContent : ''

        if (button) {
            button.disabled = true
            button.setAttribute('aria-busy', 'true')
            button.textContent = this.message('publishing')
        }

        try {
            if (this.sourceMode) this.toggleSourceMode(false)
            this.clearImageSelection()

            const initialData = this.getEditorData()

            if (!initialData.title) {
                this.setStatus('need_title')
                this.elements.title.focus()
                return false
            }

            if (!initialData.slug) {
                this.setStatus('need_slug')
                this.elements.slug.focus()
                return false
            }

            const hasText = Boolean(this.extractPlainText())
            const hasMedia = Boolean(this.elements.content.querySelector('img, table, hr, pre'))
            if (!hasText && !hasMedia) {
                this.setStatus('need_content')
                this.elements.content.focus()
                return false
            }

            let stage = 'stage_init'
            this.setStatus('preparing')

            try {
                stage = 'stage_preview'
                this.updateDerivedMetadata()

                stage = 'stage_read'
                const data = this.getEditorData()

                stage = 'stage_autosave'
                await this.autoSave()

                stage = 'stage_images'
                const prepared = await this.prepareImages(data.content)

                stage = 'stage_files'
                const post = await this.postManager.createPost({
                    title: data.title,
                    slug: data.slug,
                    author: String(this.getAuthorId() || ''),
                    summary: data.summary,
                    readingTime: data.readingTime,
                    content: prepared.html,
                    images: prepared.images,
                    tags: data.tags
                })

                stage = 'stage_publish'
                const publication = await this.onCreate(post)

                if (publication && publication.published === true) {
                    stage = 'stage_confirm'
                    await this.confirmPublication()
                    this.setStatus('published')
                    return post
                }

                this.setStatus('prepared')
                return { published: false, post }
            } catch (error) {
                const errorName = error?.name || 'Error'
                const errorMessage = error?.message || String(error)
                console.error('[WysiwygEditor] Publish failed:', { stage, errorName, errorMessage })
                this.setStatus('publish_stage_error', this.message(stage), `${errorName}: ${errorMessage}`)
                return false
            }
        } finally {
            this.isGenerating = false
            if (button) {
                button.disabled = false
                button.removeAttribute('aria-busy')
                button.textContent = originalButtonText
            }
        }
    }

    /**
     * Stops the timers and releases the resources of the editor.
     */
    destroy() {
        if (this.highlightTimer) {
            clearTimeout(this.highlightTimer)
            this.highlightTimer = null
        }
        if (this.autoSaveTimer) {
            clearInterval(this.autoSaveTimer)
            this.autoSaveTimer = null
        }
        this.unbindLifecycle()
        EditorSpeech.destroySpeechRecognition(this)
        this.emojiPicker?.destroy()
        this.emojiPicker = null
        if (this.hasChanges) this.autoSave()
        this.releaseMedia()
        this.isMounted = false
    }
}

export { WysiwygEditor }
export default WysiwygEditor
