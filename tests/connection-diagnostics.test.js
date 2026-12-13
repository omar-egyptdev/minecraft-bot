'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { isConnectionThrottled, getReconnectDelay } = require('../connection-diagnostics');

test('detects common server connection throttle messages', () => {
    assert.equal(isConnectionThrottled('Connection throttled! Please wait before reconnecting.'), true);
    assert.equal(isConnectionThrottled('Too many connections'), true);
    assert.equal(isConnectionThrottled('Invalid password'), false);
});

test('uses normal exponential backoff when no throttle cooldown is active', () => {
    assert.equal(getReconnectDelay(10000, 0, 5000), 10000);
});

test('extends reconnect delay to respect the remaining server throttle cooldown', () => {
    assert.equal(getReconnectDelay(5000, 65000, 5000), 60000);
});

test('does not extend reconnect delay after the throttle cooldown expires', () => {
    assert.equal(getReconnectDelay(5000, 4000, 5000), 5000);
});
