'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    createWorldExplorerState,
    tickPresence,
    playerJoined,
    recordWaypoint,
    stopWorldExplorer,
    worldExplorerStatus
} = require('../world-explorer');

test('World Explorer asks first and only activates after the empty-server grace period', () => {
    const state = createWorldExplorerState({ probeDelayMs: 12000, retryDelayMs: 5000 });
    state.nextProbeAt = 1000;
    assert.equal(tickPresence(state, [], 1000).action, 'ask');
    assert.equal(state.phase, 'probing');
    assert.equal(tickPresence(state, [], 12999).action, 'none');
    assert.equal(tickPresence(state, [], 13000).action, 'explore');
    assert.equal(state.phase, 'exploring');
});

test('a player arriving during the question cancels automatic exploration', () => {
    const state = createWorldExplorerState({ probeDelayMs: 10000, retryDelayMs: 5000 });
    state.nextProbeAt = 0;
    assert.equal(tickPresence(state, [], 0).action, 'ask');
    assert.equal(playerJoined(state, 3000), 'cancelled_probe');
    assert.equal(tickPresence(state, ['PlayerOne'], 3000).action, 'none');
    assert.equal(tickPresence(state, [], 7999).action, 'none');
    assert.equal(tickPresence(state, [], 8000).action, 'ask');
});

test('players joining during a journey are conversational without ending exploration', () => {
    const state = createWorldExplorerState();
    state.phase = 'exploring';
    assert.equal(playerJoined(state, 5000), 'conversation');
    assert.equal(state.phase, 'exploring');
    assert.equal(tickPresence(state, ['PlayerOne'], 6000).action, 'none');
});

test('the journey re-anchors after six reached waypoints to keep travelling', () => {
    const state = createWorldExplorerState();
    for (let i = 0; i < 5; i++) assert.equal(recordWaypoint(state), false);
    assert.equal(recordWaypoint(state), true);
    assert.equal(worldExplorerStatus(state).waypointsInLeg, 0);
});

test('leaving World Explorer returns its presence gate to waiting', () => {
    const state = createWorldExplorerState();
    state.phase = 'exploring';
    stopWorldExplorer(state, 100);
    assert.equal(state.phase, 'waiting');
    assert.equal(state.nextProbeAt, 5100);
});
