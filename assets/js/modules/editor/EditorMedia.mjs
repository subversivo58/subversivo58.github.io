/**
 * @file EditorMedia.mjs
 * @description Image selection overlay, resizing/alignment/captions, IndexedDB image storage, hashing, ObjectURL cache, and commit preparation.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */

import { stripCodeHighlight } from '../lib/Highlight.mjs'
import {
    DRAFTS_STORE,
    IMAGE_PREFIX,
    LAZY_PLACEHOLDER,
    IMAGE_EXTENSIONS
} from './EditorConstants.mjs'

/**
 * Reads the width of an image in percent, from data-width-percent or its style.
 * @param {HTMLImageElement} img
 * @return {number}
 */
export const readImageWidthPercent = img => {
    const attr = Number(img.dataset.widthPercent)
    if (Number.isFinite(attr) && attr > 0) return attr
    const styleWidth = img.style.width || ''
    const pct = styleWidth.match(/(\d+(?:\.\d+)?)%/)
    if (pct) return Math.min(100, Math.max(15, Math.round(Number(pct[1]))))
    return 100
}

/**
 * Selects an image so it can be resized, aligned or captioned.
 * @param {Object} editor
 * @param {HTMLImageElement} img
 */
export const selectImage = (editor, img) => {
    clearImageSelection(editor)
    editor.selectedImage = img
    img.classList.add('wysiwyg-img-selected')

    const overlay = editor.elements.imageOverlay
    if (!overlay) return

    const currentWidth = readImageWidthPercent(img)
    editor.elements.imgWidth.value = String(currentWidth)
    editor.elements.imgWidthLabel.textContent = `${currentWidth}%`
    editor.elements.imgAlt.value = img.getAttribute('alt') || ''

    const figure = img.closest('figure')
    const caption = figure?.querySelector('figcaption')
    editor.elements.imgCaption.value = caption ? caption.textContent : ''

    overlay.hidden = false
}

/**
 * Removes the selection from the current image.
 * @param {Object} editor
 */
export const clearImageSelection = editor => {
    if (editor.selectedImage) {
        editor.selectedImage.classList.remove('wysiwyg-img-selected')
        editor.selectedImage = null
    }
    if (editor.elements.imageOverlay) {
        editor.elements.imageOverlay.hidden = true
    }
}

/**
 * Sets the width of the selected image (15 to 100%).
 * @param {Object} editor
 * @param {number} percent
 */
export const setImageWidth = (editor, percent) => {
    if (!editor.selectedImage) return
    const clamped = Math.min(100, Math.max(15, Math.round(percent)))
    editor.selectedImage.dataset.widthPercent = String(clamped)
    editor.selectedImage.style.width = clamped === 100 ? '' : `${clamped}%`
    editor.selectedImage.style.height = 'auto'
    editor.elements.imgWidth.value = String(clamped)
    editor.elements.imgWidthLabel.textContent = `${clamped}%`
    editor.markAsChanged()
    if (editor.previewVisible) editor.updatePreview()
}

/**
 * Aligns the selected image.
 * @param {Object} editor
 * @param {string} align - left, center, right or full.
 */
export const setImageAlignment = (editor, align) => {
    if (!editor.selectedImage) return
    const wrapper = editor.selectedImage.closest('figure') ||
        editor.selectedImage.closest('picture') ||
        editor.selectedImage

    wrapper.classList.remove(
        'post-image-left',
        'post-image-center',
        'post-image-right',
        'post-image-full'
    )
    wrapper.classList.add(`post-image-${align}`)

    if (align === 'full') {
        setImageWidth(editor, 100)
    }
    editor.markAsChanged()
    if (editor.previewVisible) editor.updatePreview()
}

/**
 * Sets, updates or removes the caption of an image.
 * @param {Object} editor
 * @param {HTMLImageElement} img
 * @param {string} text
 */
export const setImageCaption = (editor, img, text) => {
    const clean = String(text || '').trim()
    let figure = img.closest('figure')
    const picture = img.closest('picture')

    if (!clean) {
        if (figure) {
            const figcaption = figure.querySelector('figcaption')
            if (figcaption) figcaption.remove()
        }
        editor.markAsChanged()
        return
    }

    if (!figure) {
        figure = document.createElement('figure')
        figure.className = 'post-figure text-center my-3'
        const targetNode = picture || img
        targetNode.before(figure)
        figure.appendChild(targetNode)
    }

    let figcaption = figure.querySelector('figcaption')
    if (!figcaption) {
        figcaption = document.createElement('figcaption')
        figcaption.className = 'figure-caption small text-muted mt-1'
        figure.appendChild(figcaption)
    }
    figcaption.textContent = clean
    editor.markAsChanged()
    if (editor.previewVisible) editor.updatePreview()
}

/**
 * Removes the selected image together with its figure or picture wrapper.
 * @param {Object} editor
 */
export const deleteSelectedImage = editor => {
    if (!editor.selectedImage) return
    const figure = editor.selectedImage.closest('figure')
    const picture = editor.selectedImage.closest('picture')
    const target = figure || picture || editor.selectedImage
    target.remove()
    clearImageSelection(editor)
    editor.markAsChanged()
    editor.updateDerivedMetadata()
    if (editor.previewVisible) editor.updatePreview()
    editor.cleanupImages()
}

/**
 * Reads the width and height of an image blob.
 * @param {Blob} blob
 * @return {Promise<{width: number, height: number}>}
 */
export const readImageDimensions = async blob => {
    if (typeof createImageBitmap !== 'function') return { width: 0, height: 0 }
    try {
        const bitmap = await createImageBitmap(blob)
        const dims = { width: bitmap.width, height: bitmap.height }
        bitmap.close()
        return dims
    } catch {
        return { width: 0, height: 0 }
    }
}

/**
 * Computes the SHA-256 hash (or fast fallback hash) of a file/blob.
 * @param {File|Blob} file
 * @return {Promise<string>}
 */
export const hashFile = async file => {
    const buffer = await file.arrayBuffer()
    if (globalThis.crypto && crypto.subtle) {
        try {
            const digest = await crypto.subtle.digest('SHA-256', buffer)
            return Array.from(new Uint8Array(digest))
                .map(byte => byte.toString(16).padStart(2, '0'))
                .join('')
        } catch {
        }
    }

    const bytes = new Uint8Array(buffer)
    let h1 = 0xdeadbeef
    let h2 = 0x41c6ce57
    for (let i = 0; i < bytes.length; i++) {
        h1 = Math.imul(h1 ^ bytes[i], 2654435761)
        h2 = Math.imul(h2 ^ bytes[i], 1597334677)
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
    return 'f' + (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0') + '-' + bytes.length
}

/**
 * Inserts image files into the editor, storing blobs in IndexedDB by hash.
 * @param {Object} editor
 * @param {FileList|File[]} files
 * @return {Promise<void>}
 */
export const insertImages = async (editor, files) => {
    const list = Array.from(files || []).filter(
        file => file.type && file.type.startsWith('image/')
    )

    if (!list.length) return

    if (!editor.db) {
        editor.setStatus('images_db_unavailable')
        return
    }

    editor._pendingInserts++

    try {
        const originalSize = list.reduce((total, file) => total + file.size, 0)
        let processedSize = 0
        const nodes = []

        for (const selectedFile of list) {
            let file = selectedFile
            try {
                file = await editor.imageProcessor.process(selectedFile)
            } catch {
                file = selectedFile
            }

            if (!(file instanceof Blob)) file = selectedFile
            processedSize += file.size

            const hash = await hashFile(file)
            const dims = await readImageDimensions(file)

            await editor._enqueue(async () => {
                const key = IMAGE_PREFIX + hash
                const exists = await editor.db.read({ tbn: DRAFTS_STORE, tbk: key })
                if (exists) return

                await editor.db.create([{
                    tbn: DRAFTS_STORE,
                    tbk: key,
                    tbv: {
                        kind: 'image',
                        name: file.name || selectedFile.name,
                        type: file.type || selectedFile.type,
                        size: file.size,
                        width: dims.width,
                        height: dims.height,
                        blob: file,
                        createdAt: new Date().toISOString()
                    }
                }])
            })

            if (!editor.mediaURLs.has(hash)) {
                editor.mediaURLs.set(hash, URL.createObjectURL(file))
            }

            const alt = selectedFile.name
                .replace(/\.[^.]+$/, '')
                .replace(/[<>"']/g, ' ')
                .trim() || 'imagem'

            const picture = document.createElement('picture')
            picture.className = 'post-image-center my-3'

            const img = document.createElement('img')
            img.src = editor.mediaURLs.get(hash)
            img.alt = alt
            img.className = 'img-fluid'
            img.dataset.mediaHash = hash
            if (dims.width) img.setAttribute('width', String(dims.width))
            if (dims.height) img.setAttribute('height', String(dims.height))

            picture.appendChild(img)
            nodes.push(picture)
        }

        if (editor.sourceMode) editor.toggleSourceMode(false)

        editor.elements.content.focus()
        editor.restoreSelection()

        const selection = window.getSelection()
        const range = selection && selection.rangeCount
            ? selection.getRangeAt(0)
            : null

        if (range && editor.elements.content.contains(range.commonAncestorContainer)) {
            range.deleteContents()
            const after = document.createElement('p')
            after.innerHTML = '<br>'
            range.insertNode(after)
            for (let i = nodes.length - 1; i >= 0; i--) {
                range.insertNode(nodes[i])
            }
            range.setStart(after, 0)
            range.collapse(true)
            selection.removeAllRanges()
            selection.addRange(range)
        } else {
            for (const node of nodes) {
                const p = document.createElement('p')
                p.innerHTML = '<br>'
                editor.elements.content.append(node, p)
            }
        }

        editor.saveSelection()
        editor.markAsChanged()
        editor.updateDerivedMetadata()
        if (editor.previewVisible) editor.updatePreview()

        if (processedSize < originalSize) {
            const formatSize = size => size >= 1048576
                ? (size / 1048576).toFixed(2) + ' MB'
                : (size / 1024).toFixed(1) + ' KB'
            editor.setStatus('images_optimized', formatSize(originalSize), formatSize(processedSize))
        } else {
            editor.setStatus('images_added')
        }
    } catch (error) {
        console.error('[WysiwygEditor]: Erro ao guardar imagem:', error)
        editor.setStatus('image_save_error')
    } finally {
        editor._pendingInserts--
    }
}

/**
 * Loads the images for the given hashes from IndexedDB and creates object URLs.
 * @param {Object} editor
 * @param {string[]} hashes
 * @return {Promise<void>}
 */
export const loadMedia = async (editor, hashes) => {
    if (!editor.db) return
    let changed = false

    for (const hash of hashes) {
        if (editor.mediaLoading.has(hash)) continue
        editor.mediaLoading.add(hash)

        try {
            const record = await editor.db.read({ tbn: DRAFTS_STORE, tbk: IMAGE_PREFIX + hash })
            if (record && record.blob) {
                const objectURL = URL.createObjectURL(record.blob)
                editor.mediaURLs.set(hash, objectURL)
                editor.elements.content.querySelectorAll(`img[data-media-hash="${hash}"]`).forEach(img => {
                    img.src = objectURL
                })
                changed = true
            } else {
                editor.mediaMissing.add(hash)
            }
        } catch {
            editor.mediaMissing.add(hash)
        } finally {
            editor.mediaLoading.delete(hash)
        }
    }

    if (changed && editor.previewVisible) editor.updatePreview()
}

/**
 * Revokes the object URLs and clears the media caches.
 * @param {Object} editor
 */
export const releaseMedia = editor => {
    editor.mediaURLs.forEach(url => URL.revokeObjectURL(url))
    editor.mediaURLs.clear()
    editor.mediaLoading.clear()
    editor.mediaMissing.clear()
}

/**
 * Prepares all local images to be pushed to GitHub and serializes the final lazy HTML.
 * @param {Object} editor
 * @param {string} rawHtml
 * @return {Promise<{html: string, images: Array<{path: string, file: Blob}>}>}
 */
export const prepareImages = async (editor, rawHtml) => {
    const parser = new DOMParser()
    const doc = parser.parseFromString(String(rawHtml || ''), 'text/html')

    doc.querySelectorAll('.wysiwyg-img-selected').forEach(node => {
        node.classList.remove('wysiwyg-img-selected')
    })
    stripCodeHighlight(doc.body)

    const images = []
    const seenPath = new Set()

    const imgs = Array.from(doc.body.querySelectorAll('img'))
    for (const img of imgs) {
        const hash = img.dataset.mediaHash
        let repoPath = null

        if (hash) {
            if (!editor.db) {
                throw new Error('Banco de dados indisponível para recuperar as imagens.')
            }

            const record = await editor.db.read({
                tbn: DRAFTS_STORE,
                tbk: IMAGE_PREFIX + hash
            })

            if (!record || !record.blob) {
                throw new Error(`A imagem ${hash} não foi encontrada no armazenamento local.`)
            }

            const type = record.type || record.blob.type || ''
            const extension = IMAGE_EXTENSIONS[type] || 'webp'
            repoPath = `assets/posts/images/${hash}.${extension}`

            if (!seenPath.has(repoPath)) {
                seenPath.add(repoPath)
                images.push({
                    path: repoPath,
                    file: record.blob
                })
            }

            if (record.width && !img.getAttribute('width')) {
                img.setAttribute('width', String(record.width))
            }
            if (record.height && !img.getAttribute('height')) {
                img.setAttribute('height', String(record.height))
            }

            img.removeAttribute('data-media-hash')
        } else {
            const candidate = img.getAttribute('data-src') || img.getAttribute('src') || ''
            const normalized = candidate.replace(/^\/+/, '')
            if (normalized.startsWith('assets/posts/images/')) {
                repoPath = normalized
            }
        }

        const finalSrc = repoPath
            ? `/${repoPath}`
            : (img.getAttribute('data-src') || img.getAttribute('src') || '')

        if (finalSrc) {
            img.setAttribute('src', LAZY_PLACEHOLDER)
            img.setAttribute('data-src', finalSrc)
            img.setAttribute('data-lazy-target', '')
            img.removeAttribute('loading')
            img.classList.remove('lazy-isloaded')
            img.classList.add('img-fluid')
        }

        if (!img.closest('picture')) {
            const picture = doc.createElement('picture')
            img.before(picture)
            picture.appendChild(img)
        }
    }

    return {
        html: doc.body.innerHTML.trim(),
        images
    }
}
