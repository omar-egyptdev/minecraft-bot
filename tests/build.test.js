'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateBuildEnvironment } = require('../help/build');

class Vector {
    constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
    plus(other) { return new Vector(this.x + other.x, this.y + other.y, this.z + other.z); }
    offset(x, y, z) { return new Vector(this.x + x, this.y + y, this.z + z); }
    distanceTo(other) { return Math.hypot(this.x - other.x, this.y - other.y, this.z - other.z); }
}

function makeBot({ targetName = 'air', distance = 2, inventory = 2 } = {}) {
    return {
        entity: { position: new Vector(0.5, 1, 0.5) },
        inventory: { slots: [null, null, null, null, null, ...Array(36).fill(null), { name: 'stone', count: inventory }] },
        registry: {
            blocksByName: { stone: { id: 1 } },
            itemsByName: { stone: { id: 1 } }
        },
        blockAt(position) {
            if (position.x === 0 && position.y === 0 && position.z === 0) return { name: 'bedrock', boundingBox: 'block' };
            return { name: targetName, boundingBox: targetName === 'air' ? 'empty' : 'block' };
        },
        placeBlock() {},
        equip() {}
    };
}

test('build preflight accepts only empty nearby targets with sufficient block stacks', () => {
    const bot = makeBot();
    const result = validateBuildEnvironment(bot, { blocks: [{ x: 1, y: 0, z: 0, name: 'stone' }] }, { x: 0, y: 0, z: 0 });
    assert.equal(result.ok, true);
    assert.equal(result.placements.length, 1);
});

test('build preflight fails closed when target block data is unavailable', () => {
    const bot = makeBot();
    bot.blockAt = () => null;
    const result = validateBuildEnvironment(bot, { blocks: [{ x: 1, y: 0, z: 0, name: 'stone' }] }, { x: 0, y: 0, z: 0 });
    assert.equal(result.ok, false);
    assert.match(result.reason, /state is unavailable/);
});

test('build preflight refuses to overwrite a non-air target', () => {
    const bot = makeBot({ targetName: 'chest' });
    const result = validateBuildEnvironment(bot, { blocks: [{ x: 1, y: 0, z: 0, name: 'stone' }] }, { x: 0, y: 0, z: 0 });
    assert.equal(result.ok, false);
    assert.match(result.reason, /overwrite/);
});

test('build preflight refuses insufficient inventory and batches over 512 blocks', () => {
    const bot = makeBot({ inventory: 0 });
    const insufficient = validateBuildEnvironment(bot, { blocks: [{ x: 1, y: 0, z: 0, name: 'stone' }] }, { x: 0, y: 0, z: 0 });
    assert.equal(insufficient.ok, false);
    assert.match(insufficient.reason, /Not enough/);
    const oversized = validateBuildEnvironment(makeBot(), { blocks: Array(513).fill({ x: 1, y: 0, z: 0, name: 'stone' }) }, { x: 0, y: 0, z: 0 });
    assert.equal(oversized.ok, false);
});

test('build batch limit is 512 blocks', () => {\n    assert.equal(require('../help/build').MAX_BUILD_PLACEMENTS, 512);\n});\n\ntest('blueprint placement verifies each placed block against the world state', async () => {
    const { placeBlueprintBatch } = require('../help/build');
    const slots = Array(46).fill(null);
    slots[41] = { name: 'stone', type: 1, count: 2 };
    const world = new Map();
    const support = { name: 'bedrock', boundingBox: 'block', position: new Vector(0, 0, 0) };
    const bot = {
        entity: { position: new Vector(0.5, 1, 0.5) },
        inventory: { slots },
        registry: { blocksByName: { stone: { id: 1 } }, itemsByName: { stone: { id: 1 } } },
        blockAt(position) {
            if (position.x === 0 && position.y === 0 && position.z === 0) return support;
            return world.get([position.x, position.y, position.z].join(',')) || { name: 'air', boundingBox: 'empty' };
        },
        async equip(item, destination) { assert.equal(destination, 'hand'); },
        async placeBlock(reference, face) {
            const target = reference.position.plus(face);
            world.set([target.x, target.y, target.z].join(','), { name: 'stone', boundingBox: 'block' });
            slots[41].count -= 1;
        }
    };
    const result = await placeBlueprintBatch(bot, {
        name: 'single block',
        blocks: [{ x: 1, y: 0, z: 0, name: 'stone' }]
    }, { x: 0, y: 0, z: 0 });
    assert.equal(result.ok, true);
    assert.equal(result.verified, true);
    assert.equal(result.placed, 1);
    assert.equal(slots[41].count, 1);
});

test('build preflight refuses targets outside placement reach', () => {
    const bot = makeBot();
    bot.entity.position = new Vector(0, 1, 0);
    const result = validateBuildEnvironment(bot, { blocks: [{ x: 15, y: 0, z: 0, name: 'stone' }] }, { x: 0, y: 0, z: 0 });
    assert.equal(result.ok, false);
    assert.match(result.reason, /range/);
});
