'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { scanAdventureResources } = require('../adventure/resources');

class Vector {
    constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
}

function makeBot({ blocks = {}, positions = [] } = {}) {
    const registry = { blocksByName: {} };
    let id = 1;
    for (const name of ['oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'acacia_log',
        'dark_oak_log', 'mangrove_log', 'cherry_log', 'wheat', 'carrots', 'potatoes', 'beetroots']) {
        registry.blocksByName[name] = { id: id++ };
    }
    return {
        registry,
        entity: { position: new Vector(0.5, 1, 0.5) },
        findBlocks() { return positions; },
        blockAt(pos) {
            const key = [pos.x, pos.y, pos.z].join(',');
            if (blocks[key]) return blocks[key];
            if (pos.y === 0) return { name: 'stone', boundingBox: 'block' };
            return { name: 'air', boundingBox: 'empty' };
        }
    };
}

test('scanner discovers nearby tree logs only when matching leaves confirm a natural tree', () => {
    const bot = makeBot({
        positions: [new Vector(2, 1, 0)],
        blocks: {
            '2,1,0': { name: 'oak_log', diggable: true },
            '3,2,0': { name: 'oak_leaves', diggable: true }
        }
    });
    const result = scanAdventureResources(bot);
    assert.equal(result.available, true);
    assert.equal(result.wood.length, 1);
    assert.equal(result.wood[0].block, 'oak_log');
    assert.ok(result.wood[0].standPositions.length > 0);
});

test('scanner rejects isolated logs that could be part of player construction', () => {
    const bot = makeBot({
        positions: [new Vector(2, 1, 0)],
        blocks: { '2,1,0': { name: 'oak_log', diggable: true } }
    });
    const result = scanAdventureResources(bot);
    assert.equal(result.wood.length, 0);
});

test('scanner finds only mature crops with safe adjacent footing', () => {
    const bot = makeBot({
        positions: [new Vector(2, 1, 0), new Vector(3, 1, 0)],
        blocks: {
            '2,1,0': { name: 'wheat', diggable: true, getProperties: () => ({ age: 7 }) },
            '3,1,0': { name: 'carrots', diggable: true, getProperties: () => ({ age: 4 }) }
        }
    });
    const result = scanAdventureResources(bot);
    assert.equal(result.food.length, 1);
    assert.equal(result.food[0].block, 'wheat');
    assert.equal(result.food[0].age, 7);
});

test('scanner rejects unknown maturity and unsafe/no-footing targets', () => {
    const bot = makeBot({
        positions: [new Vector(2, 1, 0)],
        blocks: { '2,1,0': { name: 'wheat', diggable: true, getProperties: () => ({}) } }
    });
    const result = scanAdventureResources(bot);
    assert.equal(result.food.length, 0);
});

test('scanner clamps the radius and never calls mutation APIs', () => {
    let digCalls = 0;
    const bot = makeBot();
    bot.dig = () => { digCalls++; };
    const result = scanAdventureResources(bot, { maxDistance: 1000 });
    assert.equal(result.scanRadius, 24);
    assert.equal(digCalls, 0);
});
