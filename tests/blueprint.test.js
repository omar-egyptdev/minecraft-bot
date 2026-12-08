'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { previewBlueprint, validateBlueprint } = require('../help/blueprint');

const registry = { blocksByName: { stone: { id: 1 }, oak_planks: { id: 5 }, glass: { id: 20 } } };

test('valid blueprint previews block counts and inventory shortages without placing blocks', () => {
    const blueprint = {
        name: 'small hut',
        blocks: [
            { x: 0, y: 0, z: 0, name: 'stone' },
            { x: 1, y: 0, z: 0, name: 'stone' },
            { x: 0, y: 1, z: 0, name: 'glass' }
        ]
    };
    const result = previewBlueprint(blueprint, {
        items: [{ name: 'stone', count: 2 }, { name: 'glass', count: 1 }]
    }, registry);
    assert.equal(result.valid, true);
    assert.equal(result.buildable, true);
    assert.equal(result.blockCount, 3);
    assert.equal(result.requiredBlocks.stone, 2);
    assert.equal(result.actionsTaken, false);
    assert.equal(result.requiresOwnerApproval, true);
});

test('blueprint reports missing blocks', () => {
    const result = previewBlueprint({
        name: 'wall',
        blocks: [{ x: 0, y: 0, z: 0, name: 'oak_planks' }]
    }, { items: [] }, registry);
    assert.equal(result.valid, true);
    assert.equal(result.buildable, false);
    assert.equal(result.missingBlocks[0].name, 'oak_planks');
});

test('blueprint rejects dangerous blocks, duplicate coordinates, and out-of-bounds positions', () => {
    const result = validateBlueprint({
        name: 'unsafe',
        blocks: [
            { x: 0, y: 0, z: 0, name: 'lava' },
            { x: 0, y: 0, z: 0, name: 'stone' },
            { x: 32, y: 0, z: 0, name: 'stone' }
        ]
    }, registry);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some(error => /forbidden/.test(error)));
    assert.ok(result.errors.some(error => /outside/.test(error)));
});

test('blueprint rejects unknown blocks and plans over 512 blocks', () => {
    const unknown = validateBlueprint({ name: 'x', blocks: [{ x: 0, y: 0, z: 0, name: 'not_real' }] }, registry);
    assert.equal(unknown.valid, false);
    assert.match(unknown.errors[0], /Unknown block/);
    const huge = validateBlueprint({ name: 'too big', blocks: Array(513).fill({ x: 0, y: 0, z: 0, name: 'stone' }) }, registry);
    assert.equal(huge.valid, false);
    assert.ok(huge.errors.some(error => /512-block/.test(error)));
});
