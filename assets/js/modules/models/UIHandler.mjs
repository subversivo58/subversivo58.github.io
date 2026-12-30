/**
 * @file UIHandler.mjs
 * @description User interface event handlers.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
import _, { dc, wd } from '../helpers/Exporter.mjs'


/**
 * For Slides Menus (left|right|top|bottom)
 */
const SlideMenus = () => {

    // get dinamic
    _.DOM.waitEl(dc, 'a[id^="slide-"]', list => {
        ;[...list].forEach(item => {
            // `<a>` click
            _.DOM.event(item, 'click', evt => {
                let self = evt.currentTarget
                // prevent navigation
                evt.preventDefault()

                // exit handler
                if ( self.getAttribute('href') === '#body' ) {
                    return
                }

                // prevent hide drawer
                let drawer = _.DOM.querySelector('.drawer-container');
                if ( _.DOM.isVisible(drawer) ) {
                    // simple hide
                    dc.body.click()
                }

                // hide current slide
                /**
                 * Hides a slide panel and binds its close link.
                 * @description When the close link points to #body, the click does not navigate away from the page.
                 */
                const HideSlidePanel = (slide, direction) => {
                    // get closer
                    let closer = slide.querySelector('a[id^="slide-link"]');
                    if ( closer && closer.getAttribute('href') === '#body' ) {
                        _.DOM.event(closer, 'click', evt => {
                            // prevent navigation
                            evt.preventDefault()
                            // adjust
                            slideThis.classList.remove(`slide-margin-${direction}0`)
                        }, _.EventOptions(false, false, false))
                    }
                }

                // target
                let slideThis = _.DOM.getById(self.getAttribute('href').slice(1))

                switch (true) {
                    case (slideThis.classList.contains('slide-left')): {
                        slideThis.classList.add('slide-margin-left0')
                        HideSlidePanel(slideThis, 'left')
                        break
                    }
                    case (slideThis.classList.contains('slide-top')): {
                        slideThis.classList.add('slide-margin-top0')
                        HideSlidePanel(slideThis, 'top')
                        break
                    }
                    case (slideThis.classList.contains('slide-right')): {
                        slideThis.classList.add('slide-margin-right0')
                        HideSlidePanel(slideThis, 'right')
                        break
                    }
                    case (slideThis.classList.contains('slide-bottom')): {
                        slideThis.classList.add('slide-margin-bottom0')
                        HideSlidePanel(slideThis, 'bottom')
                        break
                    }
                }

            }, _.EventOptions(false, false, false))
        })
    })
    // @todo: add observer
}



/**
 * Maps each permission key to the drawer button that requests it.
 */
const DRAWER_PERMISSION_BUTTONS = {
    notifications: 'drawer-notifications',
    geolocation: 'drawer-geolocation',
    camera: 'drawer-video',
    microphone: 'drawer-audio'
};

const GEO_GRANTED_KEY = 'perm:geolocation:granted';

/**
 * Reads the local marker that records a previously granted site permission for geolocation.
 * @return {boolean}
 */
const readGeoGrantedMarker = () => {
    try {
        return window.localStorage.getItem(GEO_GRANTED_KEY) === '1';
    } catch {
        return false;
    }
};

/**
 * Writes or clears the local marker for the geolocation grant.
 * @param {boolean} granted
 * @return {void}
 */
const setGeoGrantedMarker = granted => {
    try {
        if (granted) window.localStorage.setItem(GEO_GRANTED_KEY, '1');
        else window.localStorage.removeItem(GEO_GRANTED_KEY);
    } catch {
        // Storage can be unavailable (private mode); the button then follows the Permissions API only.
    }
};

/**
 * Shows the drawer button only when the user can still act on it: 'prompt' (request now) or 'unsupported'
 * (the Permissions API cannot report the state, but the request may still work). Other states keep it hidden.
 * @param {Object|null} [permissions=null] - Permissions manager instance.
 * @return {void}
 */
const syncDrawerPermissions = (permissions = null) => {
    if (!permissions?.status) return;

    Object.entries(DRAWER_PERMISSION_BUTTONS).forEach(([key, id]) => {
        const button = dc.getElementById(id);
        if (!button) return;

        let state = permissions.status[key];

        // Chrome on Android reports 'prompt' for geolocation while the device GPS is off, even though the site
        // permission was granted. The marker keeps the site-level grant, and it is cleared when the site is denied.
        if (key === 'geolocation') {
            if (state === 'granted') setGeoGrantedMarker(true);
            if (state === 'denied') setGeoGrantedMarker(false);
            if (state === 'prompt' && readGeoGrantedMarker()) state = 'granted';
        }

        const showable = state === 'prompt' || state === 'unsupported' || (key === 'notifications' && state === 'granted');
        button.classList.toggle('d-none', !showable);
    });
};

/**
 * Request the browser's native notification permission.
 * The API call must happen directly inside the user's click gesture.
 */
const NotificationRequest =( permissions , notify, pushManager = null)=> {
    _.DOM.waitEl(dc, '#modal-notification-request', list => {
        ;[...list].forEach(button => {
            if (button.dataset.notificationRequestBound === 'true') return
            button.dataset.notificationRequestBound = 'true'

            _.DOM.event(button, 'click', async evt => {
                evt.preventDefault()

                const NotificationAPI = wd.Notification

                if (!NotificationAPI || typeof NotificationAPI.requestPermission !== 'function') {
                    if (permissions?.status) permissions.status.notifications = 'unsupported'
                    return
                }

                try {
                    const permissionRequest = NotificationAPI.requestPermission()
                    const result = await permissionRequest
                    const state = result === 'default' ? 'prompt' : result
if (permissions?.status) {
    permissions.status.notifications = state
    syncDrawerPermissions(permissions)
}

// NotifyJS handles the welcome notification and HTML fallback.
if (state === 'granted' && notify) {
    notify.notifyPermissionGranted()
}

if (state === 'granted' && pushManager) {
    const status = dc.getElementById('modal-notification-status');
    if (status) status.textContent = 'Registering this browser for push notifications...';

    try {
        await pushManager.subscribe();
        if (status) status.textContent = 'This browser is subscribed to push notifications.';
    } catch (error) {
        if (status) status.textContent = error?.message || 'Could not subscribe this browser to push notifications.';
        console.error('[UIHandler] Could not subscribe to push notifications:', error);
    }
}
                } catch (error) {
                    if (permissions?.status) permissions.status.notifications = 'error'
                    console.error('[UIHandler] Could not request notification permission:', error)
                }
            })
        })
    })
}



/**
 * Generic permission request, triggered directly by the user's click.
 * `request` is an async function that calls the browser API and throws on failure.
 */
const PromptRequest = ({ button: selector, modal: modalId, key, permissions = null, request }) => {
    _.DOM.waitEl(dc, selector, list => {
        ;[...list].forEach(button => {
            if (button.dataset.promptBound === 'true') return
            button.dataset.promptBound = 'true'

            _.DOM.event(button, 'click', async evt => {
                evt.preventDefault()

                // Prevent repeated requests while one is pending.
                if (button.dataset.promptPending === 'true') return

                button.dataset.promptPending = 'true'
                button.disabled = true

                try {
                    await request()

                    if (permissions?.status) {
                        permissions.status[key] = 'granted'
                        syncDrawerPermissions(permissions)
                    }

                } catch (error) {
                    const deniedErrors = ['NotAllowedError', 'PermissionDeniedError', 'SecurityError']
                    const denied = deniedErrors.includes(error?.name) || error?.code === 1

                    if (permissions?.status) {
                        permissions.status[key] = error?.name === 'NotSupportedError'
                            ? 'unsupported'
                            : denied ? 'denied' : 'error'
                    }

                    console.error(`[UIHandler] Could not request ${key} permission:`, error)

                } finally {
                    button.disabled = false
                    delete button.dataset.promptPending

                    // Close the modal only after the request has finished.
                    const modal = _.DOM.getById(modalId)
                    modal?.querySelector('[data-dismiss="modal"]')?.click()
                }
            })
        })
    })
}

/**
 * Creates the error used when a device API is not available.
 * @return {Error}
 */
const unsupported = () => Object.assign(new Error('Not supported'), { name: 'NotSupportedError' })

// Media: asks for the device and stops the capture right after authorization.
/**
 * Returns a function that asks for camera or microphone access and stops the capture right after authorization.
 * @param {MediaStreamConstraints} constraints
 * @return {Function} Async function that resolves when access is granted.
 * @throws {Error} NotSupportedError when the API is not available.
 */
const requestMedia = constraints => async () => {
    const mediaDevices = wd.navigator?.mediaDevices

    if (!mediaDevices || typeof mediaDevices.getUserMedia !== 'function') throw unsupported()

    const stream = await mediaDevices.getUserMedia(constraints)
    stream.getTracks().forEach(track => track.stop())
}

// Geolocation: a single position read, which triggers the browser prompt.
/**
 * Requests the current position of the device.
 * @return {Promise<GeolocationPosition>}
 * @throws {Error} NotSupportedError when geolocation is not available.
 */
const requestLocation = () => new Promise((resolve, reject) => {
    const geolocation = wd.navigator?.geolocation

    if (!geolocation) return reject(unsupported())

    geolocation.getCurrentPosition(resolve, reject)
})

/**
 * Creates the microphone permission request.
 * @param {Object|null} [permissions=null]
 * @return {Object}
 */
const MicrophoneRequest = (permissions = null) => PromptRequest({
    button: '#modal-getmedia-audio-request',
    modal: 'modal-getmedia-audio',
    key: 'microphone',
    permissions,
    request: requestMedia({ audio: true })
})

/**
 * Creates the camera permission request.
 * @param {Object|null} [permissions=null]
 * @return {Object}
 */
const CameraRequest = (permissions = null) => PromptRequest({
    button: '#modal-getmedia-video-request',
    modal: 'modal-getmedia-video',
    key: 'camera',
    permissions,
    request: requestMedia({ video: true, audio: true })
})

/**
 * Creates the geolocation permission request.
 * @param {Object|null} [permissions=null]
 * @return {Object}
 */
const GeoRequest = (permissions = null) => PromptRequest({
    button: '#modal-geolocation-request',
    modal: 'modal-geolocation',
    key: 'geolocation',
    permissions,
    request: requestLocation
})


/**
 * Binds the permission events of the drawer: notifications, microphone, camera and geolocation.
 * @param {Object|null} [permissions=null]
 * @param {Function|null} [notify=null] - Function that notifies the user.
 */
const DrawerEvents = (permissions = null, notify = null, pushManager = null) => {
    syncDrawerPermissions(permissions)
    permissions?.ready?.then(() => syncDrawerPermissions(permissions))
    permissions?.onChange?.(() => syncDrawerPermissions(permissions))

    NotificationRequest(permissions, notify, pushManager)
    MicrophoneRequest(permissions)
    CameraRequest(permissions)
    GeoRequest(permissions)
    let drawer = [];
    // get dinamic
    _.DOM.waitEl(dc, 'picture[id^="drawer-"]', list => {
        ;[...list].forEach(item => {
            _.DOM.event(item, 'click', evt => {
                let self = evt.currentTarget
                evt.stopPropagation()
                let targetid = self.id
                let bod = _.DOM.getByTagName('html')[0]

                if ( drawer.includes(targetid) ) {
                    for (let k in drawer) {
                         if ( drawer[k] === targetid ) {
                             let parts = drawer[k].split('-'),
                                 target;
                             if ( parts.length > 2 ) {
                                 target = _.DOM.querySelector('.' + parts[0] + '-' + parts[1])
                             } else {
                                 target = _.DOM.querySelector('.' + drawer[k])
                             }
                             target ? target.classList.add('invisible') : null;
                             drawer.splice(k, 1)
                         }
                    }
                    return
                } else {
                    for (let k in drawer) {
                         if ( drawer[k] !== targetid ) {
                             let parts = drawer[k].split('-')
                             if ( parts.length > 2 ) {
                                 _.DOM.querySelector('.' + parts[0] + '-' + parts[1]).classList.add('invisible')
                             } else {
                                 _.DOM.querySelector('.' + drawer[k]).classList.add('invisible')
                             }
                             drawer.splice(k, 1)
                         }
                    }
                    drawer.push(targetid)
                }

                // set UI
                /**
                 * Updates the classes of a drawer button and its icon.
                 * @param {HTMLElement} btn - Drawer button.
                 */
                const fitMobileDrawerToViewport = (drawerElement, top) => {
                    const availableHeight = Math.max(0, wd.innerHeight - top - 12);
                    const maxDrawerHeight = drawerElement.offsetWidth * 2;
                    drawerElement.style.top = top + 'px';
                    drawerElement.style.maxHeight = Math.min(maxDrawerHeight, availableHeight) + 'px';
                    drawerElement.style.minHeight = '0px';
                };

                const fitDesktopDrawerToViewport = (drawerElement, top) => {
                    const maxDrawerHeight = drawerElement.offsetWidth * 2;
                    drawerElement.style.top = top + 'px';
                    drawerElement.style.height = 'auto';
                    drawerElement.style.maxHeight = maxDrawerHeight + 'px';
                    drawerElement.style.minHeight = '0px';
                };

                let setDrawerUI = (btn) => {
                    let idtoclass = btn.id,
                        parts = btn.id.split('-')
                    if ( parts.length > 2 ) {
                        idtoclass = parts[0] + '-' + parts[1]
                    }
                    let drawerElement = _.DOM.querySelector('.' + idtoclass)
                    if ( drawerElement && drawerElement.length !== 0 ) {

                        // fix drawer
                        if ( _.DOM.getById('navbar-fixed').length ) {
                            drawerElement.classList.remove('pa')
                            drawerElement.classList.add('fx')
                        }
                        // adjust to mobile [if is]
                        if ( _.isMobile ) {
                            drawerElement.classList.add('col','w-100')
                            drawerElement.classList.remove('drawer-md')
                            const drawerWidth = wd.innerWidth >= 768 ? '320px' : '100vw'
                            drawerElement.style.setProperty('width', drawerWidth, 'important')
                            drawerElement.style.setProperty('max-width', drawerWidth, 'important')
                            let iconsContainer = _.DOM.getById('drawer-icons')
                            let pluginIconsContainer = _.DOM.getById('drawer-plugin-icons')
                            iconsContainer.classList.remove('p-3')
                            iconsContainer.classList.add('p-2')
                            pluginIconsContainer.classList.remove('p-3')
                            pluginIconsContainer.classList.add('p-2')
                            /**
                             * Adjusts the padding of the drawer icons according to the window width.
                             * @description The breakpoint is 480px.
                             */
                            let onResize = () => {
                                if ( wd.innerWidth > 480 ) {
                                    ;[..._.DOM.querySelectorAll('[id^="drawer-icons"] div')].forEach(div => (div.classList.remove('p-3', 'col-2'), div.classList.add('col-4', 'p-2')))
                                } else {
                                    ;[..._.DOM.querySelectorAll('[id^="drawer-icons"] div')].forEach(div => (div.classList.remove('p-3', 'col-4'), div.classList.add('col-4', 'p-2')))
                                }
                            }
                            onResize()
                            //
                            _.DOM.event(wd, 'resize', onResize)
                            let pos     = _.DOM.getPosition(btn),
                                width   = drawerElement.offsetWidth,
                                hY      = btn.offsetHeight / 2,
                                cX      = pos.x + (btn.offsetWidth / 2),
                                cY      = pos.y + btn.offsetHeight + (hY / 2),
                                lr      = cX - (width / 2),
                                lf      = Math.max(0, Math.min(lr, wd.innerWidth - width))

                            fitMobileDrawerToViewport(drawerElement, cY)
                            drawerElement.style.left = lf + 'px'
                            drawerElement.classList.remove('invisible')
                            let ele = _.DOM.getPosition(drawerElement)
                            // adjust arrows
                            _.DOM.querySelector('.arrow-up').style.left = ((cX - ele.x) - 10) + 'px'
                            _.DOM.querySelector('.arrow-up-s').style.left = ((cX - ele.x) - 25) + 'px'
                        } else {
                            // width
                            let width = drawerElement.clientWidth,//drawerElement.width(),
                                // get cordinates (x,y)
                                pos     = _.DOM.getPosition(btn),
                                // calculate
                                hY  = btn.offsetHeight / 2,          // half / 3
                                cX  = pos.x + (btn.offsetWidth / 2), // cordinate x (tringle left)
                                cY  = pos.y + btn.offsetHeight + (hY / 2), // cordinate y (container top)
                                lr  = pos.x + (btn.offsetWidth / 2) - (width / 2), // left result (container)
                                lf // reserved for final left
                            // check if great than 25px margin limit
                            if ( lr < 25 ) {
                                lf = 25 // define limit
                            } else {
                                lf = lr
                            }
                            // check if "lf" is great than window width minus 25px (limit)
                            if ( (lf + width) > (wd.innerWidth - 25) ) {
                                let diff = (wd.innerWidth - 25) - (lf + width)
                                lf       = lr + diff
                            }

                            // show container
                            fitDesktopDrawerToViewport(drawerElement, cY)
                            drawerElement.style.left = lf + 'px'
                            drawerElement.classList.remove('invisible')
                            let ele = _.DOM.getPosition(drawerElement)//.position()

                            // adjust arrows
                            _.DOM.querySelector('.arrow-up').style.left = ((cX - ele.x) - 10) + 'px'
                            _.DOM.querySelector('.arrow-up-s').style.left = ((cX - ele.x) - 10) + 'px'
                        }
                    }
                }

               /**
                * Sets up the drawer interface for the visible drawer panel.
                */
               let inEvents = () => {
                    if ( drawer.length > 0 ) {
                        let target = _.DOM.getById(drawer[0]);
                        if ( _.DOM.isVisible(target) ) {
                            setDrawerUI(target)
                        } else {
                            let parts = drawer[0].split('-')
                            if ( parts.length > 2 ) {
                                let elements = _.DOM.querySelectorAll('[id^="' + parts[0] + '-' + parts[1] + '"]')
                                if ( !!elements ) {
                                    ;[...elements].forEach(element => {
                                        if ( element.offsetHeight > 0 ) {
                                            setDrawerUI(element)
                                        }
                                    })
                                }
                            }
                        }
                    }
                }

                // event resize
                _.DOM.event(wd, 'resize', () => {
                    inEvents()
                })
                // event scrool
                _.DOM.event(wd, 'scroll', () => {
                    if ( bod.scrollTop > 0 ) {
                        inEvents()
                    }
                })
                // atach event click on document
                _.DOM.event(dc, 'click', event => {
                    if( !event.target.closest('.drawer-container') ) {
                       // is visible?
                       if ( drawer.length > 0 ) {
                           for (let k in drawer) {
                                if ( drawer.hasOwnProperty(k) ) {
                                    let parts = drawer[k].split('-')
                                    if ( parts.length > 2 ) {
                                        _.DOM.querySelector('.' + parts[0] + '-' + parts[1]).classList.add('invisible')
                                    } else {
                                        _.DOM.querySelector('.' + drawer[k]).classList.add('invisible')
                                    }
                                    drawer.splice(k, 1)
                                }
                           }
                        }
                    }
                })
                // init
                setDrawerUI(self)

            }) // end click event on drawer
        })
    })
}

export { DrawerEvents, SlideMenus, syncDrawerPermissions }