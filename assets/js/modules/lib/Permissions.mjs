/**
 * @file Permissions.mjs
 * @description Helpers for the Permissions API.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
const precheck = async function(instance) {
    if (
        typeof navigator === 'undefined' ||
        !navigator.permissions ||
        typeof navigator.permissions.query !== 'function'
    ) {
        instance.permission.forEach(permission => {
            instance.status[permission] = 'unsupported';
        });

        return instance.status;
    }

    const results = await Promise.allSettled(
        instance.permission.map(permission =>
            navigator.permissions.query({
                name: permission
            })
        )
    );

    results.forEach((result, index) => {
        const permission = instance.permission[index];

        if (result.status === 'fulfilled') {
            const permissionStatus = result.value;

            instance.status[permission] = permissionStatus.state;

            permissionStatus.addEventListener('change', () => {
                instance.status[permission] = permissionStatus.state;
                instance.emit();
            });

            return;
        }

        const error = result.reason;

        if (
            error instanceof TypeError ||
            error?.name === 'NotSupportedError'
        ) {
            instance.status[permission] = 'unsupported';
        } else {
            instance.status[permission] = 'error';
        }
    });

    return instance.status;
};

class Permissions {
    /**
     * Creates a permissions manager that tracks the browser permissions it supports.
     * @description Supported permissions include geolocation and notifications.
     */
    constructor() {
        this.permission = [
            'geolocation',
            'notifications',
            'push',
            'camera',
            'microphone',
            'persistent-storage'
        ];

        this.status = Object.fromEntries(
            this.permission.map(permission => [
                permission,
                'checking'
            ])
        );

        this.listeners = [];
        this.ready = precheck(this);
    }

    /**
     * Registers a callback that runs whenever a permission state changes.
     * @param {Function} fn - Receives the current status object.
     */
    onChange(fn) {
        this.listeners.push(fn);
    }

    /**
     * Notifies every registered listener with the current status.
     * @return {void}
     */
    emit() {
        this.listeners.forEach(fn => {
            try {
                fn(this.status);
            } catch (error) {
                console.error('[Permissions] listener failed:', error);
            }
        });
    }
}

export default Permissions;
