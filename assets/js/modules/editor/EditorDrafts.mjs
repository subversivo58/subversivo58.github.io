/**
 * @file EditorDrafts.mjs
 * @description IndexedDB draft persistence, autosave, draft selector hydration, and orphan image cleanup.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */

import {
    DRAFTS_STORE,
    AUTOSAVE_KEY,
    DRAFT_PREFIX,
    IMAGE_PREFIX
} from './EditorConstants.mjs'
import { extractHashesFromHTML } from './EditorSanitizer.mjs'

/**
 * Builds the normalized draft key from the post title.
 * @param {string} title
 * @return {string}
 */
export const getDraftKey = title =>
    DRAFT_PREFIX + String(title || '')
        .normalize('NFC')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase()

/**
 * Builds the record stored as a draft from the current editor data.
 * @param {Object} editor
 * @return {Object}
 */
export const buildDraftRecord = editor => {
    const data = editor.getEditorData()
    return {
        title: data.title,
        slug: data.slug,
        summary: data.summary,
        summaryManual: editor.summaryManual,
        content: data.content,
        tags: data.tags,
        updatedAt: new Date().toISOString()
    }
}

/**
 * Initializes the drafts storage, loads the draft list, restores autosave, and cleans stale images.
 * @param {Object} editor
 * @return {Promise<boolean>}
 */
export const initStorage = async editor => {
    if (!editor.db) {
        editor.setStatus('drafts_db_unavailable')
        return false
    }

    await loadDraftList(editor)
    await restoreAutoSave(editor)
    await cleanupImages(editor)
    return true
}

/**
 * Saves the current content as the automatic draft when there are unsaved changes.
 * @param {Object} editor
 * @return {Promise<boolean>}
 */
export const autoSave = async editor => {
    if (!editor.hasChanges || !editor.db) return false

    const draft = buildDraftRecord(editor)
    editor.hasChanges = false

    const empty =
        !draft.title &&
        !editor.extractPlainText() &&
        !draft.tags.length &&
        !draft.summary

    try {
        await editor._enqueue(() => empty
            ? editor.db.delete({ tbn: DRAFTS_STORE, tbk: AUTOSAVE_KEY })
            : editor.db.create([{ tbn: DRAFTS_STORE, tbk: AUTOSAVE_KEY, tbv: { kind: 'autosave', ...draft } }])
        )

        if (!editor.hasChanges) {
            editor.setStatus('autosave_ok')
        }
        return true
    } catch (error) {
        editor.hasChanges = true
        console.error('[WysiwygEditor]: Erro no autosave:', error)
        editor.setStatus('autosave_error')
        return false
    }
}

/**
 * Saves the current content as a named draft.
 * @param {Object} editor
 * @return {Promise<boolean>}
 */
export const saveDraft = async editor => {
    const data = editor.getEditorData()

    if (!data.title && !editor.extractPlainText()) {
        editor.setStatus('nothing_to_save')
        return false
    }
    if (!editor.db) {
        editor.setStatus('db_unavailable')
        return false
    }

    const key = getDraftKey(data.title)

    try {
        const updated = await editor._enqueue(async () => {
            const previous = await editor.db.read({ tbn: DRAFTS_STORE, tbk: key })
            const now = new Date().toISOString()

            await editor.db.create([{
                tbn: DRAFTS_STORE,
                tbk: key,
                tbv: {
                    kind: 'draft',
                    title: data.title,
                    slug: data.slug,
                    summary: data.summary,
                    summaryManual: editor.summaryManual,
                    content: data.content,
                    tags: data.tags,
                    createdAt: (previous && previous.createdAt) || now,
                    updatedAt: now
                }
            }])

            return !!previous
        })

        editor.currentDraftKey = key
        await loadDraftList(editor, key)
        editor.setStatus(updated ? 'draft_updated' : 'draft_saved')
        cleanupImages(editor)
        return true
    } catch (error) {
        console.error('[WysiwygEditor]: Erro ao salvar rascunho:', error)
        editor.setStatus('draft_save_error')
        return false
    }
}

/**
 * Restores the automatic draft when the editor has no unsaved changes.
 * @param {Object} editor
 * @return {Promise<boolean>}
 */
export const restoreAutoSave = async editor => {
    if (!editor.db) return false
    try {
        const draft = await editor.db.read({ tbn: DRAFTS_STORE, tbk: AUTOSAVE_KEY })
        if (!draft || typeof draft !== 'object' || editor.hasChanges) return false

        const hasContent = draft.title || draft.content || (draft.tags && draft.tags.length) || draft.summary
        if (!hasContent) return false

        editor.restoreDraftData(draft)
        editor.setStatus('changes_recovered')
        return true
    } catch (error) {
        console.error('[WysiwygEditor]: Erro ao recuperar autosave:', error)
        return false
    }
}

/**
 * Loads the saved drafts into the draft selector, sorted by most recent update.
 * @param {Object} editor
 * @param {string} [selected='']
 */
export const loadDraftList = async (editor, selected = '') => {
    const select = editor.elements.draftList
    if (!select || !editor.db) return

    try {
        const rows = await editor.db.read({ tbn: DRAFTS_STORE, method: 'like', tbk: DRAFT_PREFIX })
        rows.sort((a, b) => String(b.value?.updatedAt || '').localeCompare(String(a.value?.updatedAt || '')))

        Array.from(select.querySelectorAll('option')).slice(1).forEach(opt => opt.remove())

        rows.forEach(({ key, value }) => {
            const option = document.createElement('option')
            option.value = key
            option.textContent = (value && value.title) || editor.message('draft_untitled')
            select.appendChild(option)
        })

        select.value = selected || editor.currentDraftKey || ''
    } catch (error) {
        console.error('[WysiwygEditor]: Erro ao carregar rascunhos:', error)
    }
}

/**
 * Loads the draft selected in the draft list into the editor.
 * @param {Object} editor
 * @return {Promise<boolean>}
 */
export const loadSelectedDraft = async editor => {
    const key = editor.elements.draftList.value
    if (!key) {
        editor.setStatus('draft_select')
        return false
    }
    try {
        const draft = await editor.db.read({ tbn: DRAFTS_STORE, tbk: key })
        if (!draft) {
            editor.setStatus('draft_not_found')
            return false
        }
        editor.restoreDraftData(draft)
        editor.currentDraftKey = key
        editor.hasChanges = false
        editor.setStatus('draft_opened')
        return true
    } catch (error) {
        console.error('[WysiwygEditor]: Erro ao abrir rascunho:', error)
        editor.setStatus('draft_open_error')
        return false
    }
}

/**
 * Deletes the draft selected in the draft list.
 * @param {Object} editor
 * @return {Promise<boolean>}
 */
export const deleteSelectedDraft = async editor => {
    const key = editor.elements.draftList?.value
    if (!key || !editor.db) {
        editor.setStatus('draft_select')
        return false
    }
    try {
        await editor._enqueue(() => editor.db.delete({ tbn: DRAFTS_STORE, tbk: key }))
        if (editor.currentDraftKey === key) editor.currentDraftKey = null
        await loadDraftList(editor, '')
        await cleanupImages(editor)
        editor.setStatus('draft_deleted')
        return true
    } catch (error) {
        console.error('[WysiwygEditor]: Erro ao remover rascunho:', error)
        return false
    }
}

/**
 * Deletes stored images that are no longer referenced by any draft or active content.
 * @param {Object} editor
 * @return {Promise<number>}
 */
export const cleanupImages = async editor => {
    if (!editor.db || editor._pendingInserts > 0) return 0
    try {
        return await editor._enqueue(async () => {
            if (editor._pendingInserts > 0) return 0
            const [images, drafts, auto] = await Promise.all([
                editor.db.read({ tbn: DRAFTS_STORE, method: 'like', tbk: IMAGE_PREFIX }),
                editor.db.read({ tbn: DRAFTS_STORE, method: 'like', tbk: DRAFT_PREFIX }),
                editor.db.read({ tbn: DRAFTS_STORE, tbk: AUTOSAVE_KEY })
            ])

            const used = new Set()
            const collect = html => {
                extractHashesFromHTML(html).forEach(h => used.add(h))
            }

            drafts.forEach(item => collect(item.value && item.value.content))
            if (auto) collect(auto.content)
            collect(editor.getCleanEditorHTML())

            const stale = images.filter(item => !used.has(item.key.slice(IMAGE_PREFIX.length)))
            if (!stale.length) return 0

            await editor.db.delete(stale.map(item => ({ tbn: DRAFTS_STORE, tbk: item.key })))

            stale.forEach(item => {
                const hash = item.key.slice(IMAGE_PREFIX.length)
                const url = editor.mediaURLs.get(hash)
                if (url) URL.revokeObjectURL(url)
                editor.mediaURLs.delete(hash)
            })

            return stale.length
        })
    } catch (error) {
        console.error('[WysiwygEditor]: Erro na limpeza de imagens:', error)
        return 0
    }
}
