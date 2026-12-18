'use strict';

const FALLBACK_KEYS = Object.freeze({
    Escape: 0x01,
    W: 0x11,
    A: 0x1e,
    S: 0x1f,
    D: 0x20,
    F: 0x21,
    G: 0x22,
    Space: 0x39,
    F8: 0x42,
    Left: 0xcb,
    Up: 0xc8,
    Right: 0xcd,
    Down: 0xd0
});

function loadKeyboardHook(options = {}) {
    const load = options.load || require;
    const warn = options.warn || (message => console.warn(message));

    try {
        const hook = load('uiohook-napi');
        if (!hook || !hook.uIOhook || !hook.UiohookKey) {
            throw new Error('uiohook-napi did not expose its expected API');
        }
        return {
            uIOhook: hook.uIOhook,
            UiohookKey: hook.UiohookKey,
            available: true
        };
    } catch (error) {
        warn(`[CONTROL] uiohook-napi unavailable; global keyboard controls are disabled: ${error.message}`);
        return {
            uIOhook: null,
            UiohookKey: FALLBACK_KEYS,
            available: false
        };
    }
}

module.exports = { loadKeyboardHook, FALLBACK_KEYS };
