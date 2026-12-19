'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    createWorldMemory,
    updateWorldMemory,
    recordResourceOutcome,
    worldMemoryStatus,
    pruneWorldMemory,
    resetWorldMemory
} = require('../adventure/world-memory');

const tree = (x, distance = x) => ({
    kind: 'wood', block: 'oak_log',
    position: { x, y: 64, z: 0 },
    distance,
    standPositions: [{ x: x + 1, y: 64, z: 0 }]
});

const crop = (x, distance = x) => ({
    kind: 'food', block: 'carrots',
    position: { x, y: 64, z: 0 },
    distance,
    age: 7,
    standPositions: [{ x: x + 1, y: 64, z: 0 }]
});

test('records discovered resource locations and returns only fresh scan candidates', () => {
    const memory = createWorldMemory();
    const scan = { available: true, wood: [tree(2)], food: [crop(4)], counts: { wood: 1, food: 1 } };
    const result = updateWorldMemory(memory, scan, 1000);
    assert.equal(result.counts.wood, 1);
    assert.equal(result.counts.food, 1);
    assert.equal(worldMemoryStatus(memory, 1000).records, 2);
});

test('verified gathering marks a location depleted and suppresses it during cooldown', () => {
    const memory = createWorldMemory({ depletedCooldownMs: 10_000 });
    const target = tree(2);
    updateWorldMemory(memory, { available: true, wood: [target], food: [] }, 1000);
    assert.equal(recordResourceOutcome(memory, target, { verified: true, reason: 'Collected oak_log.' }, 2000), true);
    const same = updateWorldMemory(memory, { available: true, wood: [target], food: [] }, 3000);
    assert.equal(same.wood.length, 0);
    assert.equal(worldMemoryStatus(memory, 3000).depleted, 1);
});

test('depleted resource can be rediscovered after cooldown when a fresh scan sees it', () => {
    const memory = createWorldMemory({ depletedCooldownMs: 10_000 });
    const target = crop(5);
    updateWorldMemory(memory, { available: true, wood: [], food: [target] }, 1000);
    recordResourceOutcome(memory, target, { verified: true }, 2000);
    const result = updateWorldMemory(memory, { available: true, wood: [], food: [target] }, 12_001);
    assert.equal(result.food.length, 1);
    assert.equal(worldMemoryStatus(memory, 12_001).depleted, 0);
});

test('resource changed between scan and action is remembered as unavailable', () => {
    const memory = createWorldMemory();
    const target = tree(3);
    updateWorldMemory(memory, { available: true, wood: [target], food: [] }, 1000);
    assert.equal(recordResourceOutcome(memory, target, {
        verified: false, reason: 'Resource changed or is no longer diggable; rescan required.'
    }, 2000), true);
    assert.equal(worldMemoryStatus(memory, 2000).depleted, 1);
});

test('memory prunes stale entries and remains bounded', () => {
    const memory = createWorldMemory({ maxRecords: 8, staleAfterMs: 60_000 });
    const targets = Array.from({ length: 10 }, (_, i) => tree(i));
    updateWorldMemory(memory, { available: true, wood: targets, food: [] }, 1000);
    assert.equal(memory.records.size, 8);
    pruneWorldMemory(memory, 62_000);
    assert.equal(memory.records.size, 0);
});

test('unverified drops do not mark a resource depleted and reset clears the session', () => {
    const memory = createWorldMemory();
    const target = tree(7);
    updateWorldMemory(memory, { available: true, wood: [target], food: [] }, 1000);
    assert.equal(recordResourceOutcome(memory, target, { verified: false, reason: 'Drop not confirmed.' }, 2000), false);
    assert.equal(worldMemoryStatus(memory, 2000).available, 1);
    resetWorldMemory(memory);
    assert.equal(worldMemoryStatus(memory, 2000).records, 0);
});


test('verified mining depletes an exposed ore location until its cooldown expires', () => {
    const memory = createWorldMemory({ depletedCooldownMs: 10_000 });
    const ore = {
        kind: 'mining', block: 'iron_ore',
        position: { x: 9, y: 64, z: 2 }, distance: 3,
        standPositions: [{ x: 10, y: 64, z: 2 }]
    };
    updateWorldMemory(memory, { available: true, wood: [], food: [], mining: [ore] }, 1000);
    assert.equal(recordResourceOutcome(memory, ore, { verified: true, reason: 'Collected raw_iron.' }, 2000), true);
    const same = updateWorldMemory(memory, { available: true, wood: [], food: [], mining: [ore] }, 3000);
    assert.equal(same.mining.length, 0);
    assert.equal(same.counts.mining, 0);
});
