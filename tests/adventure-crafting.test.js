'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { toolRank, findCurrentTool } = require('../adventure/crafting');

test('tool progression ranks only supported basic materials', () => {
    assert.equal(toolRank('wooden_pickaxe'), 1);
    assert.equal(toolRank('stone_pickaxe'), 2);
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
