/**
 * @file Toaster.mjs
 * @description Independent toast notifications rendered inside an isolated Shadow DOM.
 */

'use strict'

const MAX_Z_INDEX = 2147483647

const TOAST_TYPES = Object.freeze({
    success: {
        title: 'Sucesso',
        background: '#dff0e3',
        border: '#28a745',
        color: '#155724',
        image: '/assets/media/image/icons/bot-success.png'
    },
    info: {
        title: 'Informação',
        background: '#dceff2',
        border: '#17a2b8',
        color: '#0c5460',
        image: '/assets/media/image/icons/bot-info.png'
    },
    error: {
        title: 'Erro',
        background: '#f5dfe1',
        border: '#dc3545',
        color: '#721c24',
        image: '/assets/media/image/icons/bot-danger.png'
    },
    warning: {
        title: 'Atenção',
        background: '#fff2cc',
        border: '#ffc107',
        color: '#856404',
        image: '/assets/media/image/icons/bot-warning.png'
    }
})

const HOST_STYLES = `
    :host {
        all: initial;
        position: fixed;
        inset: 0;
        z-index: ${MAX_Z_INDEX};
        display: block;
        pointer-events: none;
    }

    .toaster-viewport {
        position: fixed;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        box-sizing: border-box;
        pointer-events: none;
        font-family: Arial, sans-serif;
    }

    .toaster-stack {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: 24px;
        width: min(420px, 100%);
        max-height: 100%;
        pointer-events: none;
    }

    .toast-wrapper {
        position: relative;
        width: 100%;
        pointer-events: none;
    }

    .toast {
        position: relative;
        min-height: 82px;
        box-sizing: border-box;
        padding: 22px 18px 18px 54px;
        border: 1px solid;
        border-radius: 8px;
        opacity: 1;
        transition: opacity 1.5s ease;
        pointer-events: auto;
    }

    .toast.is-leaving {
        opacity: 0;
    }

    .toast-title {
        display: block;
        margin: 0 0 6px;
        font-size: 16px;
        font-weight: 700;
        line-height: 1.25;
    }

    .toast-message {
        display: block;
        margin: 0;
        font-size: 14px;
        line-height: 1.4;
        overflow-wrap: anywhere;
    }

    .toast-icon {
        position: absolute;
        top: 12px;
        left: 3px;
        transform: translate(-50%, 20%);
        z-index: 2;
        display: block;
        width: 46px;
        height: 46px;
        box-sizing: border-box;
        border: 3px solid;
        border-radius: 50%;
        object-fit: cover;
        pointer-events: none;
    }

    .toast-success {
        background: #dff0e3;
        border-color: #28a745;
        color: #155724;
    }

    .toast-success .toast-icon {
        border-color: #dff0e3;
    }

    .toast-info {
        background: #dceff2;
        border-color: #17a2b8;
        color: #0c5460;
    }

    .toast-info .toast-icon {
        border-color: #dceff2;
    }

    .toast-error {
        background: #f5dfe1;
        border-color: #dc3545;
        color: #721c24;
    }

    .toast-error .toast-icon {
        border-color: #f5dfe1;
    }

    .toast-warning {
        background: #fff2cc;
        border-color: #ffc107;
        color: #856404;
    }

    .toast-warning .toast-icon {
        border-color: #fff2cc;
    }
`

let host = null
let stack = null
let activeToasts = 0

/**
 * Creates the shared host and its isolated Shadow DOM.
 * @return {HTMLElement}
 */
const getStack = () => {
    if (host?.isConnected && stack) return stack

    host = document.createElement('div')
    host.setAttribute('data-toaster-host', '')
    host.style.position = 'fixed'
    host.style.inset = '0'
    host.style.zIndex = String(MAX_Z_INDEX)
    host.style.pointerEvents = 'none'

    const shadow = host.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    style.textContent = HOST_STYLES

    const viewport = document.createElement('div')
    viewport.className = 'toaster-viewport'

    stack = document.createElement('div')
    stack.className = 'toaster-stack'

    viewport.append(stack)
    shadow.append(style, viewport)
    ;(document.body || document.documentElement).append(host)

    return stack
}

/**
 * Creates and displays a toast.
 * @param {'success'|'info'|'error'|'warning'} type
 * @param {string} message
 */
const show = (type, message) => {
    if (typeof document === 'undefined') return

    const config = TOAST_TYPES[type]
    if (!config) return

    const target = getStack()
    const wrapper = document.createElement('div')
    wrapper.className = 'toast-wrapper'

    const toast = document.createElement('div')
    toast.className = `toast toast-${type}`
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status')

    const title = document.createElement('strong')
    title.className = 'toast-title'
    title.textContent = config.title

    const text = document.createElement('span')
    text.className = 'toast-message'
    text.textContent = String(message ?? '')

    const image = document.createElement('img')
    image.className = 'toast-icon'
    image.src = config.image
    image.alt = ''
    image.setAttribute('aria-hidden', 'true')

    toast.append(title, text)
    wrapper.append(toast, image)
    target.append(wrapper)

    activeToasts++

    window.setTimeout(() => {
        toast.classList.add('is-leaving')
    }, 1500)

    window.setTimeout(() => {
        wrapper.remove()
        activeToasts--

        if (activeToasts === 0) {
            host?.remove()
            host = null
            stack = null
        }
    }, 3000)
}

const Toaster = Object.freeze({
    success: message => show('success', message),
    info: message => show('info', message),
    error: message => show('error', message),
    warning: message => show('warning', message)
})

export { Toaster }
export default Toaster
