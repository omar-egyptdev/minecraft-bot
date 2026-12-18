'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadKeyboardHook, FALLBACK_KEYS } = require('../keyboard-hook');

test('loads the native keyboard hook when available', () => {
    const nativeHook = { on() {}, start() {}, stop() {} };
    const keys = { W: 17, F8: 66 };
    const result = loadKeyboardHook({ load: name => {
        assert.equal(name, 'uiohook-napi');
        return { uIOhook: nativeHook, UiohookKey: keys };
    }, warn: () => assert.fail('unexpected warning') });

    assert.equal(result.uIOhook, nativeHook);
    assert.equal(result.UiohookKey, keys);
    assert.equal(result.available, true);
});

test('falls back safely when the native library cannot load', () => {
    const warnings = [];
    const result = loadKeyboardHook({
        load: () => { throw Object.assign(new Error('libXt.so.6 missing'), { code: 'ERR_DLOPEN_FAILED' }); },
        warn: message => warnings.push(message)
    });

    assert.equal(result.uIOhook, null);
    assert.equal(result.UiohookKey, FALLBACK_KEYS);
    assert.equal(result.available, false);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /libXt\.so\.6 missing/);
});
