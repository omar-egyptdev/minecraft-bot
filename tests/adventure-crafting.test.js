'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { TOOL_TIERS, toolRank, findCurrentTool } = require('../adventure/crafting');

test('tool progression ranks only supported basic materials', () => {
    assert.equal(toolRank('wooden_pickaxe'), 1);
    assert.equal(toolRank('stone_pickaxe'), 3);
    assert.equal(toolRank('iron_pickaxe'), 4);
    assert.equal(toolRank('diamond_pickaxe'), 5);
    assert.equal(toolRank('netherite_pickaxe'), 6);
});

test('current tool selection chooses the strongest matching tool', () => {
    const current = findCurrentTool([
        { name: 'wooden_pickaxe', count: 1 },
        { name: 'stone_pickaxe', count: 1 },
        { name: 'iron_axe', count: 1 }
    ], 'pickaxe');
    assert.equal(current.name, 'stone_pickaxe');
    assert.equal(findCurrentTool([], 'axe'), null);
});

class TestVec {
    constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
    offset(x, y, z) { return new TestVec(this.x + x, this.y + y, this.z + z); }
    subtract(other) { return new TestVec(this.x - other.x, this.y - other.y, this.z - other.z); }
    distanceTo(other) { return Math.hypot(this.x - other.x, this.y - other.y, this.z - other.z); }
}

test('crafting table placement requires a clear two-block space and solid support', () => {
    const { findCraftingTablePlacement, isAirBlock } = require('../adventure/crafting');
    const blocks = new Map([
        ['1,1,0', { name: 'air' }],
        ['1,2,0', { name: 'air' }],
        ['1,0,0', { name: 'stone', boundingBox: 'block', position: new TestVec(1, 0, 0) }]
    ]);
    const bot = {
        entity: { position: new TestVec(0.5, 1, 0.5) },
        blockAt(position) { return blocks.get(`${Math.floor(position.x)},${Math.floor(position.y)},${Math.floor(position.z)}`) || { name: 'void_air' }; }
    };
    const spot = findCraftingTablePlacement(bot);
    assert.ok(spot);
    assert.equal(spot.support.name, 'stone');
    assert.equal(isAirBlock({ name: 'tall_grass', boundingBox: 'empty' }), false);
});

test('crafting table placement refuses missing position or block inspection APIs', () => {
    const { findCraftingTablePlacement } = require('../adventure/crafting');
    assert.equal(findCraftingTablePlacement({}), null);
});


test('autonomous tool progression includes diamond as the top supported craftable tier', () => {
    assert.deepEqual(TOOL_TIERS.map(tier => tier.material), ['diamond', 'iron', 'stone', 'wooden']);
});
