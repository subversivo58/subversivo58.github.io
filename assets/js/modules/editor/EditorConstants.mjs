/**
 * @file EditorConstants.mjs
 * @description Shared constants for the WYSIWYG editor modules (stores, key prefixes, lazy image placeholder, allowed tags and MIME extensions).
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */

export const DRAFTS_STORE = 'drafts'
export const AUTOSAVE_KEY = 'autosave'
export const DRAFT_PREFIX = 'draft:'
export const IMAGE_PREFIX = 'img:'
export const LAZY_PLACEHOLDER = '/assets/media/image/1x1.gif'

export const ALLOWED_TAGS = new Set([
    'P', 'BR', 'HR',
    'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'STRONG', 'B', 'EM', 'I', 'U', 'S', 'DEL', 'MARK', 'SMALL', 'SUB', 'SUP',
    'UL', 'OL', 'LI',
    'BLOCKQUOTE', 'PRE', 'CODE', 'KBD',
    'A', 'IMG', 'PICTURE', 'FIGURE', 'FIGCAPTION',
    'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TH', 'TD',
    'SPAN', 'DIV'
])

export const IMAGE_EXTENSIONS = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'image/svg+xml': 'svg',
    'image/avif': 'avif',
    'image/bmp': 'bmp'
}
