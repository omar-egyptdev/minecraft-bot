'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    createSafeReturnState,
    startSafeReturnSession,
    resetSafeReturn,
    getSafeReturnTrigger,
    requestSafeReturn,
    markSafeReturnBlocked,
    markSafeReturnArrived,
    safeReturnStatus,
    MAX_RETURN_ATTEMPTS
} = require('../adventure/safe-return');

test('captures a bounded starting anchor for the Adventure session', () => {
    const state = createSafeReturnState();
    assert.equal(startSafeReturnSession(state, { x: 10.8, y: 64.2, z: -4.1 }, 99, 1000), true);
    const status = safeReturnStatus(state);
    assert.deepEqual(status.anchor, { x: 10, y: 64, z: -5 });
    assert.equal(status.radius, 20);
    assert.equal(status.active, true);
});

test('invalid starting position fails closed', () => {
    const state = createSafeReturnState();
    assert.equal(startSafeReturnSession(state, { x: NaN, y: 64, z: 0 }), false);
    assert.equal(safeReturnStatus(state).active, false);
});

test('return triggers on low health, full inventory, exhausted area, or session limit', () => {
    const state = createSafeReturnState();
    startSafeReturnSession(state, { x: 0, y: 64, z: 0 }, 16, 1000);
    assert.equal(getSafeReturnTrigger(state, { health: 8 }, 2000), 'health is low');
    assert.equal(getSafeReturnTrigger(state, { emptySlots: 0 }, 2000), 'inventory is full');
    assert.equal(getSafeReturnTrigger(state, { explorationExhausted: true }, 2000), 'the bounded exploration area is exhausted');
    assert.equal(getSafeReturnTrigger(state, { maxSessionMs: 60_000 }, 61_000), 'the exploration time limit was reached');
});

test('return request is latched and does not overwrite the first reason', () => {
    const state = createSafeReturnState();
    startSafeReturnSession(state, { x: 0, y: 64, z: 0 });
    assert.equal(requestSafeReturn(state, 'inventory is full', 100), true);
    assert.equal(requestSafeReturn(state, 'health is low', 200), true);
    assert.equal(safeReturnStatus(state).reason, 'inventory is full');
});

test('blocked return is retried a bounded number of times then fails closed', () => {
    const state = createSafeReturnState();
    startSafeReturnSession(state, { x: 0, y: 64, z: 0 });
    requestSafeReturn(state, 'area exhausted');
    for (let i = 0; i < MAX_RETURN_ATTEMPTS; i++) {
        assert.equal(markSafeReturnBlocked(state, 'No safe path.', 1000 + i), true);
    }
    const status = safeReturnStatus(state);
    assert.equal(status.failed, true);
    assert.equal(status.returning, false);
    assert.equal(status.attempts, MAX_RETURN_ATTEMPTS);
});

test('arrival marks the bot safely returned and prevents another request', () => {
    const state = createSafeReturnState();
    startSafeReturnSession(state, { x: 0, y: 64, z: 0 });
    requestSafeReturn(state, 'area exhausted');
    assert.equal(markSafeReturnArrived(state), true);
    assert.equal(safeReturnStatus(state).returned, true);
    assert.equal(requestSafeReturn(state, 'again'), false);
});

test('reset clears the session anchor and all return state', () => {
    const state = createSafeReturnState();
    startSafeReturnSession(state, { x: 0, y: 64, z: 0 });
    requestSafeReturn(state, 'inventory full');
    resetSafeReturn(state);
    assert.equal(safeReturnStatus(state).active, false);
    assert.equal(safeReturnStatus(state).requested, false);
});
